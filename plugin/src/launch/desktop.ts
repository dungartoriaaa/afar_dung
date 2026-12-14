import type { EngineInterface } from 'claude-code'
import { host } from '../compat/host'
import { transcriptActivity } from '../mirror/activity'
import { isHiddenId } from '../mirror/hidden'
import { DESKTOP_BACKGROUND } from './desktop-background'
import { pathKey } from './places'
import type { LaunchSettings } from './settings'
import type { StartTrace } from './last-start'

// A new session from a device, opened in Claude Desktop when Desktop hosts
// this process (launch/route.ts). Desktop serves its own session tools to every
// session it runs, and a mod calls a connected MCP server's tool with
// `$.mcp.call` on every supported build, as mirror/modes.ts does for the mode:
// - `ccd_session.start_session` (`initiation: "user_asked"`, `context:
//   "fresh"`) starts it in the folder, with the device's prompt, model, effort
//   and mode, and answers Desktop's id for it (`local_<uuid>`). Desktop needs
//   a prompt and at least 80 characters of `background`; it caps the model,
//   effort and mode at this session's own.
// - A session started so is linked to this one, which Desktop would wake at
//   each of its turn ends: `ccd_session_mgmt.detach_session` moves it to top
//   level at once, so this session never runs a turn for it.
// - Desktop's id is not Claude Code's session id, which the device follows.
//   Before the start a pending entry names the folder; the new session's own
//   Afar, at its start in that folder, asks Desktop who it is
//   (`get_session` with "self") and writes the link (linkDesktopStart), which
//   this side waits for. A session Claude starts has its tools off until the
//   person answers in it, so that question can go unanswered: the new session
//   also claims the one start waiting on its folder, when nothing happened in
//   it before that start was asked, with no tool at all.

export const DESKTOP_START = { server: 'ccd_session', tool: 'start_session' } as const
export const DESKTOP_DETACH = { server: 'ccd_session_mgmt', tool: 'detach_session' } as const
export const DESKTOP_SELF = { server: 'ccd_session_mgmt', tool: 'get_session' } as const

/** Desktop's own session ids. */
const DESKTOP_ID = /\blocal_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const PENDING = 'launch.desktop.pending.'
const LINK = 'launch.desktop.link.'
/** A start's claim by the session that opened for it, by the start's request id (linkDesktopStart). */
const CLAIM = 'launch.desktop.claim.'
/** Desktop's id of a Claude Code session, by Claude Code's id: for a change made once it closed (manage/desktop-tools.ts). */
export const DESKTOP_ID_KEY = 'manage.desktop.'
/**
 * How long a pending start waits for its session's Afar: Desktop can take ten seconds or more to start Claude Code
 * after it answers (seen on 2.1.341), and Afar loads after that. The link comes as soon as it does.
 */
export const LINK_WAIT_MS = 45_000
const LINK_POLL_MS = 500
const TITLE_MOST = 60

/** Desktop wants at least 80 characters: what the new session's Claude reads besides the prompt. */
export { DESKTOP_BACKGROUND } from './desktop-background'

export type DesktopRefusal = 'desktop-unavailable' | 'desktop-unlinked' | 'needs-prompt' | 'bad-setting'

type McpResult = { content?: readonly unknown[]; isError?: boolean; structuredContent?: unknown }

/** What `start_session` takes for effort and mode (its input schema, Claude Desktop 2026-12); anything else it refuses. */
export const DESKTOP_EFFORTS: readonly string[] = ['low', 'medium', 'high', 'xhigh', 'max']
export const DESKTOP_MODES: readonly string[] = ['default', 'acceptEdits', 'plan', 'auto', 'bypassPermissions']
/**
 * How long the start call may take before the device hears why not: Desktop
 * answers once the session exists, in a second or two. One that answers later
 * may still open it; the person finds it in Desktop's sidebar.
 */
export const START_WAIT_MS = 20_000

/**
 * The device's prompt as Desktop takes it: whole (no command line or variable
 * holds it, so no length cut), without NULs, trimmed; none when blank.
 */
export function desktopPrompt(text: string | undefined): string | undefined {
  return text?.replace(/\u0000/g, '').trim() || undefined
}

/** The session's title: the prompt's first line, cut to what Desktop shows. */
export function desktopTitle(prompt: string): string {
  const line = prompt.trim().split(/\r?\n/, 1)[0]!.replace(/\s+/g, ' ')
  return line.length <= TITLE_MOST ? line : line.slice(0, TITLE_MOST - 3).trimEnd() + '...'
}

