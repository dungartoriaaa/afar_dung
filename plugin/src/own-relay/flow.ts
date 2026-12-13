import type { EngineInterface } from 'claude-code'

import { isPrivateHttpRelay, relayBase } from '../bridge/http'
import { keyAgainText, relayKey, saveRelayKey } from '../bridge/relay-key'
import { loadConfig, PUBLIC, relayWasChosen, saveRelay } from '../config'
import type { Identity } from '../contracts/identity'
import { askAnywhere, type PhoneMay } from '../mirror/asks'
import { ADDRESS_PROBLEM, checkRelay } from './check'
import { deployCloudflare, WRANGLER_SIGN_OUT } from './cloudflare'
import { dockerRun, funnelArgs, lookHere, lookTailscale, RELAY_PORT, runHere, type Here } from './here'
import { setUpHere } from './home'
import { MOVE_WAIT_DAYS, movePhones } from './move'
import { addedText, addPath, removePath } from './paths'
import { leftHere } from './off'
import { osOf } from './service'
import { finalStep, type Stage } from './steps'

// `/afar relay`: one question, then exactly one next step for each answer
// (docs/deploy.md, "Your own relay"). The shared relay stays an experimental quick try.

const REPO = 'nk-batman21/afar'
export const DEPLOY_LINK = `https://deploy.workers.cloudflare.com/?url=https://github.com/${REPO}/tree/main/relay`

export const CHOICES = {
  home: 'On this computer, no server (Tailscale Funnel)',
  hereTailnet: 'Run my own relay here, reachable through my Tailscale',
  here: 'Run my own relay here',
  cloudflare: 'My own Cloudflare relay (free, about 2 minutes)',
  server: 'My own server or always-on computer',
  address: 'I already have a relay address',
  keep: 'Keep the shared relay',
  back: 'Go back to the shared relay',
} as const

/** `$.ui.ask` takes two to four options; the last is always keeping or going back. */
const MOST_CHOICES = 4
export const WHERE_QUESTION = 'Where should your relay run? Already have one? Type its https address under Other.'
const LATER = 'Not now'
const AGAIN = 'Show the steps again'
const SET_UP = 'Yes, set it up'
const BY_HAND = 'Show the steps instead'

/** The Docker line and its https step, split by where each runs: the server, then this computer. */
export function serverSteps(appOrigin: string): string {
  return [
    'On the server (any always-on machine with Docker):',
    '  1. In a directory you control, make the key file once and keep it for updates:',
    `     (umask 077; set -C; key=$(openssl rand -base64 32) && printf 'RELAY_ACCESS_KEY=%s\\n' "$key" > relay.env)`,
    `  2. ${dockerRun(appOrigin, 'relay.env').join(' ')}`,
    ...httpsSteps('  3. '),
    '  4. Check that /v1/info at the https address says "keyRequired": true. Copy that address.',
    'On each computer: enter the address and, when Afar asks, type the key after RELAY_ACCESS_KEY= from relay.env once. Your phones move by themselves.',
  ].join('\n')
}

/** The one step that gives a relay on port RELAY_PORT an https address that stays. */
function httpsSteps(lead = ''): string[] {
  return [
    `${lead}Give it an https address that never changes, one of:`,
    `     Caddy, with a domain pointed at the server: caddy reverse-proxy --from relay.example.com --to localhost:${RELAY_PORT}`,
    `     A named Cloudflare Tunnel to http://localhost:${RELAY_PORT}: cloudflared tunnel run --token <token>`,
    `     Tailscale Funnel, a fixed *.ts.net name and no domain: ${funnelArgs('tailscale').join(' ')}`,
    '     Not a quick trycloudflare.com tunnel: its address changes on every restart and phones lose the relay.',
  ]
}

/** The Cloudflare relay by hand: the Deploy button, or the Docker path. */
export function manualSteps(appOrigin: string): string {
  return [
    `Deploy it from your browser: ${DEPLOY_LINK}`,
    'Or run it on a server with Docker:',
    serverSteps(appOrigin),
  ].join('\n')
}

