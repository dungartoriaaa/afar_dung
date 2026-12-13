import type { EngineInterface } from 'claude-code'

import { relayBase } from '../bridge/http'
import { loadConfig } from '../config'
import type { Identity } from '../contracts/identity'
import { createIdentity } from '../identity/index'
import { askAnywhere } from '../mirror/asks'
import type { PushDevice } from '../push/subscriptions'
import type { FlowDeps, Said } from './flow'
import { findTailscale, run } from './here'
import { HERE_KEY, parkRoomHere, RETIRE_KEY } from './home'
import { MOVE_WAIT_DAYS, phonePlaces, placePhones } from './move'
import { ADMIN_MACHINES, readNetStatus } from './net'
import { identityNames } from './net-accounts'
import { FIRST_IDENTITY, netBinary, netState, removeNetService } from './net-service'
import { relayBinary, relayPlan, removeRelayService, type RelayPlan } from './service'
import { afarLines } from '../log-lines'

// Turning off the relay on this computer (docs/no-server.md, "Turning it
// off"): what starts it and afar-net at login goes, both stop, only Afar's own
// Funnel mapping is taken down, and afar-net signs out of Tailscale only when
// the person says so. Never while the phones use it. Once they moved away, it
// stays on until each has read the move from it (MOVE_WAIT_DAYS at most), then
// turns off by itself (retireHere). Its folder, with the rooms, stays.

type Kept = { base?: unknown; port?: unknown }
/** The phones told to move away from the relay here, and when. */
type Retire = { since: number; phones: string[] }
type Ask = (question: string, options: string[]) => Promise<string>

const DAY_MS = 86_400_000
/** How often a session, or the background host, looks whether a relay waiting to turn off can. */
const RETIRE_CHECK_MS = 15 * 60_000
/** How many times afar-net's logout is tried, a second apart, while the stopped node exits. */
const SIGN_OUT_TRIES = 10
/** What `tailscale funnel --bg <port>` set, taken down: port 443's root, nothing else of Serve or Funnel. */
const FUNNEL_OFF = ['funnel', '--https=443', 'off']

export const OFF_TEXT = 'The relay on this computer is off: nothing starts it at login, and Tailscale Funnel no longer publishes it.'
export const LATER_TEXT = `The relay on this computer stays on until each phone has switched, ${MOVE_WAIT_DAYS} days at most, ` +
  'then turns off by itself. /afar relay off turns it off now.'
export const IN_USE = 'Your phones use the relay on this computer. Move them first, with /afar relay reset (back to the shared ' +
  'relay) or /afar relay; it then turns off by itself once each phone has switched.'
export const NOT_SET_UP = 'The relay on this computer is not set up, so there is nothing to turn off.'
const STILL_RUNS = "Afar couldn't stop the relay on this computer, so it may still run. Type /afar relay off to try again."
const STILL_SIGNED_IN = "Afar's built-in Tailscale node is stopped but still signed in to Tailscale, with its keys on this computer. " +
  'To sign it out: /afar relay off.'
export const SIGN_OUT_QUESTION = "Also sign Afar's built-in Tailscale node out of Tailscale and remove its keys from this computer? " +
  'Setting it up again then takes a new sign-in.'
export const KEEP_SIGNED_IN = 'Keep it signed in'
export const SIGN_OUT = 'Sign it out'

async function kept($: EngineInterface): Promise<Kept | undefined> {
  return await $.store.get(HERE_KEY).catch(() => undefined) as Kept | undefined
}

/** Whether the phones use the relay here now. */
export async function hereInUse($: EngineInterface): Promise<boolean> {
  const [here, config] = await Promise.all([kept($), loadConfig($)])
  return typeof here?.base === 'string' && relayBase(here.base) === relayBase(config.relayUrl)
}

/** The relay's folder as this computer has it, for removing what it set up; nothing is copied or started. */
async function planHere($: EngineInterface): Promise<RelayPlan | undefined> {
  return relayPlan($, '', (await loadConfig($)).appOrigin)
}

/**
 * Whether Tailscale's Serve config (`tailscale serve status --json`) sends
 * https port 443's root to the relay's loopback port: the mapping
 * `tailscale funnel --bg <port>` made for Afar, and no one else's.
 */
export function publishesRelay(json: string, port: number): boolean {
  try {
    const config = JSON.parse(json) as { Web?: Record<string, { Handlers?: Record<string, { Proxy?: unknown }> }> }
    const target = new RegExp(`^http://(?:127\\.0\\.0\\.1|localhost):${port}/?$`)
    return Object.entries(config.Web ?? {}).some(([where, web]) => where.endsWith(':443') &&
      typeof web.Handlers?.['/']?.Proxy === 'string' && target.test(web.Handlers['/'].Proxy))
  } catch {
    return false
  }
}

