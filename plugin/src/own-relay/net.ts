import type { EngineInterface } from 'claude-code'
import { installNetService, netBinary, netState } from './net-service'
import type { RelayPlan } from './service'
import { BUILT_IN_STEPS, type Stage } from './steps'

// The relay on this computer published by afar-net, the Tailscale node built
// into Afar (docs/no-server-embedded.md): its service runs `afar-net up`, and
// this reads where it stands with `afar-net status`, turns each state into one
// line and at most one link for the person (sign in, approve, turn Funnel on),
// and waits until the relay has its public https address.

/** One state as `afar-net status` prints it (net/events.go). */
export type NetStatus = {
  state: 'starting' | 'needs-login' | 'needs-approval' | 'needs-funnel' | 'ready' | 'error' | 'stopped' | 'logged-out'
  url?: string
  text?: string
  keyExpiry?: string
  error?: string
  running?: boolean
}

/**
 * What the pane and the transcript show for a state: one line, and the page
 * to open when there is one. `isSignIn` marks Tailscale's one-time sign-in
 * page: whoever opens it first owns the node, so it never reaches Claude
 * (net-tool.ts), as no pairing link or code does.
 */
export type NetStep = { text: string; link?: string; isSignIn?: true }

/** How long the person has to sign in and turn Funnel on before the setup stops waiting. */
export const NET_WAIT_MS = 15 * 60_000
/** `afar-net status` is a local call, so each change of state shows within a second. */
export const POLL_MS = 1000
/** A node that has not reported for this long after its service started did not start. */
const START_MS = 60_000
/** Within this of its key's expiry, the person is told to sign in again or turn expiry off. */
const EXPIRY_WARN_MS = 30 * 24 * 60 * 60_000
export const ADMIN_MACHINES = 'https://login.tailscale.com/admin/machines'

const STATES = new Set(['starting', 'needs-login', 'needs-approval', 'needs-funnel', 'ready', 'error', 'stopped', 'logged-out'])

/** The last JSON line afar-net printed, or undefined when it is not one of its states. */
export function parseNetStatus(stdout: string): NetStatus | undefined {
  const line = stdout.trim().split(/\r?\n/).at(-1)
  if (!line) return undefined
  try {
    const value = JSON.parse(line) as Record<string, unknown>
    if (typeof value.state !== 'string' || !STATES.has(value.state)) return undefined
    const text = (key: string) => (typeof value[key] === 'string' ? { [key]: value[key] as string } : {})
    return {
      state: value.state as NetStatus['state'],
      ...text('url'), ...text('text'), ...text('keyExpiry'), ...text('error'),
      ...(typeof value.running === 'boolean' && { running: value.running }),
    }
  } catch {
    return undefined
  }
}

/**
 * A page Afar may show the person: Tailscale's own https pages only, spelled
 * as the URL parser spells them (a Link with any other spelling is refused).
 */
export function tailscalePage(url: string | undefined): string | undefined {
  if (!url) return undefined
  try {
    const page = new URL(url)
    return page.protocol === 'https:' && /^(?:login\.)?tailscale\.com$/.test(page.hostname) && !page.username ? page.href : undefined
  } catch {
    return undefined
  }
}

/** The relay's public address from a ready state: an https *.ts.net origin, nothing else. */
export function publicBase(status: NetStatus | undefined): string | undefined {
  if (status?.state !== 'ready' || !status.url) return undefined
  try {
    const url = new URL(status.url)
    return url.protocol === 'https:' && /\.ts\.net$/.test(url.hostname) && url.pathname === '/' && !url.search ? url.origin : undefined
  } catch {
    return undefined
  }
}

/** The line about the key's expiry for a ready node: nothing when it never expires or is months away. */
export function expiryLine(keyExpiry: string | undefined, now = Date.now()): string | undefined {
  const at = keyExpiry ? Date.parse(keyExpiry) : NaN
  if (Number.isNaN(at) || at - now > EXPIRY_WARN_MS) return undefined
  const day = new Date(at).toISOString().slice(0, 10)
  return `Tailscale asks this computer to sign in again on ${day}. To stop that, choose Disable key expiry for the "afar" machine at ${ADMIN_MACHINES}.`
}

/** Where a state stands on the built-in setup's checklist (steps.ts, BUILT_IN_STEPS), and what it waits on. */
export function netStage(status: NetStatus | undefined): { at: number; wait: 'yours' | 'network' } {
  switch (status?.state) {
    case 'needs-login':
    case 'needs-approval':
      return { at: 1, wait: 'yours' }
    case 'needs-funnel':
      return { at: 2, wait: 'yours' }
    default:
      return { at: 0, wait: 'network' }
  }
}

