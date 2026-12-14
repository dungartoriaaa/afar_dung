import type { EngineInterface } from 'claude-code'
import { SEPARATE_PROFILE_TEXT, separateProfile } from '../accounts/roots'

import { NO_HELPER, obtainHelper } from '../browser/core-download'
import { namedHelper } from '../browser/folders'
import { httpRequest, type ComputerRoom } from '../bridge/http'
import { existingRoom } from '../bridge/room'
import { versionedStore } from '../compat/store'
import type { Os } from '../launch/login-item'
import type { PhoneMay } from '../mirror/asks'
import { b64urlEncode } from '../vendor/deps.js'
import { answers, APP_TRIES, FUNNEL_DOCS, LOOK_MS, lookTailscale, NET_TRIES, PUBLIC_GAP_MS, publishFunnel, run, type Here } from './here'
import { NET_WAIT_MS, publishWithNet, startWait, type NetDeps } from './net'
import { helperIsAvailable, namedNet, netIsAvailable, obtainNet } from './net-download'
import { installRelayService, osOf, relayCommand, relayPlan, removeRelayService, type RelayPlan } from './service'
import { APP_STEPS, BUILT_IN_STEPS } from './steps'

// The relay on this computer, with no server at all (docs/no-server.md):
// `afar-core relay serve` kept running here (service.ts), published at the
// computer's own https://<machine>.<tailnet>.ts.net by Tailscale Funnel, which
// needs Tailscale on this computer only, nothing on the phone. Without the
// Tailscale app, or when the person picks it, the Tailscale node built into
// Afar publishes it instead (net.ts, docs/no-server-embedded.md): one sign-in
// in the browser. Nothing is installed or started before the person says yes.

export const HERE_YES = 'Yes, set it up'
export const BUILT_IN = "Use Afar's built-in Tailscale instead"
/** Set once the relay here answers at its public address; what it is, for status and keep-off. */
export const HERE_KEY = 'relay.here'
/** Set while the relay here waits for the phones that moved away to read the move, before it turns off (off.ts). */
export const RETIRE_KEY = 'relay.here.retire'

/** The relay here is set up and answers: kept for status and turning it off, and a pending turn-off is dropped. */
async function keepHere($: EngineInterface, here: { base: string; port: number; builtIn?: true }): Promise<void> {
  await $.store.set(HERE_KEY, here)
  await $.store.delete(RETIRE_KEY)
}

/** The one command per OS that installs what Funnel needs, as Tailscale's docs give it. */
export const INSTALL: Record<Os, string> = {
  windows: 'winget install --id Tailscale.Tailscale -e',
  // Tailscale lists Funnel for the open-source tailscaled on macOS, not the App Store or standalone app.
  mac: 'brew install tailscale && sudo brew services start tailscale',
  // Saved, then run: the person can read Tailscale's script first, and nothing is piped into a shell.
  linux: 'curl -fsSL https://tailscale.com/install.sh -o tailscale-install.sh && sh tailscale-install.sh',
}

/** Then the sign-in, once; the operator lets this user publish a port without sudo. */
export const SIGN_IN: Record<Os, string> = {
  windows: 'open Tailscale from its taskbar icon or the Start menu, and sign in or connect',
  mac: 'run sudo tailscale up --operator=$USER and sign in in the browser it opens',
  linux: 'run sudo tailscale up --operator=$USER and sign in in the browser it opens',
}

export { FUNNEL_DOCS }

export type HereStep = { base: string } | { text: string; isError?: boolean }

/** Tailscale's own page for installing the app Funnel works with on each OS. */
export const INSTALL_PAGE: Record<Os, string> = {
  windows: 'https://tailscale.com/download/windows',
  mac: 'https://tailscale.com/kb/1065/macos-variants',
  linux: 'https://tailscale.com/download/linux',
}

/** What the person does where the Tailscale app is missing, or there but not connected: one step, then Afar goes on. */
export type AppStep = { text: string; link: string }

