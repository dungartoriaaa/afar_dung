import type { EngineInterface } from 'claude-code'
import { readRange } from '../accounts/transcripts'
import { entriesMessages, transcriptEntries, type Entry, type TranscriptMessages } from './transcript'

/** The largest transcript read whole, and each earlier read of a larger one: one read takes 4 MiB. */
const WHOLE_MOST = 4_000_000
/** The end of a larger transcript read first; most pages fit in it. */
const TAIL_FIRST = 1024 * 1024
/**
 * How far back from its end a transcript is read for "Load earlier", at most.
 * A transcript of hundreds of MB holds rows of pasted images and long tool
 * output, so the 4 MiB once read at most could hold too few rows for a page.
 */
export const WINDOW_MOST = 32 * 1024 * 1024
/** Transcripts kept read, the most recently opened: a page asked again, or "Load earlier", reads only what it lacks. */
const KEPT = 2

export type Read = TranscriptMessages & { canGrow: boolean }
/** A transcript's end as read so far: its entries from `start`, a line's start, to the end the file had at `size` and `mtimeMs`. */
type Window = { sessionId: string; file: string; size: number; mtimeMs: number; start: number; entries: Entry[] }
const windows = new Map<string, Window>()
const encoder = new TextEncoder()

/**
 * Reads `length` bytes more of the transcript before the window, ending at its
 * first line's start, so no read ends inside a line or a character. Only the
 * whole lines of what came back are kept; the cut one at its start is read
 * again by the next. A line longer than the read is read with a longer one.
 */
async function readEarlier($: EngineInterface, window: Window, length: number): Promise<boolean> {
  for (let span = length; ; span *= 2) {
    const offset = Math.max(0, window.size - WINDOW_MOST, window.start - span)
    if (offset >= window.start) return false
    const text = await readRange($, window.file, offset, window.start - offset)
    // The read ends on the line break before the window: a whole line starts only after an earlier one.
    const cut = offset === 0 ? -1 : text.slice(0, -1).indexOf('\n')
    if (cut < 0 && offset > 0) {
      if (window.size - offset >= WINDOW_MOST) return false
      continue
    }
    const lines = text.slice(cut + 1)
    const start = offset === 0 ? 0 : window.start - encoder.encode(lines).length
    // A read that came back short (a file cut meanwhile) moves nothing: no further back.
    if (start >= window.start) return false
    window.entries = [...transcriptEntries(lines, window.sessionId), ...window.entries]
    window.start = start
    return true
  }
}

/** A bounded read shared by live resync and closed history, from the selected session's own file. */
export async function readWindow($: EngineInterface, sessionId: string, found: { file: string; size: number; mtimeMs: number },
  last: number, rangedRead: boolean): Promise<Read | undefined> {
  const cached = windows.get(sessionId)
  // Each outstanding page grows its own window. The entries array is replaced, never mutated.
  let window = cached && { ...cached }
  // Kept only while the file is as it was read: one that changed is read afresh.
  if (window?.file !== found.file || window.size !== found.size || window.mtimeMs !== found.mtimeMs) {
    if (found.size > WHOLE_MOST && !rangedRead) return undefined
    window = { sessionId, ...found, start: found.size, entries: [] }
    if (found.size <= WHOLE_MOST) {
      window.entries = transcriptEntries(await $.fs.read(found.file), sessionId)
      window.start = 0
    } else if (!(await readEarlier($, window, TAIL_FIRST))) return undefined
  }
  let read = entriesMessages(window.entries)
  const canGrow = () => window.start > 0 && window.size - window.start < WINDOW_MOST
  // Short of the page: more of the end, a read at a time, as far as WINDOW_MOST.
  while (!read.isWhole && read.rows.length <= last && canGrow()) {
    if (!(await readEarlier($, window, WHOLE_MOST))) return { ...read, canGrow: false }
    read = entriesMessages(window.entries)
  }
  const current = windows.get(sessionId)
  if (current === cached || (current?.file === window.file && current.size === window.size &&
      current.mtimeMs === window.mtimeMs && current.start >= window.start)) {
    windows.delete(sessionId)
    windows.set(sessionId, window)
    if (windows.size > KEPT) windows.delete(windows.keys().next().value!)
  }
  return { ...read, canGrow: canGrow() }
}
