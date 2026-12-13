import type { EngineInterface } from 'claude-code'
import { callDesktop, DESKTOP_ID_KEY, desktopIdIn, textOf } from '../launch/desktop'
import { pathKey } from '../launch/places'
import { hostKind } from '../launch/route'

// The same changes for a session Claude Desktop runs, made with Desktop's own
// session tools (Claude Desktop 2026-12), so its sidebar shows them too:
// - `ccd_session_mgmt.set_session_title` renames it; Desktop writes the
//   `custom-title` row into the transcript itself. It asks the person first
//   when they named the session themselves, outside bypass permissions.
// - `ccd_session_mgmt.delete_session` deletes it once the person at the
//   computer approves Desktop's card, in every permission mode; never the
//   session calling it. `archive_session` is the reversible fallback.
// A session names itself "self"; another is named by Desktop's id
// (`local_<uuid>`), not Claude Code's: kept when Afar learns it, else the one
// entry of Desktop's list in its folder under its title (desktopIdOf).

export const DESKTOP_TITLE = { server: 'ccd_session_mgmt', tool: 'set_session_title' } as const
export const DESKTOP_DELETE = { server: 'ccd_session_mgmt', tool: 'delete_session' } as const
export const DESKTOP_ARCHIVE = { server: 'ccd_session_mgmt', tool: 'archive_session' } as const
export const DESKTOP_UNARCHIVE = { server: 'ccd_session_mgmt', tool: 'unarchive_session' } as const
export const DESKTOP_LIST = { server: 'ccd_session_mgmt', tool: 'list_sessions' } as const

/** How long a quick call (Desktop's list of sessions) may take. */
export const QUICK_MS = 10_000
/** How long a call may wait on the person at the computer: Desktop's card stays until they answer. */
export const CONFIRM_MS = 120_000
/** A call that has not answered by then likely waits on the person: the device is told so. */
export const WAITING_AFTER_MS = 1_500

/** `late`: no answer within the wait, which may mean Desktop's card still waits on the person: never worked around. */
export type Outcome = 'done' | 'refused' | 'failed' | 'late'

/** Keeps Desktop's id of a Claude Code session, for a change made once it closed. */
export async function keepDesktopId($: EngineInterface, sessionId: string, desktopId: string): Promise<void> {
  await $.store.set(DESKTOP_ID_KEY + sessionId, desktopId).catch(() => {})
}

/**
 * A call that tells `onWaiting` once it has not answered after
 * WAITING_AFTER_MS, then answers what it came to: `done`, `refused` (Desktop
 * said no), `failed` (no Desktop tools here) or `late` (no answer within `waitMs`).
 */
export async function callWaiting($: EngineInterface, tool: { server: string; tool: string }, args: Record<string, unknown>,
  waitMs: number, onWaiting?: () => void, beforeCall?: () => void): Promise<{ outcome: Outcome; text: string }> {
  let isAnswered = false
  if (onWaiting) void $.clock.sleep(WAITING_AFTER_MS).then(() => { if (!isAnswered) onWaiting() }).catch(() => {})
  try {
    const result = await callDesktop($, tool.server, tool.tool, args, waitMs, beforeCall)
    const text = textOf(result)
    return { outcome: result?.isError ? 'refused' : 'done', text }
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error)
    return { outcome: text === 'timed-out' ? 'late' : 'failed', text }
  } finally {
    isAnswered = true
  }
}

/**
 * What Afar knows of a closed Desktop session to find it in Desktop's list
 * (manage/transcript-files.ts sessionFacts), with its Claude Code id.
 */
export type DesktopHint = { sessionId?: string; cwd?: string; title: string; lastAt: number; isWindows: boolean }
/** How far apart Desktop's last activity and the transcript's last row may be for the two to be one session. */
export const SAME_TIME_MS = 60_000

/**
 * Desktop's id for the Claude Code session `sessionId`: as kept (Desktop's
 * own answer to that session, launch/desktop.ts), else the one entry of
 * Desktop's list in the same folder under the same title, told apart by its
 * last activity where several share both. Desktop's entries do not name
 * Claude Code's id. Undefined where none or more than one fit: the caller then
 * changes nothing.
 */
export async function desktopIdOf($: EngineInterface, sessionId: string, hint: DesktopHint): Promise<string | undefined> {
  const kept = await $.store.get(DESKTOP_ID_KEY + sessionId).catch(() => undefined)
  if (typeof kept === 'string' && desktopIdIn(kept) === kept) return kept
  const listed = await callWaiting($, DESKTOP_LIST, { include_archived: true, limit: 500 }, QUICK_MS)
  if (listed.outcome !== 'done') return undefined
  return matchDesktopEntry(listed.text, hint)
}

export type Entry = { sessionId?: unknown; cwd?: unknown; title?: unknown; lastActivityAt?: unknown; link?: unknown }