/**
 * The ways to a relay of one's own, best first for this computer: the relay
 * on this computer with no server, the most durable and free, whether or not
 * Tailscale is here yet (picking it says how to get it); then Docker here,
 * Cloudflare, a server, an address. The question shows as many as fit; an
 * address can always be typed under Other.
 */
export function waysFor(here: Here): string[] {
  return [
    CHOICES.home,
    ...(here.docker ? [here.tailnet ? CHOICES.hereTailnet : CHOICES.here] : []),
    CHOICES.cloudflare, CHOICES.server, CHOICES.address,
  ]
}

/** The question's options: the first ways that fit, then keeping or going back to the shared relay. */
export function choicesFor(here: Here, isShared: boolean): string[] {
  return [...waysFor(here).slice(0, MOST_CHOICES - 1), isShared ? CHOICES.keep : CHOICES.back]
}

/**
 * Whether the relay on this computer can work here, for the first question:
 * `ready`; `needs-app`, it waits on the Tailscale app; `no-helper`, no
 * afar-core can be had for this computer, so nothing the person does here
 * makes it work.
 */
export type HomeState = 'ready' | 'needs-app' | 'no-helper'

/**
 * The ways the pane offers before the first QR (own-relay/first.ts), best
 * first, the first one recommended, all of them the person's own relays but
 * the last: the relay on this computer when it can work here (home.ts); where
 * it waits on the Tailscale app, their own Cloudflare relay first and it
 * second, saying what it needs; where no afar-core can be had, left out,
 * never a dead end. Afar's shared relay comes last, an experimental quick
 * try. A server is given by its address there; its steps stay with `/afar relay`.
 */
export function firstWays(here: Here, home: HomeState = 'needs-app'): string[] {
  const ways = waysFor(here).filter(way => way !== CHOICES.server && way !== CHOICES.home)
  const own = home === 'ready' ? [CHOICES.home, ...ways]
    : home === 'needs-app' ? [CHOICES.cloudflare, CHOICES.home, ...ways.filter(way => way !== CHOICES.cloudflare)]
    : ways
  return [...own, CHOICES.keep]
}

/** What one move said, for the transcript and the pane. */
export type Said = { text: string; isError?: boolean; isMoved?: boolean }

/**
 * Whether a pairing on screen must start again after `said`: its ticket was
 * made on the relay this computer just left, so the phone would pair there.
 */
export function pairingIsStale(step: string, said: Said): boolean {
  return said.isMoved === true && (step === 'starting' || step === 'scan' || step === 'code')
}

const names = (list: { label: string }[]) => list.map(d => d.label.split(' · ')[0]).join(', ')

/** What a move to `base` did, in one line or two. */
export function movedText(where: string, moved: { label: string }[], left: { label: string }[]): string {
  const lines = [`Afar now uses ${where}.`]
  if (!moved.length && !left.length) lines.push('Scan the QR code in the Afar pane to pair your phone (/afar opens it).')
  if (moved.length) {
    lines.push(`${names(moved)} ${moved.length === 1 ? 'switches' : 'switch'} by ${moved.length === 1 ? 'itself' : 'themselves'} ` +
      `the next time Afar opens there, within ${MOVE_WAIT_DAYS} days. No new scan.`)
  }
  if (left.length) lines.push(`Pair again with /afar: ${names(left)}.`)
  return lines.join(' ')
}

/**
 * Said after a move to a relay on plain http: a phone follows only when its
 * app is the one that relay serves (web/src/remote/relay-move.ts); one opened
 * from another address keeps the relay it has and needs a new scan.
 */
export function privateMoveNote(base: string): string {
  return `It is plain http on a private network: a phone that opened Afar from another address cannot reach it, ` +
    `stays on the relay it has, and pairs again with /afar to use the app at ${new URL(base).origin}.`
}