/** One line, and the page to open, for each state. */
export function netStep(status: NetStatus | undefined): NetStep {
  const page = tailscalePage(status?.url)
  switch (status?.state) {
    case 'needs-login':
      return { text: 'Sign in to Tailscale to publish your relay (a free account works). Afar goes on by itself after.', ...(page && { link: page, isSignIn: true }) }
    case 'needs-approval':
      return { text: 'Approve the "afar" machine in the Tailscale admin console (your tailnet asks for it). Afar goes on by itself after.', link: ADMIN_MACHINES }
    case 'needs-funnel':
      return { text: 'Turn on HTTPS and Funnel for your tailnet: one click on Tailscale\'s page, then Afar goes on by itself.' +
        (status.text ? ` Tailscale says: ${status.text.replace(/\s+/g, ' ')}` : ''), ...(page && { link: page }) }
    case 'ready':
      return { text: `Your relay is published at ${status.url}.` }
    case 'error':
      return { text: `Afar's built-in Tailscale node says: ${status.error ?? 'something went wrong'}. It keeps trying.` }
    default:
      return { text: "Starting Afar's built-in Tailscale node…" }
  }
}

/** Where an identity's node stands now (net-accounts.ts), from `afar-net status`; undefined when it could not be asked. */
export async function readNetStatus($: EngineInterface, plan: RelayPlan, name?: string): Promise<NetStatus | undefined> {
  try {
    const ran = await $.process.run([netBinary(plan), 'status', '--state', netState(plan, name)], { timeoutMs: 15_000 })
    return parseNetStatus(ran.stdout)
  } catch {
    return undefined
  }
}

export type NetDeps = {
  /** Shows a step in the pane, with its link drawn as a link and a QR code. */
  progress?: (text: string, link?: string) => void
  /** Marks the step under way on the pane's checklist (steps.ts). */
  stage?: Stage
  /** Puts a line in the transcript; a link in it can be clicked there too. */
  log?: (text: string) => void
  /** Aborts once the person left the setup (own-relay/first.ts): the wait ends, the node running on as after a timeout. */
  signal?: AbortSignal
  /** The Tailscale identity waited on (net-accounts.ts); the first when not given. */
  name?: string
}

export type Published = { base: string; keyLine?: string } | { text: string; isError: true }

/** What a setup the person left comes to: nothing more of it runs, and nothing it would have done is said. */
const LEFT: Published = { text: 'Nothing changed.', isError: true }

/**
 * The step a setup waits on now, for net_status and net_setup, with the wait
 * it belongs to; module state, so it starts over on a reload.
 */
let waits = 0
let waiting: { step: NetStep; wait: number } | undefined

export function currentNetStep(): NetStep | undefined {
  return waiting?.step
}

/** How many waits have started, so a caller can tell its own wait's steps from an earlier one's. */
export function netWaits(): number {
  return waits
}

/**
 * A wait on a step the person takes outside Afar's node (the Tailscale app,
 * Funnel's page): net_status and net_setup read its steps as the node's.
 */
export function startWait(): { show: (step: NetStep) => void; end: () => void } {
  const wait = ++waits
  return {
    show: step => { waiting = { step, wait } },
    end: () => { if (waiting?.wait === wait) waiting = undefined },
  }
}

/** The step of a wait that started after `wait`. */
export function netStepAfter(wait: number): NetStep | undefined {
  return waiting && waiting.wait > wait ? waiting.step : undefined
}

/**
 * Starts afar-net's service and waits until the relay has its public
 * address, showing each step that needs the person once, with its link.
 */
export async function publishWithNet($: EngineInterface, plan: RelayPlan, binary: string, deps: NetDeps,
  others: readonly string[] = []): Promise<Published> {
  if (deps.signal?.aborted) return LEFT
  if (await installNetService($, plan, binary, deps.name, others) !== 'started') {
    return { text: "Afar couldn't start its built-in Tailscale node on this computer, so the relay is not published yet.", isError: true }
  }
  return waitForNet($, plan, deps)
}

/** Reads the node every few seconds, counted in reads so a test's clock that never waits still ends. */
export async function waitForNet($: EngineInterface, plan: RelayPlan, deps: NetDeps, waitMs = NET_WAIT_MS): Promise<Published> {
  const wait = ++waits
  try {
    return await waitSteps($, plan, deps, waitMs, wait)
  } finally {
    if (waiting?.wait === wait) waiting = undefined
  }
}

async function waitSteps($: EngineInterface, plan: RelayPlan, deps: NetDeps, waitMs: number, wait: number): Promise<Published> {
  let shown = ''
  let heard = false
  for (let read = 0; read * POLL_MS < waitMs; read++) {
    if (deps.signal?.aborted) return LEFT
    const status = await readNetStatus($, plan, deps.name)
    const base = publicBase(status)
    const keyLine = expiryLine(status?.keyExpiry)
    if (base) return { base, ...(keyLine && { keyLine }) }
    heard ||= status?.running === true
    if (!heard && read * POLL_MS >= START_MS) {
      return { text: "Afar's built-in Tailscale node did not start on this computer. Choose this again; if it keeps failing, install the Tailscale app.", isError: true }
    }
    const step = netStep(status)
    waiting = { step, wait }
    const key = step.text + (step.link ?? '')
    if (key !== shown) {
      shown = key
      const { at, wait: on } = netStage(status)
      deps.stage?.(BUILT_IN_STEPS, at, on)
      deps.progress?.(step.text, step.link)
      if (step.link) deps.log?.(`${step.text}\n${step.link}`)
    }
    await $.clock.sleep(POLL_MS)
  }
  return { text: 'Tailscale was not signed in and turned on within 15 minutes, so Afar stopped waiting. The node keeps running: ' +
    'finish in the browser, then choose this again.', isError: true }
}
