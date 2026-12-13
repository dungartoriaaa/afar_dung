import type { EngineInterface } from 'claude-code'

import type { FirstView } from '../../types'
import { relayBase } from '../bridge/http'
import { forgetSharedChoice, loadConfig, PUBLIC, relayWasChosen, saveRelay } from '../config'
import { hasEverPaired } from '../identity/index'
import { askPhones, type PhoneCard } from '../mirror/asks'
import { ANOTHER_WAY, GO_AHEAD } from '../ui/first-pane'
import { CHOICES, firstWays, relayFlow, relayHere, type FlowDeps, type HomeState, type Said } from './flow'
import { dockerAnswers, lookTailscale } from './here'
import { homeIsReady, namedProgramsText } from './home'
import { helperIsAvailable } from './net-download'

// The Pair tab's first question, before the first QR (docs/getting-started.md):
// how the phone reaches this computer. Asked while no phone was ever paired
// here and no relay was chosen; AFAR_RELAY_URL answers it instead. The quick
// start pairs at once on the shared relay; any other way runs that answer's
// step of `/afar relay` (flow.ts) on the pane's Relay row, and the QR is made
// on the relay it moved to. A setup that stops offers the quick start, and so
// does one under way: leaving it aborts it, so nothing it does later moves the
// phones or keeps a relay.

/** How long the question waits to learn whether Docker and the Tailscale app answer here before it is shown without them. */
const LOOK_WAIT_MS = 3000

/** What register.tsx gives the question: its atom, the pairing, and the Relay row's one setup at a time. */
export type FirstDeps = {
  /** Writes `edit`'s next step in one write; the step it replaced, or undefined when `edit` left it (another press took it). */
  take: (edit: (now: FirstView) => FirstView | undefined) => Promise<FirstView | undefined>
  /** Makes the QR on the relay in use now. */
  pair: () => void
  /** Runs one relay setup on the pane's Relay row (pane.ts, setUpRelay); `signal` aborts once the person leaves it. */
  setUp: (run: (deps: FlowDeps) => Promise<Said>, signal: AbortSignal) => Promise<Said>
  /** Frees the Relay row of the setup `signal` belongs to, once the person left it, so the next setup need not wait for it. */
  free: (signal: AbortSignal) => Promise<void>
}

/**
 * The setup a way picked here runs now, so a press can leave it. Module
 * state: after a reload none runs, and a step left under way is asked again.
 */
let running: AbortController | undefined

/**
 * The confirm step's card on the paired phones: shown there, answered on the
 * computer alone, as a question naming a program no pin checks always is.
 */
let confirmCard: PhoneCard | undefined

function endConfirmCard(): void {
  confirmCard?.cancel()
  confirmCard = undefined
}

/** Whether a way picked in this module is being set up now. */
function isSettingUp(): boolean {
  return running !== undefined
}

/** Whether the Pair tab asks how the phone reaches this computer before its first QR. */
export async function asksFirst($: EngineInterface): Promise<boolean> {
  const [named, isChosen, isPaired] = await Promise.all([
    $.env.get('AFAR_RELAY_URL').catch(() => undefined),
    relayWasChosen($),
    hasEverPaired($).catch(() => true),
  ])
  return !named && !isChosen && !isPaired
}

/**
 * Run by /afar on a computer that never paired a phone: a quick start chosen
 * earlier is asked again, so the way recommended now is offered before the
 * first QR. Nothing changes while a way is being set up, a phone was ever
 * paired, AFAR_RELAY_URL names the relay, or the person's own relay is saved.
 */
export async function reopenFirstChoice($: EngineInterface): Promise<void> {
  if (isSettingUp()) return
  const [named, isPaired] = await Promise.all([
    $.env.get('AFAR_RELAY_URL').catch(() => undefined),
    hasEverPaired($).catch(() => true),
  ])
  if (!named && !isPaired) await forgetSharedChoice($).catch(() => {})
}

/**
 * The question with this computer's ways: Docker's only when it answers here,
 * the relay on this computer first, recommended, where it can work here (left
 * out where no afar-core can be had to run it), and the shared relay last.
 */
export async function firstChoice($: EngineInterface): Promise<FirstView> {
  const [docker, tailscale, hasHelper] = await Promise.all([dockerAnswers($, LOOK_WAIT_MS), lookTailscale($, LOOK_WAIT_MS),
    helperIsAvailable($).catch(() => false)])
  const home: HomeState = !hasHelper ? 'no-helper' : await homeIsReady($, tailscale) ? 'ready' : 'needs-app'
  return { step: 'choose', ways: firstWays({ docker, ...tailscale }, home) }
}

/** Said with the first QR when AFAR_RELAY_URL chose its relay, so no question was asked. */
export async function envRelayLine($: EngineInterface): Promise<string | undefined> {
  const named = await $.env.get('AFAR_RELAY_URL').catch(() => undefined)
  if (!named) return undefined
  const { relayUrl } = await loadConfig($)
  return relayBase(relayUrl) === relayBase(named) ? `It pairs on ${relayBase(named)}, the relay AFAR_RELAY_URL names.` : undefined
}

/** A step the question shows now: any but none, save one under way that no setup here runs (a reload ended it). */
function isShown(view: FirstView): boolean {
  return view.step !== 'none' && (view.step !== 'working' || isSettingUp())
}

/**
 * The step the question shows, from `now`: kept while shown, else its ways
 * as this computer has them. Learning what answers here takes seconds,
 * so a step shown meanwhile (a way picked, another `/afar`) stays.
 */
