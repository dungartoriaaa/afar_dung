import type { EngineInterface } from 'claude-code'
import { locate, readRange } from '../accounts/transcripts'
import { features } from '../compat/features'
import { sessionFacts } from '../compat/session'
import { transcriptFolderName } from '../launch/places'
import { claudeHome } from '../launch/projects'

// When a session last had real activity, for the phone's "20 min ago" and the
// order of its lists: the newest prompt or answer in its transcript. Never the
// file's time, which Claude Code moves when it starts or resumes a session (it
// writes its title, mode, last prompt and cost then), nor a process start.

/** How much of the transcript's end is read for its newest prompt or answer. */
const TAIL = 1024 * 1024
/** The largest transcript read whole on a build without ranged reads; a larger one says nothing. */
const WHOLE_MOST = 4_000_000

/**
 * The time of the newest prompt or answer in transcript text (JSON lines, a
 * line cut at a range's edge skipped), or none. Claude Code's own notes (meta
 * rows) and a subagent's rows kept beside the main ones are not the conversation's.
 */
export function lastActivity(text: string): number | undefined {
  const lines = text.split('\n')
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i]!
    // A substring test first: a large tool output costs no parse.
    if (!line.includes('"user"') && !line.includes('"assistant"')) continue
    let row: Record<string, unknown>
    try {
      row = JSON.parse(line) as Record<string, unknown>
    } catch {
      continue
    }
    if (!row || (row.type !== 'user' && row.type !== 'assistant') || row.isMeta || row.isSidechain) continue
    const at = typeof row.timestamp === 'string' ? Date.parse(row.timestamp) : NaN
    if (Number.isFinite(at) && at > 0) return Math.floor(at)
  }
  return undefined
}

/** This session's transcript file: as the engine names it (2.1.328 on), else where Claude Code keeps it. */
export async function transcriptFile($: EngineInterface, sessionId: string, cwd?: string): Promise<string | undefined> {
  const named = ((await sessionFacts($)) as { transcriptPath?: unknown }).transcriptPath
  if (typeof named === 'string') return named || undefined
  const where = await claudeHome($)
  if (!where) return undefined
  const guess = [where.config, 'projects', transcriptFolderName(cwd ?? await $.session.cwd()), sessionId + '.jsonl'].join(where.separator)
  if ((await $.fs.stat(guess).catch(() => undefined))?.kind === 'file') return guess
  return (await locate($, where, where.separator, sessionId))?.file
}

/** When this session last had real activity, from its transcript (lastActivity); none when it has none or cannot be read. */
export async function transcriptActivity($: EngineInterface, sessionId: string, cwd: string): Promise<number | undefined> {
  try {
    const file = await transcriptFile($, sessionId, cwd)
    if (!file) return undefined
    const [stat, { rangedRead }] = await Promise.all([$.fs.stat(file), features($)])
    if (stat.kind !== 'file') return undefined
    if (rangedRead) {
      const from = Math.max(0, stat.size - TAIL)
      return lastActivity(await readRange($, file, from, stat.size - from))
    }
    return stat.size <= WHOLE_MOST ? lastActivity(await $.fs.read(file)) : undefined
  } catch {
    return undefined
  }
}