/**
 * `AFAR_RELAY_URL` wins over anything saved while this computer uses it:
 * nothing here changes the relay then. One the phones were not moved to
 * (own-relay/follow.ts) is not in use, and the relay can be chosen as ever.
 */
async function setByEnv($: EngineInterface): Promise<Said | undefined> {
  const named = await $.env.get('AFAR_RELAY_URL').catch(() => undefined)
  if (!named || relayBase((await loadConfig($)).relayUrl) !== relayBase(named)) return undefined
  return { text: 'AFAR_RELAY_URL is set, so this computer keeps using that relay. Remove it to choose here.', isError: true }
}

/**
 * The access key of a relay that asks for one, asked on this computer only (a
 * phone just shows the question) and kept for that relay alone
 * (bridge/relay-key.ts). One kept before, or AFAR_RELAY_KEY's, is not asked
 * again; undefined when the person gave none.
 */
async function giveKey($: EngineInterface, base: string, ask: Ask): Promise<'kept' | 'given' | undefined> {
  if (await relayKey($, base)) return 'kept'
  // Typed on this computer only: the pane's Relay row gives a field for it, as for an address.
  const answer = await ask(`The relay at ${base} needs its access key. Afar keeps it on this computer and sends it to that ` +
    'relay only, when it makes a room there. Type it under Other.', [LATER, 'Cancel'], 'show').catch(() => undefined)
  const key = answer === undefined || answer === LATER || answer === 'Cancel' ? '' : answer.trim()
  if (!key) return undefined
  await saveRelayKey($, base, key)
  return 'given'
}

/** Claude Code's dialog, for a move started with no setup around it (`/afar relay use`). */
function dialogAsk($: EngineInterface): Ask {
  return (question, options, phone = 'answer') => askAnywhere($, question, { options, header: 'Relay', phone })
}

/**
 * Checks `address` and moves this computer and its phones there
 * (own-relay/move.ts); nothing moves once `signal` aborted, the person having
 * left the setup that asked for it (own-relay/first.ts). A relay that asks
 * for its access key gets it asked first, with `ask`.
 */
export async function useRelay($: EngineInterface, identity: Identity, address: string, signal?: AbortSignal,
  isChecked = false, ask?: Ask): Promise<Said> {
  const byEnv = await setByEnv($)
  if (byEnv) return byEnv
  const config = await loadConfig($)
  // A setup that just saw the relay answer from the internet does not ask it again.
  const checked = isChecked && relayBase(address) ? { base: relayBase(address) } : await checkRelay($, address, config.appOrigin)
  if ('problem' in checked) return { text: checked.problem, isError: true }
  const keyed = 'isKeyNeeded' in checked && checked.isKeyNeeded ? await giveKey($, checked.base, ask ?? dialogAsk($)) : 'kept'
  if (!keyed) return { text: 'Nothing changed. ' + keyAgainText(checked.base, false), isError: true }
  const from = relayBase(config.relayUrl)
  if (checked.base === from) {
    return { text: keyed === 'given' ? `Afar keeps using ${checked.base}, now with its access key.` : `Afar already uses ${checked.base}.` }
  }
  if (signal?.aborted) return { text: 'Nothing changed.' }
  const moved = await movePhones($, identity, from, checked.base)
  if ('problem' in moved) return { text: moved.problem, isError: true }
  await saveRelay($, checked.base)
  const where = checked.base === PUBLIC.relayUrl ? "Afar's shared relay" : checked.base
  // Leaving the relay on this computer turns it off, once no phone still has to read the move there (off.ts).
  const off = await leftHere($, identity, from, moved.moved).catch(() => undefined)
  const plain = isPrivateHttpRelay(checked.base) && moved.moved.length ? ' ' + privateMoveNote(checked.base) : ''
  return { text: movedText(where, moved.moved, moved.left) + plain + (off ? ' ' + off : ''), isMoved: true }
}

/**
 * `/afar relay add <address> [--key]`: checks the relay as a move does, takes
 * its access key when it asks for one or `--key` says it does (typed on this
 * computer, kept for that relay alone), then makes this computer reachable
 * there too (own-relay/paths.ts). Nothing moves: the phones keep their relay.
 */
