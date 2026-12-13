import type { EngineInterface } from 'claude-code'
import { machineOf } from '../browser/core-download'
import { systemTool } from '../compat/host'
import { DESKTOP_ID_KEY, desktopIdIn } from './desktop'
import { desktopEntryOf, keepDesktopId } from '../manage/desktop-tools'
import { locateChecked, sessionFacts } from '../manage/transcript-files'
import { registry } from '../mirror/registry'
import type { ClaudeHome } from './projects'

// A Claude Desktop session with no process (Desktop restarted, or it let the
// session go) is woken from the phone the way the person would at the
// computer: Desktop's own link to it (`claude://claude.ai/epitaxy/local_<uuid>`,
// the `link` of `ccd_session_mgmt.list_sessions`) opened with the OS opener
// makes Desktop show it and start its Claude Code, with no message sent and
// no turn run (seen on Windows, 2026-12-10, live within seconds). That process
// loads Afar like any other and joins the registry, and the phone's prompt
// and files then go to it as to any live session. Desktop's
// `send_message` is never used: it would wrap the prompt as one from another
// session. Nothing else starts: no CLI stands in for Desktop.

/**
 * How long the hub waits for the woken session to join the registry: Desktop
 * can take ten seconds or more to start Claude Code (launch/desktop.ts
 * LINK_WAIT_MS), and Afar loads after that.
 */
export const WAKE_WAIT_MS = 45_000
const WAKE_POLL_MS = 500

/**
 * `desktop-unknown`: Desktop's list has no one entry for it (the person opens
 * it in Desktop); `desktop-late`: opened, but its session did not join in time.
 */
export type WakeRefusal = 'desktop-unknown' | 'desktop-late' | 'failed'

/** Desktop's id kept for the Claude Code session (launch/desktop.ts DESKTOP_ID_KEY), if any. */
export async function keptDesktopId($: EngineInterface, sessionId: string): Promise<string | undefined> {
  const kept = await $.store.get(DESKTOP_ID_KEY + sessionId).catch(() => undefined)
  return typeof kept === 'string' && desktopIdIn(kept) === kept ? kept : undefined
}

/** Opens Desktop's link with the OS's own opener, by full path on Windows; whether it started. */
export async function openDesktopLink($: EngineInterface, link: string, isWindows: boolean): Promise<boolean> {
  const isMac = !isWindows && (await machineOf($))?.sysname === 'Darwin'
  const argv = isWindows ? [await systemTool($, 'rundll32.exe'), 'url.dll,FileProtocolHandler', link]
    : isMac ? ['/usr/bin/open', link] : ['xdg-open', link]
  try {
    return (await $.process.run(argv, { timeoutMs: 15_000 })).exitCode === 0
  } catch {
    return false
  }
}

/** Whether the session joined the registry within `waitMs`. */
async function joins($: EngineInterface, sessionId: string, waitMs: number): Promise<boolean> {
  const book = registry($)
  for (let waited = 0; ; waited += WAKE_POLL_MS) {
    const members = await book.read().catch(() => [])
    if (members.some(m => m.summary.sessionId === sessionId)) return true
    if (waited >= waitMs) return false
    await $.clock.sleep(WAKE_POLL_MS)
  }
}

/**
 * Wakes the Desktop session that ran the Claude Code conversation
 * `sessionId`, from a session Desktop runs or, by a kept id, from any: finds Desktop's entry for it
 * (manage/desktop-tools.ts desktopEntryOf), opens its link, and waits until
 * it is live in Afar's registry. Desktop's id is kept once it is.
 */
export async function wakeDesktopSession($: EngineInterface, sessionId: string, where: ClaudeHome): Promise<'woken' | WakeRefusal> {
  const found = await locateChecked($, where, sessionId)
  if ('reason' in found) return 'desktop-unknown'
  const facts = await sessionFacts($, found)
  if (!facts) return 'failed'
  const entry = await desktopEntryOf($, sessionId, { sessionId, ...(facts.cwd && { cwd: facts.cwd }), title: facts.title,
    lastAt: facts.lastAt, isWindows: where.isWindows })
  if (!entry) return 'desktop-unknown'
  if (!(await openDesktopLink($, entry.link, where.isWindows))) return 'failed'
  if (!(await joins($, sessionId, WAKE_WAIT_MS))) return 'desktop-late'
  await keepDesktopId($, sessionId, entry.desktopId)
  return 'woken'
}
