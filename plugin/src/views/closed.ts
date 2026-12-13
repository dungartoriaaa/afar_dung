import type { EngineInterface } from 'claude-code'
import type { Message } from '../vendor/deps.js'
import { locate, SESSION_ID } from '../accounts/transcripts'
import { features } from '../compat/features'
import { cutApi } from '../compat/session'
import { headlessIds } from '../launch/headless'
import { claudeHome, type ClaudeHome } from '../launch/projects'
import { indexed } from '../launch/transcript-index'
import { isHiddenId } from '../mirror/hidden'
import { registry, shortenFolder, type Summary } from '../mirror/registry'
import { historyRows } from './history'
import { imageReply, sizeOfId } from './images'
import { OLDER_READ_MOST } from './older'
import { readWindow, type Read } from './transcript-window'
export { WINDOW_MOST } from './transcript-window'

// A conversation no session has open, read for a phone from its transcript
// file, never written: the history page a live session would send, and the
// images on it. Only a session id is looked for, and only in this session's
// profile; never one hidden with `/afar hide`, nor a `-p` run or SDK script
// (one Afar started with no window for a person is no script).

/** Where each conversation's transcript was found, so it is looked up once (each look is an engine call per project). */
const places = new Map<string, string>()

/** The conversation's transcript and its size and time now: where it was last, in the conversations index, or looked up. */
async function transcriptFile($: EngineInterface, where: ClaudeHome, sessionId: string) {
  const known = places.get(sessionId) ?? indexed(where).find(e => e.sessionId === sessionId)?.file
  const stat = known ? await $.fs.stat(known).catch(() => undefined) : undefined
  if (known && stat?.kind === 'file') return { file: known, size: stat.size, mtimeMs: stat.mtimeMs }
  const found = await locate($, where, where.separator, sessionId)
  if (!found) return undefined
  places.set(sessionId, found.file)
  if (places.size > 500) places.delete(places.keys().next().value!)
  return { file: found.file, size: found.size, mtimeMs: found.usedAt }
}

/** The newest messages of the conversation `sessionId`, enough for `last` rows where the transcript has them. */
async function closedTranscript($: EngineInterface, sessionId: string, last: number): Promise<Read | undefined> {
  if (!SESSION_ID.test(sessionId)) return undefined
  const where = await claudeHome($)
  if (!where) return undefined
  const [isHidden, found, engine] = await Promise.all([isHiddenId($, sessionId).catch(() => true),
    transcriptFile($, where, sessionId), features($)])
  if (isHidden || !found) return undefined
  const result = await readWindow($, sessionId, found, last, engine.rangedRead)
  if (!result) return undefined
  // A `-p` run is a script nobody sat at, unless Afar started it with no window for a person.
  return result.isScript && !(await headlessIds($).catch(() => new Set<string>())).has(sessionId) ? undefined : result
}

/**
 * The page `history.get` asks for, as a live session sends it: its rows, and
 * whether "Load earlier" can show more. Undefined for a conversation a phone
 * may not read, or none.
 */
export async function closedHistory($: EngineInterface, sessionId: string, last: number): Promise<{ rows: Message[]; hasMore: boolean } | undefined> {
  const read = await closedTranscript($, sessionId, last)
  if (!read) return undefined
  const page = historyRows(sessionId, read.rows.slice(-last), cutApi(read.messages, last), last)
  // A page cut at the read's edge has more behind it only while a longer read could reach it.
  return { rows: page.rows, hasMore: read.rows.length > last || (!read.isWhole && read.canGrow) }
}

/** An image a closed conversation's history page showed, for the phone that taps it. */
export async function closedImage($: EngineInterface, sessionId: string, mediaId: string, last: number): Promise<Message[] | undefined> {
  const read = await closedTranscript($, sessionId, last)
  if (!read) return undefined
  const reply = imageReply(sessionId, mediaId, read.messages)
  if (read.isWhole || !read.canGrow || reply[0]?.type !== 'media.refused' || reply[0].reason !== 'unknown' || sizeOfId(mediaId) === undefined) return reply
  const older = await closedTranscript($, sessionId, OLDER_READ_MOST)
  return older && imageReply(sessionId, mediaId, older.messages)
}

/**
 * What ends a closed conversation's history page, as a live session's page
 * ends: the conversation as ended, which it is, under the title and folder
 * Afar's registry or the conversations index holds for it.
 */
export async function closedSummary($: EngineInterface, sessionId: string): Promise<Summary> {
  const listed = (await registry($).list().catch(() => [])).find(s => s.sessionId === sessionId)
  if (listed) return { ...listed, status: 'ended' }
  const where = await claudeHome($)
  const entry = where ? indexed(where).find(e => e.sessionId === sessionId) : undefined
  return { sessionId, title: entry?.title ?? '', status: 'ended', ...(where && entry?.cwd && { folder: shortenFolder(entry.cwd, where.home) }) }
}