/** Afar's own Funnel mapping taken down through the Tailscale app, when it has one; what to tell the person, if anything. */
async function unpublish($: EngineInterface, port: number): Promise<string | undefined> {
  const found = await findTailscale($)
  if (!found) return undefined
  const command = ['tailscale', ...FUNNEL_OFF].join(' ')
  const status = await run($, [found.cli, 'serve', 'status', '--json'], 10_000)
  if (status?.exitCode !== 0) return `If Tailscale still publishes this computer's port 443 for Afar once it runs again: ${command}`
  if (!publishesRelay(status.stdout, port)) return undefined
  const off = await run($, [found.cli, ...FUNNEL_OFF], 20_000)
  return off?.exitCode === 0 ? undefined : `Tailscale still publishes the relay's address. To stop that: ${command}`
}

/** afar-net, then the relay it publishes, stopped and nothing left to start them; then Afar's Funnel mapping. */
async function stopAll($: EngineInterface, plan: RelayPlan, port: number): Promise<{ isStopped: boolean; note?: string }> {
  // Every Tailscale identity publishing it (net-accounts.ts), the first among them.
  const names = [FIRST_IDENTITY, ...(await identityNames($, plan).catch(() => [])).filter(name => name !== FIRST_IDENTITY)]
  const gone = await Promise.all(names.map(name => removeNetService($, plan, name)))
  const isNetGone = gone.every(Boolean)
  const isRelayGone = await removeRelayService($, plan)
  if (!isNetGone || !isRelayGone) return { isStopped: false }
  const note = await unpublish($, port)
  return { isStopped: true, ...(note && { note }) }
}

/** Whether afar-net still holds a Tailscale sign-in on this computer. */
async function isNetSignedIn($: EngineInterface, plan: RelayPlan): Promise<boolean> {
  if (!(await $.fs.exists(netBinary(plan)).catch(() => false))) return false
  const status = await readNetStatus($, plan)
  return status !== undefined && status.state !== 'logged-out'
}

/** The same, from the plan this computer has: what the tool's question offers. */
export async function netSignedInHere($: EngineInterface): Promise<boolean> {
  const plan = await planHere($)
  return plan !== undefined && await isNetSignedIn($, plan)
}

/**
 * Signs afar-net out after stopAll; what to say. It refuses while it still
 * runs, and a stopped service can take a moment to exit (launchctl bootout
 * returns first), so it is tried again for a few seconds.
 */
async function signOutNet($: EngineInterface, plan: RelayPlan): Promise<string> {
  for (let tries = 0; tries < SIGN_OUT_TRIES; tries++) {
    if (tries) await $.clock.sleep(1000)
    const out = await run($, [netBinary(plan), 'logout', '--state', netState(plan)], 60_000)
    if (out?.exitCode === 0) return "Afar's built-in Tailscale node is signed out; its keys are gone from this computer."
  }
  return `Signing Afar's built-in Tailscale node out did not finish. Remove the "afar" machine at ${ADMIN_MACHINES}.`
}

/**
 * The phones a turn-off still waits for: told to move, still paired, and still
 * routed here, since the hub reads this relay too until each is heard on its
 * new one (move.ts); one paired before routes were kept, until it pings.
 */
async function waitingFor($: EngineInterface, identity: Identity, retire: Retire | undefined): Promise<string[]> {
  if (!retire) return []
  const [devices, routes, here] = await Promise.all([identity.devices().catch(() => []) as Promise<PushDevice[]>,
    phonePlaces($).catch(() => ({} as Record<string, string>)), kept($)])
  const base = typeof here?.base === 'string' ? relayBase(here.base) : undefined
  const isHere = (d: PushDevice) => routes[d.deviceId] !== undefined ? routes[d.deviceId] === base : !((d.lastPing ?? 0) >= retire.since)
  return devices.filter(d => retire.phones.includes(d.deviceId) && isHere(d)).map(d => d.label.split(' · ')[0] ?? d.label)
}

/** Nothing answers at the relay here once it is off: phones still routed to it go to the relay in use, which the hub reads anyway. */
async function rerouteFrom($: EngineInterface, identity: Identity, here: Kept | undefined): Promise<void> {
  if (typeof here?.base !== 'string') return
  const [devices, routes, config] = await Promise.all([identity.devices().catch(() => []), phonePlaces($).catch(() => ({} as Record<string, string>)),
    loadConfig($)])
  const left = devices.filter(d => routes[d.deviceId] === relayBase(here.base as string)).map(d => d.deviceId)
  await placePhones($, left, relayBase(config.relayUrl)).catch(() => {})
}

async function isSetUp($: EngineInterface, plan: RelayPlan, here: Kept | undefined): Promise<boolean> {
  if (here) return true
  const [relay, net] = await Promise.all([$.fs.exists(relayBinary(plan)).catch(() => false), $.fs.exists(netBinary(plan)).catch(() => false)])
  return relay || net
}