const GOES_ON = 'Afar goes on by itself once Tailscale is connected.'

export function installStep(os: Os): AppStep {
  return { text: `Install Tailscale (${INSTALL[os]}), then ${SIGN_IN[os]}. ${GOES_ON}`, link: INSTALL_PAGE[os] }
}

export function signInStep(os: Os): AppStep {
  const step = SIGN_IN[os]
  return { text: `${step.charAt(0).toUpperCase()}${step.slice(1)}. ${GOES_ON}`, link: FUNNEL_DOCS }
}

/**
 * Whether the relay on this computer can work here, for the pane to
 * recommend it: afar-core to run it, and Afar's own Tailscale node or the
 * Tailscale app (`tailscale`, looked at already) to publish it. Changes nothing.
 */
export async function homeIsReady($: EngineInterface, tailscale: Omit<Here, 'docker'>): Promise<boolean> {
  if (!(await helperIsAvailable($))) return false
  return Boolean(tailscale.tailnet || tailscale.signedOut) || await netIsAvailable($)
}

function helperProblem(problem: string): string {
  if (problem === NO_HELPER) {
    return "The relay runs in Afar's helper, afar-core, which is not on this computer yet. Set AFAR_CORE_BIN to its full path, or update Afar, then choose this again."
  }
  return problem.replace(/Chrome helper/g, 'helper').replace('/afar chrome connect', '/afar relay')
}

function installProblem(plan: RelayPlan, installed: string): string {
  if (installed === 'no-service-manager') {
    return 'This Linux has no systemd user session, so Afar cannot keep the relay running by itself. Start this at each boot, ' +
      `then choose this again: ${relayCommand(plan).join(' ')}`
  }
  if (installed === 'no-folder') return `Afar couldn't make a private folder at ${plan.folder}, so nothing was changed.`
  return "Afar couldn't set the relay up to run on this computer, so nothing was changed."
}

/**
 * The secret the relay here wrote in its data folder at its first start; it
 * makes rooms only for a program that sends it, so only for one on this computer.
 */
async function relaySecret($: EngineInterface, plan: RelayPlan): Promise<string> {
  try {
    return (await $.fs.read([plan.folder, 'data', 'local-secret'].join(plan.separator))).trim()
  } catch {
    return ''
  }
}

/**
 * A relay here turned off for good keeps its rooms in its folder, but this
 * computer's room there is set aside: no write, read or revoke goes to a relay
 * that no longer answers (devices/revoke.ts). Setting the relay up again takes
 * it back, since the relay refuses to make a room it already holds.
 */
const PARKED = 'relay.roomOff.'

export async function parkRoomHere($: EngineInterface, base: string): Promise<void> {
  const room = await versionedStore($).get('relay.room.' + base)
  if (room === undefined) return
  await versionedStore($).set(PARKED + base, room)
  await versionedStore($).delete('relay.room.' + base)
}

/**
 * The room this computer keeps on the relay here, made through the loopback
 * port with the relay's secret (the relay refuses to make rooms through
 * Funnel), under the id its phones already know when it has one, so moving
 * them needs no new scan.
 */
async function roomHere($: EngineInterface, local: string, secret: string, base: string, from: string): Promise<ComputerRoom | { problem: string }> {
  const key = 'relay.room.' + base
  const parked = await versionedStore($).get(PARKED + base) as ComputerRoom | undefined
  const held = (await versionedStore($).get(key) as ComputerRoom | undefined) ?? parked
  const wanted = (await existingRoom($, from).catch(() => undefined))?.room
  if (held?.room && held.token && (!wanted || held.room === wanted)) {
    if (held === parked) {
      await versionedStore($).set(key, held)
      await versionedStore($).delete(PARKED + base)
    }
    return held
  }
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  const refused = { problem: "The relay on this computer did not take this computer's room. Nothing changed." }
  try {
    const created = await httpRequest($, local)('/v1/rooms', {
      method: 'POST', headers: secret ? { 'X-Afar-Local-Secret': secret } : {},
      body: JSON.stringify({ computerTokenHash: b64urlEncode(hash), ...(wanted && { room: wanted }) }),
    })
    if (typeof created.room !== 'string' || (wanted && created.room !== wanted)) return refused
    const credentials = { room: created.room, token: b64urlEncode(bytes) }
    await versionedStore($).set(key, credentials)
    return credentials
  } catch {
    return refused
  }
}

