import type { EngineInterface } from 'claude-code'
import type { Message } from '../vendor/deps.js'
import { endTerminal, type ExitOwner } from './terminal-exit'
import { claudeHome, type ClaudeHome } from '../launch/projects'
import { RUNNING_MS } from '../launch/resume'
import { hostKind } from '../launch/route'
import { namedByProcess } from '../launch/running'
import { registry } from '../mirror/registry'
import { DESKTOP_ID_KEY, desktopIdIn } from '../launch/desktop'
import { isListed, noteArchived } from './archived'
import { CONFIRM_MS, DESKTOP_ARCHIVE, DESKTOP_DELETE, DESKTOP_TITLE, DESKTOP_UNARCHIVE, callWaiting, desktopIdOf, keepDesktopId,
  type Outcome } from './desktop-tools'
import { appendTitle, locateChecked, removeSession, sessionFacts, type Located, type SessionFacts } from './transcript-files'

// A device renames, deletes, archives or restores a session (`session.change`),
// and the computer does it as Claude Code or Claude Desktop would:
// - A live session is changed by its own Afar (changeLive): a rename runs
//   Claude Code's `/rename`, or Desktop's tool for a session Desktop runs; it
//   is never deleted while it runs.
// - A live session open and idle (Claude Desktop keeps an idle session's
//   process for good) is handled by the hub (deleteOpen): it can archive its
//   own Desktop session, or delete a terminal one once it ended as /exit ends it.
// - A closed one is changed by the hub (changeClosed): a rename appends the
//   row `/rename` writes, a delete removes its files as Claude Code does.
// - A session that ran under Claude Desktop (its transcript's rows say so) is
//   changed only through Desktop's own tools, never by its files: Desktop
//   keeps its own record and title. A closed one is found in Desktop's list by
//   folder and title, else nothing is touched. Desktop's confirmation waits on
//   the person at the computer (the device is told).
// - Archive and restore are Claude Desktop's alone (a terminal session has no
//   archive): an idle or closed Desktop session is archived as delete finds it,
//   and an archived one is restored by Desktop's id from `archived.list`.
//   Desktop's list after the call says whether it took effect.
// Pins are each device's own and never reach the computer.
// The asking device gets the answer with its request id; every device gets a
// rename or delete that went through.

type Change = Extract<Message, { type: 'session.change' }>
type Changed = Extract<Message, { type: 'session.changed' }>
/**
 * Why a change was not made. `no-desktop`: a Claude Desktop session, and no
 * Desktop session here can call Desktop's tools for it; `desktop-unmatched`:
 * Desktop lists no one session that is surely it, so nothing was touched;
 * `end-first`: an open session Afar cannot end, the person ends it there.
 */
export type ChangeReason = 'running' | 'bad-request' | 'missing' | 'unsafe' | 'no-desktop' | 'desktop-unmatched' | 'no-answer' |
  'desktop-refused' | 'failed' | 'end-first' | 'no-archive'

/** Where answers go: to the asking device, or (`toAll`) to every device present. */
export type Reply = (m: Message, toAll?: boolean) => void

/** The longest name a device may give: Claude Desktop shows about 60 characters of one. */
export const TITLE_MOST = 200
const ACTIONS = new Set(['rename', 'delete', 'archive', 'unarchive'])
const DELETE_REASON = 'The person asked to delete this session from a phone or browser paired through Afar.'
const ARCHIVE_REASON = 'The person asked to archive this session from a phone or browser paired through Afar.'
/** Why Desktop's call did not go through, as a device hears it. */
const desktopReason = (outcome: Outcome): ChangeReason =>
  outcome === 'refused' ? 'desktop-refused' : outcome === 'late' ? 'no-answer' : 'no-desktop'