/** Desktop's link to one of its sessions (`list_sessions`' `link`): opened, Desktop shows that session and starts its Claude Code. */
const DESKTOP_LINK = /^claude:\/\/claude\.ai\/epitaxy\/(local_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i

/** The link Desktop gave for `desktopId` when it is one of its own for that id, else the same link made from the id. */
export function desktopLink(desktopId: string, given?: unknown): string {
  const named = typeof given === 'string' ? DESKTOP_LINK.exec(given)?.[1] : undefined
  return named !== undefined && named.toLowerCase() === desktopId.toLowerCase() ? given as string : 'claude://claude.ai/epitaxy/' + desktopId
}

/**
 * Desktop's id and link for the Claude Code session `sessionId`, found as
 * desktopIdOf finds the id (kept, else the one match in Desktop's list), with
 * the link Desktop lists for it. A kept id stands when Desktop's list cannot
 * be read. Undefined where none or more than one fit.
 */
export async function desktopEntryOf($: EngineInterface, sessionId: string, hint: DesktopHint):
  Promise<{ desktopId: string; link: string } | undefined> {
  const kept = await $.store.get(DESKTOP_ID_KEY + sessionId).catch(() => undefined)
  const keptId = typeof kept === 'string' && desktopIdIn(kept) === kept ? kept : undefined
  // Outside Desktop (the keep-on host) its tools are not there to ask: the kept id stands alone.
  const listed = await hostKind($) === 'desktop' ? await callWaiting($, DESKTOP_LIST, { include_archived: true, limit: 500 }, QUICK_MS)
    : { outcome: 'failed' as const, text: '' }
  const desktopId = keptId ?? (listed.outcome === 'done' ? matchDesktopEntry(listed.text, hint) : undefined)
  if (!desktopId) return undefined
  const entry = listed.outcome === 'done' ? entriesIn(listed.text).find(e => e.sessionId === desktopId) : undefined
  return { desktopId, link: desktopLink(desktopId, entry?.link) }
}

/**
 * The one entry of `list_sessions`' JSON that is this session: Desktop's
 * entry under the conversation's own id (`local_<id>`, the id Desktop gives a
 * conversation it starts), else by the rules desktopIdOf names.
 */
export function matchDesktopEntry(text: string, hint: DesktopHint): string | undefined {
  const entries = entriesIn(text)
  const idOf = (e: Entry) => (typeof e.sessionId === 'string' && desktopIdIn(e.sessionId) === e.sessionId ? e.sessionId : undefined)
  const own = hint.sessionId && entries.find(e => idOf(e)?.toLowerCase() === 'local_' + hint.sessionId!.toLowerCase())
  if (own) return idOf(own)
  if (!hint.cwd || !hint.title) return undefined
  const here = pathKey(hint.cwd, hint.isWindows)
  const alike = entries.filter(e => idOf(e) && typeof e.cwd === 'string' && pathKey(e.cwd, hint.isWindows) === here &&
    isSameTitle(e.title, hint.title))
  if (alike.length === 1) return idOf(alike[0]!)
  const near = alike.filter(e => {
    const at = timeOf(e.lastActivityAt)
    return at !== undefined && Math.abs(at - hint.lastAt) <= SAME_TIME_MS
  })
  return near.length === 1 ? idOf(near[0]!) : undefined
}

/**
 * Whether Desktop's title is the one Afar read: the same once its spaces are
 * made single, or its start where Afar's was cut short with "…"
 * (accounts/transcripts.ts keeps 80 characters).
 */
function isSameTitle(desktop: unknown, read: string): boolean {
  if (typeof desktop !== 'string') return false
  const whole = desktop.replace(/\s+/g, ' ').trim()
  return whole === read || (read.endsWith('…') && read.length > 1 && whole.length >= read.length && whole.startsWith(read.slice(0, -1)))
}

/** A time Desktop gave: epoch ms or seconds, or a date string. */
export function timeOf(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value < 1e12 ? value * 1000 : value
  if (typeof value === 'string') {
    const at = Date.parse(value)
    return Number.isFinite(at) ? at : undefined
  }
  return undefined
}

/** Desktop's sessions in a `list_sessions` answer: a list, bare or as `sessions`, wherever its JSON sits in the text. */
export function entriesIn(text: string): Entry[] {
  for (const value of jsonValues(text)) {
    const list = Array.isArray(value) ? value : (value as { sessions?: unknown })?.sessions
    if (Array.isArray(list)) return list.filter((e): e is Entry => typeof e === 'object' && e !== null)
  }
  return []
}

/**
 * Each whole JSON value in a tool's text: one starting on a line of its own
 * and ending on that line or a later one. Desktop answers pretty-printed over
 * many lines (2026-12), and a structured copy may follow on one line
 * (launch/desktop.ts textOf).
 */
function* jsonValues(text: string): Generator<unknown> {
  const lines = text.split('\n')
  for (let start = 0; start < lines.length; start++) {
    if (!/^\s*[[{]/.test(lines[start]!)) continue
    for (let end = start; end < lines.length; end++) {
      if (!/[\]}]\s*$/.test(lines[end]!)) continue
      let value: unknown
      try {
        value = JSON.parse(lines.slice(start, end + 1).join('\n'))
      } catch {
        continue // Not closed yet: an inner object ends on this line.
      }
      yield value
      start = end
      break
    }
  }
}