/**
 * The Tailscale app's one missing step (install it, or sign in or connect),
 * shown with its page, then the app looked at every few seconds until it is
 * connected: the person never has to pick this again.
 */
async function waitForApp($: EngineInterface, os: Os, here: Here, deps: HereDeps): Promise<{ cli: string; address: string } | HereStep> {
  let step = here.signedOut ? signInStep(os) : installStep(os)
  const wait = startWait()
  const show = () => {
    wait.show(step)
    deps.progress(step.text, step.link)
    deps.log?.(`${step.text}\n${step.link}`)
  }
  try {
    show()
    for (let read = 0; read * LOOK_MS < NET_WAIT_MS; read++) {
      await $.clock.sleep(LOOK_MS)
      if (deps.signal?.aborted) return { text: 'Nothing changed.' }
      const now = await lookTailscale($)
      if (now.tailnet) return now.tailnet
      // Installed meanwhile: what is left is the sign-in.
      if (now.signedOut && step.link === INSTALL_PAGE[os]) {
        step = signInStep(os)
        show()
      }
    }
  } finally {
    wait.end()
  }
  return { text: `Tailscale was not connected within 15 minutes, so Afar stopped waiting. ${step.text.replace(' ' + GOES_ON, '')} ` +
    `Then pick this again. ${FUNNEL_DOCS}`, isError: true }
}

export type HereDeps = Pick<NetDeps, 'log' | 'signal' | 'stage'> & {
  /** `show` keeps the question's answer to the computer: the phones see it, and none of theirs counts. */
  ask: (question: string, options: string[], phone?: PhoneMay) => Promise<string>
  /** The relay this computer uses now, whose room id the phones know. */
  from: string
  appOrigin: string
  /** The step under way, for the pane, with the page the person opens for it when there is one. */
  progress: (text: string, link?: string) => void
  /** Publish with the built-in Tailscale node even when the Tailscale app runs here. */
  builtIn?: boolean
  /** The person pressed this way in the pane on this computer, where its line says what it does: that press is the yes. */
  isPressed?: boolean
  /**
   * The pane showed the programs AFAR_CORE_BIN and AFAR_NET_BIN name, by path,
   * and the person pressed Go ahead there (own-relay/first.ts): that is the
   * yes for them too, and no dialog opens.
   */
  isConfirmed?: boolean
}

type Problem = { text: string; isError: true }

/** The relay's service installed and started here, not yet answering; nothing is installed once `signal` aborted. */
async function installRelayHere($: EngineInterface, appOrigin: string, signal?: AbortSignal): Promise<RelayPlan | Problem> {
  // One relay service and port per user: a separate profile's would take the default's (docs/environments.md).
  if (await separateProfile($).catch(() => undefined)) return { text: SEPARATE_PROFILE_TEXT, isError: true }
  const helper = await obtainHelper($)
  if ('problem' in helper) return { text: helperProblem(helper.problem), isError: true }
  if (signal?.aborted) return { text: 'Nothing changed.', isError: true }
  const plan = await relayPlan($, helper.binary, appOrigin)
  if (!plan) return { text: "Afar couldn't find your home folder, so nothing was changed.", isError: true }
  const installed = await installRelayService($, plan)
  if (installed !== 'started' && installed !== 'at-boot') {
    if (installed !== 'no-service-manager') await removeRelayService($, plan).catch(() => false)
    return { text: installProblem(plan, installed), isError: true }
  }
  return plan
}