/** `start_session`'s arguments: a fresh session the person asked for, in the folder as it is. */
export function startArguments(folder: string, prompt: string, settings: LaunchSettings): Record<string, unknown> {
  return {
    initiation: 'user_asked', context: 'fresh', title: desktopTitle(prompt), prompt, background: DESKTOP_BACKGROUND,
    cwd: folder, use_worktree: false,
    // `default` is the engine's own menu entry for no choice: Desktop then starts on this session's model.
    ...(settings.model !== undefined && settings.model !== 'default' && { model: settings.model }),
    ...(settings.effort !== undefined && { effort: settings.effort }),
    ...(settings.permissionMode !== undefined && { permission_mode: settings.permissionMode }),
  }
}

/** Whether Desktop takes these settings at all; one it does not is refused at once, before anything starts. */
export function desktopTakes(settings: LaunchSettings): boolean {
  return (settings.effort === undefined || DESKTOP_EFFORTS.includes(settings.effort)) &&
    (settings.permissionMode === undefined || DESKTOP_MODES.includes(settings.permissionMode))
}

/** The text blocks of a tool's answer, joined, then its structured result as JSON: Desktop may answer either way. */
export function textOf(result: McpResult | undefined): string {
  if (typeof result !== 'object' || result === null) return ''
  const blocks = Array.isArray(result.content) ? result.content : []
  const text = blocks.map(block => {
    const b = block as { type?: unknown; text?: unknown }
    return b?.type === 'text' && typeof b.text === 'string' ? b.text : ''
  }).filter(Boolean)
  const structured = result.structuredContent
  if (typeof structured === 'object' && structured !== null) {
    try { text.push(JSON.stringify(structured)) } catch { /* not plain data: the text stands alone */ }
  }
  return text.join('\n')
}

/**
 * One call to a tool Desktop serves, given up after `waitMs`. A server not
 * connected yet is connected once and called again (`$.mcp.connect` answers a
 * refusal rather than throwing). Throws what the call threw, or `timed-out`.
 */
export async function callDesktop($: EngineInterface, server: string, tool: string, args: Record<string, unknown>,
  waitMs: number, beforeCall?: () => void): Promise<McpResult> {
  beforeCall?.()
  let late = false
  const timer = $.clock.sleep(waitMs).then(() => { late = true; throw new Error('timed-out') })
  const once = (name: string) => Promise.race([$.mcp.call(name, tool, args) as Promise<McpResult>, timer])
  try {
    return await once(server)
  } catch (error) {
    if (late) throw error
    // A build without `$.mcp.connect` for this server, or none at all, keeps the first error.
    const connected = await Promise.race([Promise.resolve().then(() => $.mcp.connect(server)), timer]).catch(() => undefined) as
      { isConnected?: boolean; server?: string } | undefined
    if (!connected?.isConnected) throw error
    beforeCall?.()
    return await once(typeof connected.server === 'string' && connected.server ? connected.server : server)
  }
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

/**
 * Desktop's id for a session as a tool answers it: its `sessionId` key where
 * the answer is JSON (never `parentSessionId`), else the one id in its text.
 */
export function desktopIdIn(text: string): string | undefined {
  const keyed = /(?:^|[{,\s])"sessionId"\s*:\s*"([^"]+)"/.exec(text)?.[1]
  if (keyed !== undefined) return DESKTOP_ID.test(keyed) ? keyed : undefined
  const ids = new Set(text.match(new RegExp(DESKTOP_ID.source, 'gi')) ?? [])
  return ids.size === 1 ? [...ids][0] : undefined
}

/** Why Desktop refused, as the device is told: a setting it would not take, else Desktop not there to start it. */
function refusalOf(text: string): DesktopRefusal {
  return /permission[_ ]mode|\bmodel\b|\beffort\b/i.test(text) ? 'bad-setting' : 'desktop-unavailable'
}

/**
 * Opens the session in Claude Desktop: its Claude Code session id, linked by
 * the new session's Afar, with the prompt taken; else why not, within
 * START_WAIT_MS and LINK_WAIT_MS. Never starts any other engine. `trace`
 * keeps the step reached and Desktop's words for /afar doctor.
 */