export async function addRelayPath($: EngineInterface, identity: Identity, address: string, isKeyAsked = false,
  ask?: Ask): Promise<Said> {
  const config = await loadConfig($)
  const checked = await checkRelay($, address, config.appOrigin)
  if ('problem' in checked) return { text: checked.problem, isError: true }
  const isKeyNeeded = isKeyAsked || ('isKeyNeeded' in checked && checked.isKeyNeeded === true)
  const keyed = isKeyNeeded ? await giveKey($, checked.base, ask ?? dialogAsk($)) : 'kept'
  if (!keyed) return { text: 'Nothing changed. ' + keyAgainText(checked.base, false), isError: true }
  const result = await addPath($, identity, relayBase(config.relayUrl), checked.base)
  return { text: addedText(checked.base, result), ...('problem' in result && { isError: true }) }
}

/** The pane's Add a path question: typed on this computer only, never answered from a phone. */
export const PATH_QUESTION = 'Type another relay for this computer under Other.'

/** The Relay row's Add a path: the address asked on the row, then `/afar relay add`; nothing moves. */
export async function addPathFlow($: EngineInterface, deps: FlowDeps): Promise<Said> {
  const ask = asker($, deps)
  const answer = await ask(PATH_QUESTION, ['Cancel'], 'show').catch(() => 'Cancel')
  if (!answer.trim() || answer === 'Cancel') return { text: 'Nothing changed.' }
  return addRelayPath($, deps.identity, answer.trim(), false, ask)
}

/** `/afar relay remove <address>`: this computer stops listening there; its phones are told. */
export async function removeRelayPath($: EngineInterface, identity: Identity, address: string): Promise<Said> {
  const base = relayBase(address.trim())
  if (!base) return { text: ADDRESS_PROBLEM, isError: true }
  return { text: await removePath($, identity, relayBase((await loadConfig($)).relayUrl), base) }
}

export type Ask = (question: string, options: string[], phone?: PhoneMay) => Promise<string>

/** The address question, with the steps shown again on request; undefined for not now. */
async function askAddress(ask: Ask, steps: (() => void) | undefined): Promise<string | undefined> {
  for (let i = 0; i < 3; i++) {
    const answer = await ask("Type your relay's https address under Other.", steps ? [AGAIN, LATER] : [LATER, 'Cancel'])
    if (answer === AGAIN && steps) { steps(); continue }
    if (answer === LATER || answer === 'Cancel') return undefined
    return answer.trim()
  }
  return undefined
}

export type FlowDeps = {
  identity: Identity
  /** Puts a line in the transcript: the steps to follow, and the outcome. */
  log: (text: string) => void
  /** Called once this computer uses another relay, so a code on screen is made again there. */
  moved?: () => Promise<void>
  /** The step under way, for the pane, while Afar sets up a relay, with the page the person opens for it when there is one. */
  progress?: (text: string, link?: string) => void
  /** Aborts once the person left this setup for another way (own-relay/first.ts): from then on it starts nothing and moves nothing. */
  signal?: AbortSignal
  /** Where its questions go instead of Claude Code's dialog: the dashboard page that started it (dashboard/relay.ts). */
  ask?: Ask
  /** Marks the step under way on the pane's checklist (own-relay/steps.ts). */
  stage?: Stage
}

/**
 * The relay questions, in Claude Code's dialog and on the paired phones. A
 * phone may answer them: it already approves shell commands, so picking a
 * relay gives it no new power. A question that names a program no pin checks
 * says `show`, and is answered on the computer alone.
 */
function asker($: EngineInterface, deps: Pick<FlowDeps, 'signal' | 'ask'>): Ask {
  const { signal } = deps
  return async (question, options, phone = 'answer') => {
    if (signal?.aborted) throw new Error('The setup was left.')
    const answer = deps.ask ? await deps.ask(question, options, phone) : await askAnywhere($, question, { options, header: 'Relay', phone })
    // The dialog cannot be taken back; an answer given after the person left the setup starts nothing.
    if (signal?.aborted) throw new Error('The setup was left.')
    return answer
  }
}