/** How often the relay just started is tried on its loopback port: it answers within a second or two. */
const LOCAL_GAP_MS = 250
const LOCAL_TRIES = 60

/** The relay's loopback address once it answers there, or why not. */
async function relayAnswersHere($: EngineInterface, plan: RelayPlan): Promise<string | Problem> {
  const local = `http://127.0.0.1:${plan.port}`
  if (await answers($, local, plan.origin, LOCAL_TRIES, LOCAL_GAP_MS)) return local
  return { text: `The relay did not start answering on this computer at ${local}. Is another program using port ${plan.port}?`, isError: true }
}

/** The relay kept running here and answering on its loopback port, or why not; nothing is installed once `signal` aborted. */
async function startRelayHere($: EngineInterface, appOrigin: string, signal?: AbortSignal): Promise<{ plan: RelayPlan; local: string } | Problem> {
  const plan = await installRelayHere($, appOrigin, signal)
  if ('text' in plan) return plan
  const local = await relayAnswersHere($, plan)
  return typeof local === 'string' ? { plan, local } : local
}

/**
 * How each question about the relay here begins. The relay runs in afar-core:
 * one AFAR_CORE_BIN names is a program no pin checks, so its path is said.
 */
function runsRelay(core: string | undefined): string {
  return 'Afar will run its relay on this computer' + (core ? ` with the program at ${core}, which AFAR_CORE_BIN names and Afar does not check` : '')
}

/** The question for the Tailscale node built into Afar, with AFAR_CORE_BIN's program when it names one. */
export function builtInQuestion(core?: string): string {
  return `${runsRelay(core)}, start it again at each login, and publish it on the internet with a Tailscale node built into ` +
    'Afar, no Tailscale app needed: you sign in to Tailscale once in your browser (a free account works), then Afar moves your ' +
    'phones there. Go ahead?'
}

/** The question when AFAR_NET_BIN names the node: a program no pin checks, so its path is said. */
export function namedNetQuestion(path: string, core?: string): string {
  return `${runsRelay(core)}, start it again at each login, and publish it on the internet with the ` +
    `Tailscale node at ${path}, which AFAR_NET_BIN names and Afar does not check: you sign in to Tailscale once in your browser, ` +
    'then Afar moves your phones there. Go ahead?'
}

/**
 * What the pane says before the relay here runs a program an environment
 * variable names, which no pin checks, as the question would (own-relay/first.ts):
 * a press of Go ahead under it is the yes. Undefined when every program is pinned.
 */
export async function namedProgramsText($: EngineInterface): Promise<string | undefined> {
  const [core, net] = await Promise.all([namedHelper($), namedNet($)])
  const named = [...(core ? [`${core} (AFAR_CORE_BIN)`] : []), ...(net ? [`${net} (AFAR_NET_BIN)`] : [])]
  if (!named.length) return undefined
  return `Afar will run its relay on this computer with ${named.length === 1 ? 'the program' : 'the programs'} at ${named.join(' and ')}, ` +
    'which Afar does not check, start it again at each login, and publish it on the internet with Tailscale Funnel. Go ahead?'
}

/**
 * Who may answer a question about the relay here: the phones too while every
 * program it runs is pinned; only the computer when AFAR_CORE_BIN or
 * AFAR_NET_BIN names one, as either can come from a project's settings, as
 * AFAR_RELAY_URL can (follow.ts), and a yes runs it as a login service.
 */
const phoneFor = (...named: (string | undefined)[]): PhoneMay => (named.some(Boolean) ? 'show' : 'answer')

/**
 * The node started and waited on while the relay answers on its loopback
 * port, side by side; a relay that never answers ends the node's wait at once.
 */