export async function firstStep($: EngineInterface, deps: FirstDeps, now: FirstView): Promise<FirstView> {
  if (isShown(now)) return now
  const step = await firstChoice($)
  let shown = step
  await deps.take(latest => {
    const isKept = isShown(latest)
    shown = isKept ? latest : step
    return isKept ? undefined : step
  })
  return shown
}

/**
 * At a load: a step under way that no setup here runs was left by a module a
 * reload ended. Back to the ways, so the pane does not wait on it all session.
 */
export async function clearEndedSetup(deps: FirstDeps): Promise<void> {
  await deps.take(now => (now.step === 'working' && !isSettingUp() ? { step: 'choose', ways: now.ways } : undefined))
}

/** A step a press can start from. */
function isOpen(view: FirstView): view is Extract<FirstView, { step: 'choose' | 'address' | 'failed' }> {
  return view.step === 'choose' || view.step === 'address' || view.step === 'failed'
}

/** The pane's question about a program an environment variable names, waiting for Go ahead. */
function isConfirming(view: FirstView): view is Extract<FirstView, { step: 'confirm' }> {
  return view.step === 'confirm'
}

/**
 * Leaves the setup under way: aborted first, so whatever it does later moves
 * no phone and keeps no relay; what it already started stays, as after a
 * timeout. Then the Relay row is free. A step a reload left has no setup.
 */
async function leaveSetup(deps: FirstDeps): Promise<void> {
  const left = running
  running = undefined
  if (!left) return
  left.abort()
  await deps.free(left.signal).catch(() => {})
}

/**
 * The quick start, from any step, a setup under way included (left first):
 * the shared relay is the choice, kept, and the QR is made there. A relay
 * chosen meanwhile elsewhere (another terminal) stays, and the QR is made on
 * it: saving the shared one would leave its phones behind.
 */
export async function quickStart($: EngineInterface, deps: FirstDeps): Promise<void> {
  const was = await deps.take(now => (now.step === 'none' ? undefined : { step: 'none' }))
  if (!was) return
  if (was.step === 'confirm') endConfirmCard()
  if (was.step === 'working') await leaveSetup(deps)
  if (await asksFirst($)) await saveRelay($, PUBLIC.relayUrl).catch(() => {})
  deps.pair()
}

/**
 * A way picked (flow.ts's CHOICES, or an https address typed): its setup runs
 * on the Relay row; a move ends the question with the QR on the new relay, a
 * stop shows what stopped it, and a no goes back to the ways.
 */
export async function pickWay($: EngineInterface, way: string, deps: FirstDeps): Promise<void> {
  if (way === CHOICES.keep) return quickStart($, deps)
  // A program no pin checks is named in the pane, not in a dialog: Claude Desktop counts a dialog as a turn under way.
  const named = way === CHOICES.home ? await namedProgramsText($).catch(() => undefined) : undefined
  if (named) {
    if (await deps.take(now => (isOpen(now) ? { step: 'confirm', ways: now.ways, way, text: named } : undefined))) {
      endConfirmCard()
      confirmCard = askPhones($, named, [GO_AHEAD, ANOTHER_WAY], 'show')
    }
    return
  }
  if (!(await deps.take(now => (isOpen(now) ? { step: 'working', ways: now.ways, way } : undefined)))) return
  await setUpWay(deps, way, flow => relayFlow($, flow, way))
}

/** Go ahead under the programs the pane named: the relay on this computer is set up, with no dialog. */
export async function confirmWay($: EngineInterface, deps: FirstDeps): Promise<void> {
  const taken: { way?: string } = {}
  await deps.take(now => {
    if (!isConfirming(now)) return undefined
    taken.way = now.way
    return { step: 'working', ways: now.ways, way: now.way }
  })
  if (taken.way === undefined) return
  endConfirmCard()
  await setUpWay(deps, taken.way, flow => relayHere($, flow, undefined, { isPressed: true, isConfirmed: true }))
}

/** Runs the way taken on the Relay row; a move ends the question, a stop shows it, a no goes back to the ways. */
async function setUpWay(deps: FirstDeps, way: string, run: (flow: FlowDeps) => Promise<Said>): Promise<void> {
  const stop = new AbortController()
  running = stop
  const said = await deps.setUp(run, stop.signal)
  // Left for the quick start or another way meanwhile: its outcome is no longer the question's.
  if (stop.signal.aborted) return
  running = undefined
  if (said.isMoved) return endFirst(deps)
  await deps.take(now => (now.step !== 'working' ? undefined
    : said.isError ? { step: 'failed', ways: now.ways, way, text: said.text } : { step: 'choose', ways: now.ways }))
}

/** The field for a server's address, where the pane can draw one. */
export async function typeAddress(deps: FirstDeps): Promise<void> {
  await deps.take(now => (now.step === 'choose' ? { step: 'address', ways: now.ways } : undefined))
}

/** Back to the ways from the address field, a setup that stopped, or one under way (left first). */
export async function backToWays(deps: FirstDeps): Promise<void> {
  const was = await deps.take(now => (now.step === 'none' || now.step === 'choose' ? undefined : { step: 'choose', ways: now.ways }))
  if (was?.step === 'confirm') endConfirmCard()
  if (was?.step === 'working') await leaveSetup(deps)
}

/**
 * The question is over: a relay was chosen here or elsewhere (`/afar relay`,
 * Claude's relay_setup). The QR is made once, by whichever caller ends it.
 */
export async function endFirst(deps: FirstDeps): Promise<void> {
  if (await deps.take(now => (now.step === 'none' ? undefined : { step: 'none' }))) deps.pair()
}