export async function openInDesktop($: EngineInterface, folder: string, prompt: string | undefined, settings: LaunchSettings,
  requestId: string, isWindows: boolean, trace?: StartTrace): Promise<{ sessionId: string; hasPrompt: true } | { reason: DesktopRefusal }> {
  if (!prompt?.trim()) return { reason: 'needs-prompt' }
  if (!desktopTakes(settings)) return { reason: 'bad-setting' }
  const pending = PENDING + requestId
  const askedAt = Date.now()
  await $.store.set(pending, { cwd: pathKey(folder, isWindows), at: askedAt, until: askedAt + LINK_WAIT_MS * 2 })
  try {
    trace?.step('start')
    let result: McpResult
    try {
      result = await callDesktop($, DESKTOP_START.server, DESKTOP_START.tool, startArguments(folder, prompt.trim(), settings), START_WAIT_MS)
    } catch (error) {
      trace?.detail(messageOf(error))
      return { reason: 'desktop-unavailable' }
    }
    const text = textOf(result)
    if (result?.isError) {
      trace?.detail(text || 'refused with no reason')
      return { reason: refusalOf(text) }
    }
    const desktopId = desktopIdIn(text)
    if (!desktopId) {
      trace?.detail(text ? 'no session id in: ' + text : 'empty answer')
      return { reason: 'desktop-unavailable' }
    }
    // Not linked to this session: Desktop would wake it at each of the new one's turn ends.
    trace?.step('detach')
    await callDesktop($, DESKTOP_DETACH.server, DESKTOP_DETACH.tool, { session_id: desktopId }, LINK_POLL_MS * 10).catch(() => undefined)
    trace?.step('link')
    const sessionId = await linkedSession($, desktopId, requestId)
    // Kept for a change made once it closed (manage/desktop-tools.ts), also when the session linked by its claim alone.
    if (sessionId) await $.store.set(DESKTOP_ID_KEY + sessionId, desktopId).catch(() => {})
    if (!sessionId) trace?.detail('Desktop opened ' + desktopId + '; its Afar did not link it within ' + LINK_WAIT_MS / 1000 + ' s')
    return sessionId ? { sessionId, hasPrompt: true } : { reason: 'desktop-unlinked' }
  } finally {
    await Promise.all([pending, CLAIM + requestId].map(key => $.store.delete(key).catch(() => {})))
  }
}

/**
 * The Claude Code session id the new session's Afar wrote, waited for a while: for Desktop's id, which it asked
 * Desktop for, or as its claim of this start, which needs no tool.
 */
async function linkedSession($: EngineInterface, desktopId: string, requestId: string): Promise<string | undefined> {
  const keys = [LINK + desktopId, CLAIM + requestId]
  for (let i = 0; i <= LINK_WAIT_MS / LINK_POLL_MS; i++) {
    if (i > 0) await $.clock.sleep(LINK_POLL_MS)
    for (const key of keys) {
      const value = await $.store.get(key).catch(() => undefined)
      if (typeof value === 'string' && SESSION_ID.test(value)) {
        await Promise.all(keys.map(one => $.store.delete(one).catch(() => {})))
        return await isHiddenId($, value).catch(() => true) ? undefined : value
      }
    }
  }
  return undefined
}

/**
 * At the start of a session Desktop runs: when a device's start waits on this
 * folder, claims it when it is the only one, then asks Desktop for this
 * session's own id and writes the link. Costs nothing (no tool call) when no
 * start waits here.
 */
export async function linkDesktopStart($: EngineInterface): Promise<void> {
  const keys = (await $.store.keys()).filter(key => key.startsWith(PENDING))
  if (!keys.length) return
  const [cwd, sessionId, { isWindows }] = await Promise.all([$.session.cwd(), $.session.id(), host($)])
  const here = pathKey(cwd, isWindows)
  const now = Date.now()
  /** The starts waiting on this folder, by request id, with when each was asked. */
  const waiting: { requestId: string; at: number }[] = []
  for (const key of keys) {
    const entry = await $.store.get(key).catch(() => undefined) as { cwd?: unknown; at?: unknown; until?: unknown } | undefined
    if (entry?.cwd !== here || typeof entry.until !== 'number' || entry.until <= now) continue
    waiting.push({ requestId: key.slice(PENDING.length), at: typeof entry.at === 'number' ? entry.at : 0 })
  }
  if (!waiting.length || !SESSION_ID.test(sessionId)) return
  // This runs alongside mirror startup, before it may have written the marker.
  if (sessionId === await $.env.get('AFAR_HIDDEN_SESSION_ID').catch(() => undefined) ||
      await isHiddenId($, sessionId).catch(() => true)) return
  // The one start waiting here, claimed with no tool, unless this session had activity before it was asked (one the
  // person reopened). Two waiting on one folder are told apart by Desktop's id alone, below.
  const [only] = waiting
  if (waiting.length === 1 && only!.at > 0) {
    const active = await transcriptActivity($, sessionId, cwd)
    if (active === undefined || active >= only!.at) await $.store.set(CLAIM + only!.requestId, sessionId)
  }
  const result = await callDesktop($, DESKTOP_SELF.server, DESKTOP_SELF.tool, { session_id: 'self' }, LINK_WAIT_MS).catch(() => undefined)
  const desktopId = !result || result.isError ? undefined : desktopIdIn(textOf(result))
  if (!desktopId) return
  await $.store.set(LINK + desktopId, sessionId)
  await $.store.set(DESKTOP_ID_KEY + sessionId, desktopId).catch(() => {})
}