async function publishBeside($: EngineInterface, plan: RelayPlan, binary: string, deps: HereDeps) {
  const stop = new AbortController()
  const leave = () => stop.abort()
  if (deps.signal?.aborted) stop.abort()
  deps.signal?.addEventListener('abort', leave, { once: true })
  try {
    const [published, local] = await Promise.all([
      publishWithNet($, plan, binary, { ...deps, signal: stop.signal }),
      relayAnswersHere($, plan).then(local => {
        if (typeof local !== 'string') stop.abort()
        return local
      }),
    ])
    return { published, local }
  } finally {
    deps.signal?.removeEventListener('abort', leave)
  }
}

/**
 * The relay here published by the built-in node: after the yes, afar-net is
 * fetched and started beside the relay, the person signs in (and turns Funnel
 * on once) at the links it shows, and the room is made once the public
 * address is known. Asked first unless the person already chose it; a node
 * AFAR_NET_BIN names is always named by its path first, in the pane or in a
 * question. The relay comes up while the node signs in, and each step goes
 * on the pane's checklist (steps.ts, BUILT_IN_STEPS).
 */
async function setUpBuiltIn($: EngineInterface, deps: HereDeps, how: { isAnswered?: boolean; isSignedOut?: boolean } = {}): Promise<HereStep> {
  const [named, core] = await Promise.all([namedNet($), namedHelper($)])
  const question = (how.isSignedOut ? 'The Tailscale app here is not signed in, so Afar can use its own. ' : '') +
    (named ? namedNetQuestion(named, core) : builtInQuestion(core))
  // A yes given already: the app's question, which named AFAR_CORE_BIN's program, the pane's Go ahead under
  // the programs it named, or the pane's press while no program is named.
  const isAnswered = deps.isConfirmed === true || (!named && (how.isAnswered || (deps.isPressed === true && !core)))
  if (!isAnswered && await deps.ask(question, ['No', HERE_YES], phoneFor(named, core)).catch(() => 'No') !== HERE_YES) {
    return { text: 'Nothing changed.' }
  }
  deps.stage?.(BUILT_IN_STEPS, 0, 'network')
  deps.progress("Starting Afar's built-in Tailscale node…")
  // A node that cannot be had changes nothing: it is had before the relay is installed.
  const net = await obtainNet($)
  if ('problem' in net) return { text: net.problem, isError: true }
  const plan = await installRelayHere($, deps.appOrigin, deps.signal)
  if ('text' in plan) return plan
  // The node signs in and publishes while the relay comes up: the person's steps overlap Afar's.
  const { published, local } = await publishBeside($, plan, net.binary, deps)
  if (typeof local !== 'string') return local
  if ('text' in published) return published
  deps.stage?.(BUILT_IN_STEPS, 3, 'network')
  const room = await roomHere($, local, await relaySecret($, plan), published.base, deps.from)
  if ('problem' in room) return { text: room.problem, isError: true }
  deps.stage?.(BUILT_IN_STEPS, 4, 'network')
  deps.progress(`Waiting for ${published.base} to answer from the internet…`)
  // A new public name can take a few minutes to reach every DNS resolver.
  if (!(await answers($, published.base, deps.appOrigin, NET_TRIES, PUBLIC_GAP_MS, deps.signal))) {
    return { text: `The relay is published at ${published.base}, but it does not answer from the internet yet. Choose this again in a few minutes.`, isError: true }
  }
  await keepHere($, { base: published.base, port: plan.port, builtIn: true })
  if (published.keyLine) deps.log?.(published.keyLine)
  return { base: published.base }
}

/**
 * The relay here running and answering on its loopback port, for another
 * Tailscale identity to publish (net-accounts.ts): left running when it
 * answers already, else set up as the built-in setup does. Nothing moves.
 */
export async function relayRunsHere($: EngineInterface, appOrigin: string): Promise<{ plan: RelayPlan; local: string } | Problem> {
  const kept = await $.store.get(HERE_KEY).catch(() => undefined) as { port?: number } | undefined
  const port = Number.isSafeInteger(kept?.port) ? kept!.port! : undefined
  const plan = await relayPlan($, '', appOrigin, port)
  if (!plan) return { text: "Afar couldn't find your home folder, so nothing was changed.", isError: true }
  const local = `http://127.0.0.1:${plan.port}`
  if (await answers($, local, plan.origin, 1, 0)) return { plan, local }
  return startRelayHere($, appOrigin)
}