/** useRelay for a setup: no move once the person left it. */
function moveTo($: EngineInterface, deps: FlowDeps, address: string, isChecked = false): Promise<Said> {
  return useRelay($, deps.identity, address, deps.signal, isChecked, asker($, deps))
}

/** Logs the outcome, and tells the caller after a move. */
function finish(deps: FlowDeps) {
  return async (said: Said) => {
    if (said.isMoved) await deps.moved?.().catch(() => {})
    deps.log(said.text)
    return said
  }
}

/** Waits for an address after steps the person follows elsewhere, then uses it. */
async function addressAfter($: EngineInterface, deps: FlowDeps, steps: (() => void) | undefined): Promise<Said> {
  steps?.()
  const address = await askAddress(asker($, deps), steps).catch(() => undefined)
  return address ? finish(deps)(await moveTo($, deps, address)) : { text: 'Nothing changed. /afar relay picks up from here.' }
}

/**
 * The person's own Cloudflare relay, set up by Afar after one yes: sign in in
 * the browser, deploy, check, move the phones (cloudflare.ts). Without Node it
 * says so and offers the Deploy button and the Docker path instead.
 */
export async function ownCloudflare($: EngineInterface, deps: FlowDeps): Promise<Said> {
  const byEnv = await setByEnv($)
  if (byEnv) return byEnv
  const ask = asker($, deps)
  const config = await loadConfig($)
  const yes = await ask('Afar puts a relay on your free Cloudflare account: Cloudflare opens in your browser to sign in ' +
    '(or make a free account), then Afar deploys the relay and moves your phones. Go ahead?', ['No', SET_UP, BY_HAND])
    .catch(() => 'No')
  if (yes === BY_HAND) return addressAfter($, deps, () => deps.log(manualSteps(config.appOrigin)))
  if (yes !== SET_UP) return { text: 'Nothing changed.' }
  const result = await deployCloudflare($, { progress: deps.progress ?? (() => {}), ask, appOrigin: config.appOrigin,
    ...(deps.signal && { signal: deps.signal }), ...(deps.stage && { stage: deps.stage }) })
  if ('problem' in result) {
    deps.log(result.problem)
    if (!result.noNode) return { text: result.problem, isError: true }
    return addressAfter($, deps, () => deps.log(manualSteps(config.appOrigin)))
  }
  finalStep(deps.stage)
  deps.progress?.('Moving your phones to your relay…')
  const said = await moveTo($, deps, result.base)
  return finish(deps)({ ...said, text: said.text + '\n' + WRANGLER_SIGN_OUT })
}

/** Moves to an address someone gave, after the person's yes (the relay_setup tool). */
export async function askToUse($: EngineInterface, deps: FlowDeps, address: string): Promise<Said> {
  const byEnv = await setByEnv($)
  if (byEnv) return byEnv
  const base = relayBase(address.trim())
  if (!base) return { text: ADDRESS_PROBLEM, isError: true }
  const yes = await asker($, deps)(`Move Afar and your phones to the relay at ${base}?`, ['No', 'Yes, move']).catch(() => 'No')
  if (yes !== 'Yes, move') return { text: 'Nothing changed.' }
  return finish(deps)(await moveTo($, deps, base))
}

/**
 * The relay on this computer, no server (own-relay/home.ts): asks once, sets
 * it up, then moves the phones there. Also what the `relay_setup_here` tool
 * and net_setup run. `builtIn` takes Afar's own Tailscale node over the app;
 * `isPressed` is the pane's press on this computer, which is the yes.
 */