/**
 * Turns the relay here off now; refused while the phones use it. afar-net
 * signs out when `signOut` says so, or, left out, when the person answers
 * `ask` so (the safe answer first).
 */
export async function turnOffHere($: EngineInterface, identity: Identity, choice: { signOut?: boolean; ask?: Ask } = {}): Promise<Said> {
  if (await hereInUse($)) return { text: IN_USE, isError: true }
  const [here, retire, plan] = await Promise.all([kept($), $.store.get(RETIRE_KEY).catch(() => undefined) as Promise<Retire | undefined>,
    planHere($)])
  if (!plan) return { text: "Afar couldn't find your home folder, so nothing changed.", isError: true }
  if (!(await isSetUp($, plan, here))) return { text: NOT_SET_UP }
  const waiting = await waitingFor($, identity, retire)
  const off = await stopAll($, plan, typeof here?.port === 'number' ? here.port : plan.port)
  if (!off.isStopped) return { text: STILL_RUNS, isError: true }
  await $.store.delete(HERE_KEY)
  await $.store.delete(RETIRE_KEY)
  await rerouteFrom($, identity, here)
  if (typeof here?.base === 'string') await parkRoomHere($, relayBase(here.base)).catch(() => {})
  const lines = [OFF_TEXT, off.note, waiting.length ? `Pair again with /afar: ${waiting.join(', ')}.` : undefined]
  if (await isNetSignedIn($, plan)) {
    const signOut = choice.signOut ?? (await choice.ask?.(SIGN_OUT_QUESTION, [KEEP_SIGNED_IN, SIGN_OUT]).catch(() => undefined) === SIGN_OUT)
    lines.push(signOut ? await signOutNet($, plan) : STILL_SIGNED_IN)
  }
  return { text: lines.filter(Boolean).join(' ') }
}

/**
 * `/afar relay off`, net_setup's off and the dashboard's, in the pane's relay
 * row (pane.ts, setUpRelay): the outcome goes in the transcript. Its question
 * goes where the setup asks, the Relay row or the dashboard page, else to
 * Claude Code's dialog.
 */
export async function relayOff($: EngineInterface, deps: FlowDeps, signOut?: boolean): Promise<Said> {
  deps.progress?.('Turning off the relay on this computer…')
  const said = await turnOffHere($, deps.identity, {
    ...(signOut !== undefined && { signOut }),
    // Signing out is the computer's call: the phones only show the question.
    ask: (question, options) => deps.ask ? deps.ask(question, options, 'show')
      : askAnywhere($, question, { options, header: 'Relay', phone: 'show' }),
  })
  deps.log(said.text)
  return said
}

/**
 * Turns the relay here off once every phone moved away from it has switched,
 * or MOVE_WAIT_DAYS after the move, signing nothing out; what it did, or
 * nothing while it waits. A relay in use again is kept.
 */
export async function retireHere($: EngineInterface, identity: Identity, now = Date.now()): Promise<Said | undefined> {
  const retire = await $.store.get(RETIRE_KEY).catch(() => undefined) as Retire | undefined
  if (!retire) return undefined
  if (await hereInUse($)) {
    await $.store.delete(RETIRE_KEY)
    return undefined
  }
  const waiting = await waitingFor($, identity, retire)
  if (waiting.length && now - retire.since < MOVE_WAIT_DAYS * DAY_MS) return undefined
  const off = await turnOffHere($, identity, { signOut: false })
  return off.isError ? undefined : off
}

/**
 * After a move away from `from` (flow.ts, useRelay): when that was the relay
 * here, it turns off now if no phone has to read the move from it, else once
 * each has. What to add to the move's line, or nothing for any other relay.
 */
export async function leftHere($: EngineInterface, identity: Identity, from: string, told: readonly { deviceId: string }[]): Promise<string | undefined> {
  const here = await kept($)
  if (typeof here?.base !== 'string' || relayBase(here.base) !== relayBase(from)) return undefined
  const retire: Retire = { since: Date.now(), phones: told.map(d => d.deviceId) }
  await $.store.set(RETIRE_KEY, retire)
  return (await retireHere($, identity))?.text ?? LATER_TEXT
}

let watching: { cancel(): void } | undefined

/** Looks now and every RETIRE_CHECK_MS whether a relay waiting to turn off can; what it did goes in the transcript. */
export function watchRetire($: EngineInterface): void {
  watching?.cancel()
  const check = () => void retireHere($, createIdentity($)).then(off => {
    if (!off) return
    afarLines.add(off.text)
    $.ui.log(off.text)
  }).catch(() => {})
  check()
  watching = $.clock.every(RETIRE_CHECK_MS, check)
}