/**
 * Makes `base`, one identity's public address of the relay here, reach this
 * computer's room there: the room made through the loopback port (or the one
 * made before, under the id the phones know), kept under `base` too, so a
 * pairing link on `base` and the hub's reads find it. The first address
 * published becomes the relay here (HERE_KEY), as the built-in setup keeps it.
 */
export async function roomForIdentity($: EngineInterface, plan: RelayPlan, local: string, base: string, from: string): Promise<true | Problem> {
  const here = await $.store.get(HERE_KEY).catch(() => undefined) as { base?: string } | undefined
  const room = await roomHere($, local, await relaySecret($, plan), here?.base ?? base, from)
  if ('problem' in room) return { text: room.problem, isError: true }
  if (here?.base && here.base !== base) await versionedStore($).set('relay.room.' + base, room)
  if (!here?.base) await keepHere($, { base, port: plan.port, builtIn: true })
  return true
}

/**
 * Sets the relay up on this computer and returns its public base, ready for
 * the phones to move to (flow.ts, `relayHere`); or the one thing to do first.
 */
export async function setUpHere($: EngineInterface, here: Here, deps: HereDeps): Promise<HereStep> {
  const os = await osOf($)
  const hasBuiltIn = await netIsAvailable($)
  // The built-in node never touches the system's Tailscale, so it goes first wherever the app is not connected.
  if (hasBuiltIn && (deps.builtIn || !here.tailnet)) return setUpBuiltIn($, deps, { isSignedOut: Boolean(here.signedOut) })
  const tailnet = here.tailnet ?? await waitForApp($, os, here, deps)
  if (!('address' in tailnet)) return tailnet
  const { cli, address } = tailnet
  const core = await namedHelper($)
  // Pressed in the pane, the press is the yes; a program no pin checks is named first, in the pane or a question.
  if (!deps.isConfirmed && (!deps.isPressed || core)) {
    const question = `${runsRelay(core)}, start it again at each login, publish it at ${address} with ` +
      'Tailscale Funnel, and move your phones there. Go ahead?'
    const yes = await deps.ask(question, hasBuiltIn ? ['No', HERE_YES, BUILT_IN] : ['No', HERE_YES], phoneFor(core)).catch(() => 'No')
    if (yes === BUILT_IN) return setUpBuiltIn($, deps, { isAnswered: true })
    if (yes !== HERE_YES) return { text: 'Nothing changed.' }
  }
  const { progress } = deps
  deps.stage?.(APP_STEPS, 0, 'network')
  progress('Starting the relay on this computer…')
  const started = await startRelayHere($, deps.appOrigin, deps.signal)
  if ('text' in started) return started
  const { plan, local } = started
  const room = await roomHere($, local, await relaySecret($, plan), address, deps.from)
  if ('problem' in room) return { text: room.problem, isError: true }
  if (deps.signal?.aborted) return { text: 'Nothing changed.' }
  deps.stage?.(APP_STEPS, 1)
  progress('Publishing it with Tailscale Funnel…')
  const funnel = await publishFunnel($, cli, plan.port, os, deps, { names: APP_STEPS, at: 1 })
  if (funnel) return funnel
  // A new certificate can take a minute or two.
  deps.stage?.(APP_STEPS, 2, 'network')
  progress(`Waiting for ${address} to answer…`)
  if (!(await answers($, address, deps.appOrigin, APP_TRIES, PUBLIC_GAP_MS, deps.signal))) {
    return { text: `The relay runs here, but ${address} does not answer yet. Pick this again in a few minutes.`, isError: true }
  }
  await keepHere($, { base: address, port: plan.port })
  return { base: address }
}
