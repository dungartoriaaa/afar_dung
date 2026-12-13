import type { EngineInterface } from 'claude-code'
import { machineOf, obtainHelper } from '../browser/core-download'
import { namedHelper } from '../browser/folders'
import { CORE_RELEASE } from '../browser/core-release'
import { fetchCompat } from '../compat/http'
import { host } from '../compat/host'
import { startChild, type ChildDeps, type Running } from './child'
import { afarLines } from '../log-lines'
import { dropQuestion } from './relay'
import { answer, createConfirms, type DashboardActions } from './routes'

// `/afar dashboard` and the afar_dashboard tool: Afar's settings in a browser
// on this computer, off until asked for (docs/agents.md). One per session
// process; the transcript and Claude read only whether it opened.

export const NO_HELPER_TEXT = "The dashboard runs in Afar's helper (afar-core), which is not on this computer yet. " +
  '/afar shows your phones, relay and accounts in the Afar pane instead.'
export const OPENED = 'opened'

const log = afarLines
let running: Running | undefined
let starting: Promise<string> | undefined

/** The port of the dashboard running now, which Claude's browser tools refuse (browser/link.ts). */
export function dashboardPort(): number | undefined {
  return running?.port
}

type HookEnv = { hookEnv(): Promise<Record<string, string>> }

/** `/afar dashboard [stop]`: one line back, never the link. */
export async function dashboardCommand($: EngineInterface, args: string, actions: DashboardActions): Promise<string> {
  if (/^stop$/i.test(args)) return stopDashboard()
  if (args) return 'Type /afar dashboard to open it, or /afar dashboard stop to stop it.'
  return openDashboard($, actions)
}

export async function stopDashboard(): Promise<string> {
  const now = running
  if (!now) return 'The dashboard is not running.'
  running = undefined
  await now.stop()
  return 'The dashboard stopped.'
}

/** Starts the helper and opens its page, or opens a fresh link to the one running (its first link is spent). */
export async function openDashboard($: EngineInterface, actions: DashboardActions): Promise<string> {
  if (starting) return starting
  starting = (async () => {
    // Its one-time link was used: a new helper gives a new one.
    if (running) await stopDashboard()
    const helper = await dashboardHelper($)
    if ('problem' in helper) return helper.problem
    const env = await ($.process as unknown as HookEnv).hookEnv().catch(() => undefined)
    // Its questions belong to this helper alone; a new one starts with none.
    const confirms = createConfirms()
    const deps: ChildDeps = {
      spawn: argv => $.process.spawn({ argv }) as unknown as ReturnType<ChildDeps['spawn']>,
      post: (port, token, path, body) => fetchCompat($, `http://127.0.0.1:${port}${path}`, {
        method: 'POST',
        headers: { authorization: 'Bearer ' + token, ...(body !== undefined && { 'content-type': 'application/json' }) },
        ...(body !== undefined && { body: JSON.stringify(body) }),
        timeoutMs: 5_000,
      }).then(response => response.status),
      every: (ms, fn) => $.clock.every(ms, fn),
      after: (ms, fn) => $.clock.after(ms, fn),
      open: url => openInBrowser($, url),
      answer: request => answer(request, actions, { helperVersion: started?.helperVersion ?? '' }, log, confirms),
      note: text => log.add(text),
    }
    let started: Running | undefined
    const result = await startChild(helper.binary, env?.CLAUDE_PID || '1', deps)
    if ('problem' in result) return result.problem
    started = result
    running = result
    void result.done.then(() => {
      if (running === result) running = undefined
      // Nobody is left to answer a relay question this page was asked.
      if (!running) dropQuestion()
    })
    return OPENED
  })()
  try {
    return await starting
  } finally {
    starting = undefined
  }
}

/** The helper, or one line saying there is none: never downloaded for this without a pin. */
async function dashboardHelper($: EngineInterface): Promise<{ binary: string } | { problem: string }> {
  if (!(await namedHelper($)) && !CORE_RELEASE.version) return { problem: NO_HELPER_TEXT }
  const helper = await obtainHelper($).catch(() => ({ problem: NO_HELPER_TEXT }))
  return 'problem' in helper ? { problem: NO_HELPER_TEXT } : helper
}

/**
 * Opens a link in the default browser with the OS's own command; whether it
 * started. The dashboard's link carries its one-time token in the fragment:
 * the opener's command line shows it for a moment (on Windows only to this
 * user and administrators; on Linux to other users too, and for a browser's
 * whole life when this cold-starts it). The helper therefore takes the
 * token once, within a minute, and stops when it is used a second time.
 */
export async function openInBrowser($: EngineInterface, url: string): Promise<boolean> {
  const { isWindows } = await host($)
  const isMac = !isWindows && (await machineOf($))?.sysname === 'Darwin'
  const argv = isWindows ? ['rundll32', 'url.dll,FileProtocolHandler', url] : isMac ? ['open', url] : ['xdg-open', url]
  try {
    const ran = await $.process.run(argv, { timeoutMs: 15_000 })
    return ran.exitCode === 0
  } catch {
    return false
  }
}