export async function relayHere($: EngineInterface, deps: FlowDeps, here?: Here,
  how: { builtIn?: boolean; isPressed?: boolean; isConfirmed?: boolean } = {}): Promise<Said> {
  const byEnv = await setByEnv($)
  if (byEnv) return byEnv
  const config = await loadConfig($)
  // Only Tailscale matters here: Docker is not looked for.
  const step = await setUpHere($, here ?? { docker: false, ...await lookTailscale($) }, {
    ask: asker($, deps), from: relayBase(config.relayUrl), appOrigin: config.appOrigin, progress: deps.progress ?? (() => {}),
    log: deps.log, ...how, ...(deps.signal && { signal: deps.signal }), ...(deps.stage && { stage: deps.stage }),
  })
  if (!('base' in step)) return step.text === 'Nothing changed.' ? step : finish(deps)(step)
  finalStep(deps.stage)
  deps.progress?.('Moving your phones to the relay on this computer…')
  return finish(deps)(await moveTo($, deps, step.base, true))
}

/**
 * The whole `/afar relay` flow after the command answered: one question,
 * then that answer's one step. Nothing runs on this computer without a yes.
 * `chosen` is an answer the person already gave (the pane's first question,
 * own-relay/first.ts): its step follows without the question.
 */
export async function relayFlow($: EngineInterface, deps: FlowDeps, chosen?: string): Promise<Said> {
  const byEnv = await setByEnv($)
  if (byEnv) return byEnv
  const ask = asker($, deps)
  const config = await loadConfig($)
  const isShared = relayBase(config.relayUrl) === PUBLIC.relayUrl
  // A way already picked in the pane needs only what it uses: the relay on this computer, no Docker.
  const here = chosen === CHOICES.home ? { docker: false, ...await lookTailscale($) } : await lookHere($)
  const done = finish(deps)
  let answer: string
  try {
    answer = chosen ?? await ask(WHERE_QUESTION, choicesFor(here, isShared))
  } catch {
    return { text: 'Nothing changed.' }
  }
  if (answer === CHOICES.keep) {
    // Kept on purpose, so chosen: the pane's first question is not asked again (own-relay/first.ts).
    if (!(await relayWasChosen($))) await saveRelay($, PUBLIC.relayUrl).catch(() => {})
    return done({ text: 'Afar keeps the shared relay.' })
  }
  if (answer === CHOICES.back) return done(await moveTo($, deps, PUBLIC.relayUrl))
  // Pressed in the pane, which says what it does: that press is the yes.
  if (answer === CHOICES.home) return relayHere($, deps, here, { isPressed: chosen === CHOICES.home })
  if (answer === CHOICES.cloudflare) return ownCloudflare($, deps)
  if (answer === CHOICES.here || answer === CHOICES.hereTailnet) {
    const what = here.tailnet
      ? `Afar starts the relay in Docker here and publishes it with Tailscale Funnel at ${here.tailnet.address}.`
      : 'Afar starts the relay in Docker here.'
    const yes = await ask(what + ' Go ahead?', ['No', 'Yes, run it']).catch(() => 'No')
    if (yes !== 'Yes, run it') return done({ text: 'Nothing changed.' })
    const ran = await runHere($, here, config.appOrigin, await osOf($), { progress: deps.progress ?? (() => {}), log: deps.log, signal: deps.signal,
      stage: deps.stage })
    if ('problem' in ran) {
      deps.log(ran.problem)
      if (ran.noImage) deps.log(manualSteps(config.appOrigin))
      return { text: ran.problem, isError: true }
    }
    if ('base' in ran) {
      finalStep(deps.stage)
      return done(await moveTo($, deps, ran.base, true))
    }
    deps.log([`The relay runs here at ${ran.local}.`, ...httpsSteps()].join('\n'))
    const address = await askAddress(ask, undefined).catch(() => undefined)
    return address ? done(await moveTo($, deps, address)) : { text: 'Nothing changed.' }
  }
  if (answer === CHOICES.server) return addressAfter($, deps, () => deps.log(serverSteps(config.appOrigin)))
  if (answer === CHOICES.address) return addressAfter($, deps, undefined)
  // Anything else was typed under Other: a relay address given at once.
  return done(await moveTo($, deps, answer.trim()))
}