/** The name as Claude Code keeps it: one line, spaces collapsed, at most TITLE_MOST; undefined when empty or too long. */
export function cleanTitle(title: string | undefined): string | undefined {
  // Control characters (new lines among them) become spaces: a name is one line.
  const line = (title ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
  return line && line.length <= TITLE_MOST ? line : undefined
}

/** Whether the ask can be done at all: a known action, with a name for a rename and Desktop's id for a restore. */
export function isValidChange(m: Change): boolean {
  return ACTIONS.has(m.action) && (m.action !== 'rename' || cleanTitle(m.title) !== undefined) &&
    (m.action !== 'unarchive' || desktopIdIn(m.sessionId) === m.sessionId)
}

function changed(m: Change, result: string, extra: { reason?: ChangeReason; title?: string; restoredIds?: string[] } = {}, isBroadcast = false): Changed {
  return { v: 1, type: 'session.changed', sessionId: m.sessionId, action: m.action, result, ...(!isBroadcast && { requestId: m.requestId }), ...extra }
}

/** The answer to the asking device, and to every device a change that went through. */
function finish(reply: Reply, m: Change, result: 'done' | 'archived', title?: string, restoredIds?: string[]) {
  const extra = { ...(title !== undefined && { title }), ...(restoredIds?.length && { restoredIds }) }
  reply(changed(m, result, extra))
  reply(changed(m, result, extra, true), true)
}

const refuse = (reply: Reply, m: Change, reason: ChangeReason) => reply(changed(m, 'refused', { reason }))

/** What the live session offers its own Afar for a change. */
export type LiveSide = {
  isDesktop: boolean
  /** Shows the new name on every device at once (the summary's title). */
  retitle(title: string): void
}

/**
 * A change of a live session, made by its own Afar. A rename in Desktop goes
 * through Desktop's tool (which may wait on the person at the computer), else
 * through Claude Code's `/rename`, which the engine runs once the turn ends.
 */
export async function changeLive($: EngineInterface, m: Change, side: LiveSide, reply: Reply): Promise<void> {
  if (!isValidChange(m)) return refuse(reply, m, 'bad-request')
  if (m.action === 'archive' && !side.isDesktop) return refuse(reply, m, 'no-archive')
  if (m.action !== 'rename') return refuse(reply, m, 'running')
  const title = cleanTitle(m.title)!
  if (side.isDesktop) {
    const set = await callWaiting($, DESKTOP_TITLE, { session_id: 'self', title }, CONFIRM_MS, () => reply(changed(m, 'waiting')))
    if (set.outcome === 'refused') return refuse(reply, m, 'desktop-refused')
    // Desktop's card may still wait on the person: /rename in its stead would go around their answer.
    if (set.outcome === 'late') return refuse(reply, m, 'no-answer')
    if (set.outcome === 'done') {
      side.retitle(title)
      return finish(reply, m, 'done', title)
    }
    // No Desktop tools here (a session Claude started has them off until the person answers in it): refused, not
    // renamed by /rename, whose name Desktop's sidebar would not show.
    return refuse(reply, m, 'no-desktop')
  }
  try {
    await $.command.run({ command: 'rename', args: title })
  } catch {
    return refuse(reply, m, 'failed')
  }
  side.retitle(title)
  finish(reply, m, 'done', title)
}

/**
 * A change of a session no Afar session has open, made by the hub, from what
 * its transcript says: a Claude Desktop session through Desktop alone
 * (changeInDesktop), any other from its files.
 */
export async function changeClosed($: EngineInterface, m: Change, reply: Reply, now = Date.now()): Promise<void> {
  if (!isValidChange(m)) return refuse(reply, m, 'bad-request')
  if (m.action === 'unarchive') return unarchive($, m, reply)
  const where = await claudeHome($)
  if (!where) return refuse(reply, m, 'failed')
  const found = await locateChecked($, where, m.sessionId)
  if ('reason' in found) return refuse(reply, m, found.reason)
  // Unreadable, it cannot be told from a Desktop session: nothing is changed.
  const facts = await sessionFacts($, found)
  if (!facts) return refuse(reply, m, 'failed')
  if (facts.isDesktop) return changeInDesktop($, m, where, found, facts, reply, now)
  if (m.action === 'archive') return refuse(reply, m, 'no-archive')
  if (m.action === 'rename') {
    const title = cleanTitle(m.title)!
    if (!(await appendTitle($, where, found, m.sessionId, title))) return refuse(reply, m, 'failed')
    return finish(reply, m, 'done', title)
  }
  if (await mayRunOutside($, m.sessionId, found, now)) return refuse(reply, m, 'running')
  // A Claude Code without Afar runs it (a folder Afar is off in): its files stay until the person ends it there.
  const running = await namedByProcess($, m.sessionId, where.isWindows)
  if (running !== false) return refuse(reply, m, running ? 'end-first' : 'failed')
  const removed = await removeSession($, where, found)
  if (removed !== true) return refuse(reply, m, removed.reason)
  finish(reply, m, 'done')
}

/** Written lately with no Afar session on it: a Claude Code outside Afar may still run it, as a resume would refuse it. */
async function mayRunOutside($: EngineInterface, sessionId: string, found: Located, now: number): Promise<boolean> {
  if (now - found.usedAt >= RUNNING_MS) return false
  const closed = await registry($).closed().catch(() => new Set<string>())
  return !closed.has(sessionId)
}

/** The surface in Afar's list, and the current status when this process owns the session. */
export type OpenSession = { surface?: string; ownStatus?: () => string; exitOwner?: ExitOwner }

/**
 * A delete of a session open and idle on the computer, made by the hub; one
 * whose turn runs or waits on the person is refused by its own Afar
 * (changeLive). Claude Desktop keeps an idle session's process open for good,
 * so idle is its stopped state:
 * - The hub's own Desktop session archives itself, which ends it. Only its
 *   owner knows whether a new turn has started since the last registry write.
 * - A terminal session is asked to end as /exit ends it (terminal-exit.ts),
 *   and its files go as a closed one's once Afar sees it end. The hub's own
 *   session, or one in an editor, is left for the person to end there.
 */
export async function deleteOpen($: EngineInterface, m: Change, open: OpenSession, reply: Reply): Promise<void> {
  if (m.action !== 'delete' && m.action !== 'archive') return refuse(reply, m, 'bad-request')
  const where = await claudeHome($)
  if (!where) return refuse(reply, m, 'failed')
  const found = await locateChecked($, where, m.sessionId)
  if ('reason' in found) return refuse(reply, m, found.reason)
  const facts = await sessionFacts($, found)
  if (!facts) return refuse(reply, m, 'failed')
  if (open.surface === 'desktop' || (open.surface !== 'cli' && facts.isDesktop)) {
    if (!open.ownStatus) return refuse(reply, m, 'end-first')
    if (open.ownStatus() !== 'idle') return refuse(reply, m, 'running')
    return archiveSelf($, m, reply, open.ownStatus)
  }
  if (m.action === 'archive') return refuse(reply, m, 'no-archive')
  if (open.surface !== 'cli' || open.ownStatus || !open.exitOwner) return refuse(reply, m, 'end-first')
  const outcome = await endTerminal($, m.sessionId, open.exitOwner)
  if (outcome === 'unknown') return reply(changed(m, 'unknown'))
  if (outcome === 'refused') return refuse(reply, m, 'end-first')
  const removed = await removeSession($, where, found)
  if (removed !== true) return refuse(reply, m, removed.reason)
  finish(reply, m, 'done')
}

/**
 * The hub's own Desktop session archives itself, which ends it: Desktop asks
 * the person first outside auto and bypass permissions, and the device hears
 * it waits there. The answer goes out before the conversation ends.
 */
async function archiveSelf($: EngineInterface, m: Change, reply: Reply, ownStatus: () => string): Promise<void> {
  const isArchive = m.action === 'archive'
  // Noted first: once archived, this conversation may end before anything after the call runs.
  const keptId = await $.store.get(DESKTOP_ID_KEY + m.sessionId).catch(() => undefined)
  await noteArchived($, { sessionId: m.sessionId, desktopId: typeof keptId === 'string' ? keptId : '' })
  const archived = await callWaiting($, DESKTOP_ARCHIVE, { session_id: 'self', reason: isArchive ? ARCHIVE_REASON : DELETE_REASON },
    CONFIRM_MS, () => reply(changed(m, 'waiting')), () => {
      if (ownStatus() !== 'idle') throw Error('session-running')
    })
  if (archived.outcome === 'done') return finish(reply, m, isArchive ? 'done' : 'archived')
  await noteArchived($, { restored: (_desktopId, id) => id === m.sessionId })
  refuse(reply, m, archived.text === 'session-running' ? 'running' : desktopReason(archived.outcome))
}

/**
 * A Desktop session archived by Desktop's id, which Desktop asks the person
 * about outside auto and bypass permissions (the device hears it waits).
 * Desktop answers in words when it keeps a session (one still working or
 * pinned): still in its list afterwards, it was not archived.
 */
async function archiveInDesktop($: EngineInterface, m: Change, desktopId: string, reply: Reply): Promise<void> {
  const archived = await callWaiting($, DESKTOP_ARCHIVE, { session_id: desktopId, reason: ARCHIVE_REASON }, CONFIRM_MS,
    () => reply(changed(m, 'waiting')))
  if (archived.outcome !== 'done') return refuse(reply, m, desktopReason(archived.outcome))
  if (await isListed($, desktopId)) return refuse(reply, m, 'desktop-refused')
  await keepDesktopId($, m.sessionId, desktopId)
  await noteArchived($, { sessionId: m.sessionId, desktopId })
  finish(reply, m, 'done')
}

/** An archived Desktop session back in Desktop's list, by Desktop's id; only a session Desktop runs can ask. */
async function unarchive($: EngineInterface, m: Change, reply: Reply): Promise<void> {
  if (await hostKind($) !== 'desktop') return refuse(reply, m, 'no-desktop')
  const restored = await callWaiting($, DESKTOP_UNARCHIVE, { session_id: m.sessionId }, CONFIRM_MS, () => reply(changed(m, 'waiting')))
  if (restored.outcome !== 'done') return refuse(reply, m, desktopReason(restored.outcome))
  // A missing id may simply fall outside Desktop's active-list window.
  if (await isListed($, m.sessionId) !== true) return reply(changed(m, 'unknown'))
  const restoredIds = await noteArchived($, { restored: id => id === m.sessionId })
  finish(reply, m, 'done', undefined, restoredIds.get(m.sessionId))
}

/**
 * A closed Claude Desktop session, renamed or deleted with Desktop's tools
 * from a session Desktop runs, once it is found in Desktop's list; else
 * refused, its files untouched.
 */
async function changeInDesktop($: EngineInterface, m: Change, where: ClaudeHome, found: Located, facts: SessionFacts,
  reply: Reply, now: number): Promise<void> {
  if (await hostKind($) !== 'desktop') return refuse(reply, m, 'no-desktop')
  if (m.action !== 'rename') {
    // A missed heartbeat leaves a row marked ended; only a clean close removes the owner's row.
    const sessions = await registry($).list()
    if (sessions.some(s => s.sessionId === m.sessionId)) return refuse(reply, m, 'end-first')
    if (await mayRunOutside($, m.sessionId, found, now)) return refuse(reply, m, 'running')
  }
  const desktopId = await desktopIdOf($, m.sessionId, { sessionId: m.sessionId, ...(facts.cwd && { cwd: facts.cwd }), title: facts.title,
    lastAt: facts.lastAt, isWindows: where.isWindows })
  if (!desktopId) return refuse(reply, m, 'desktop-unmatched')
  if (m.action === 'delete') return deleteInDesktop($, m, found, desktopId, reply)
  if (m.action === 'archive') return archiveInDesktop($, m, desktopId, reply)
  const title = cleanTitle(m.title)!
  const set = await callWaiting($, DESKTOP_TITLE, { session_id: desktopId, title }, CONFIRM_MS, () => reply(changed(m, 'waiting')))
  if (set.outcome === 'done') return finish(reply, m, 'done', title)
  refuse(reply, m, set.outcome === 'refused' ? 'desktop-refused' : set.outcome === 'late' ? 'no-answer' : 'no-desktop')
}

/**
 * Desktop deletes it once the person at the computer approves its card; the
 * device hears it waits there. Gone when its transcript is gone. A delete
 * Desktop refused (often with no one at the computer to approve its card, the
 * ask having come from a device) or could not take archives it instead: the
 * session leaves Desktop's list and can be brought back there, and Desktop asks
 * about that only outside auto and bypass permissions. One still waiting on
 * the person when the wait ends is left to their answer.
 */
async function deleteInDesktop($: EngineInterface, m: Change, found: Located, desktopId: string, reply: Reply): Promise<void> {
  reply(changed(m, 'waiting'))
  const deleted = await callWaiting($, DESKTOP_DELETE, { session_ids: [desktopId], reason: DELETE_REASON }, CONFIRM_MS)
  const isGone = !(await $.fs.exists(found.file).catch(() => true))
  if (isGone) {
      return finish(reply, m, 'done')
  }
  // Still waiting on the person (their card stays): no second card, and nothing done around it.
  if (deleted.outcome === 'late') return refuse(reply, m, 'no-answer')
  const archived = await callWaiting($, DESKTOP_ARCHIVE, { session_id: desktopId, reason: DELETE_REASON }, CONFIRM_MS)
  if (archived.outcome === 'done') {
      await noteArchived($, { sessionId: m.sessionId, desktopId })
      return finish(reply, m, 'archived')
  }
  refuse(reply, m, archived.outcome === 'refused' ? 'desktop-refused' : 'no-answer')
}
