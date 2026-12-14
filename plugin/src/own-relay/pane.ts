import { atom, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { RelayView } from '../../types'
import { relayBase } from '../bridge/http'
import { loadConfig } from '../config'
import { createIdentity } from '../identity/index'
import { currentRelay } from '../route'
import { afarLines } from '../log-lines'
import { askAnywhere, askPhones } from '../mirror/asks'
import { PHONE_DECLINED } from '../mirror/approvals'
import type { Ask, FlowDeps, Said } from './flow'
import { LAST_STEP, stepsView, type Stage } from './steps'

// The pane's Relay row while a relay is set up, from `/afar relay`, the row's
// button or Claude's relay_setup and relay_setup_here: one at a time, each
// step under way, then what it did. register.tsx draws the same value; the state library reads
// only atoms made in the reading file, so each file makes its own.

const relay = atom({ plugin: 'afar', key: 'relay' } as const, { kind: 'shared', host: '', level: 'ok' } as RelayView,
  { shape: 'relay-3' })

/** What register.tsx does once the relay moved, here or in another session: a pairing code on screen is made again there. */
let afterMove: (() => Promise<void>) | undefined
/** The setup holding the row now, with its signal; module state, so after a reload none, whatever the row still shows. */
let holder: { signal?: AbortSignal } | undefined
/** The relay this session last saw in use; module state, so after a reload it is learned again. */
let seen: string | undefined
let watching: { cancel(): void } | undefined

/** How often a session looks whether the relay in use changed: a move saved by another session tells no one. */
export const RELAY_WATCH_MS = 5_000

export function whenRelayMoves(then: () => Promise<void>): void {
  afterMove = then
}

/**
 * Follows the relay in use, whichever session saved it: on a change the Relay
 * row shows it and afterMove runs, once, whether a move here or a look
 * noticed it first. The first look learns it and draws the row, unless a
 * move here (`isMovedHere`) is what it learns.
 */
export async function noticeRelay($: EngineInterface, isMovedHere = false): Promise<void> {
  const base = relayBase((await loadConfig($)).relayUrl)
  const was = seen
  if (was === base) return
  seen = base
  await refreshRelay($).catch(() => {})
  if (was !== undefined || isMovedHere) await afterMove?.().catch(() => {})
}

/** Looks at once, then every RELAY_WATCH_MS while the session runs. */
export function watchRelay($: EngineInterface): void {
  watching?.cancel()
  void noticeRelay($).catch(() => {})
  watching = $.clock.every(RELAY_WATCH_MS, () => void noticeRelay($).catch(() => {}))
}

/**
 * How a setup is shown and asked: `isInPane` when the person started it in
 * the pane, which shows each step with its page, so the transcript gets only
 * the outcome; `last` names its last step, the QR on a first pairing; `ask`
 * takes its questions instead of Claude Code's dialog (the pane's or the
 * dashboard page's question).
 */
export type SetupShown = {
  /** Started in the pane, which shows each step with its page and asks its questions on the Relay row. */
  isInPane?: boolean
  last?: keyof typeof LAST_STEP
  ask?: Ask
  /** The pane draws a field, so a question that takes a typed address can be asked there too. */
  canType?: boolean
}

/** The question open on the Relay row, settled once by a press there, or left unanswered when its setup ends. */
let asking: { id: number; settle: (answer: string | undefined) => void } | undefined
let questions = 0

/** A question that takes an address typed under Other, as Claude Code's dialog offers it. */
const isTypedQuestion = (text: string) => /under Other/.test(text)

/**
 * Asks on the Relay row instead of Claude Code's dialog: a dialog opened
 * between turns reads as a turn under way in Claude Desktop, whose session
 * then looks busy and queues what the person types. The paired phones get the
 * same question as a card (mirror/asks.ts, askPhones), to answer or only to
 * show as `phone` says; the first answer, the row's or a phone's, settles it
 * and clears the other. A question that takes a typed address goes to the
 * dialog, phones and all, where the pane draws no field.
 */
function rowAsker($: EngineInterface, canType: boolean): { ask: Ask; end: () => void } {
  const started = questions
  const ask: Ask = (text, options, phone = 'answer') => {
    if (isTypedQuestion(text) && !canType) return askAnywhere($, text, { options, header: 'Relay', phone })
    asking?.settle(undefined)
    const id = ++questions
    // The row's Cancel changes nothing, so a phone may press it too.
    const card = askPhones($, text, options, phone, 'Relay', true)
    return new Promise<string>((resolve, reject) => {
      let isSettled = false
      const settle = (answer: string | undefined) => {
        if (isSettled) return
        isSettled = true
        if (asking?.id === id) asking = undefined
        card.cancel()
        void update($, relay, ({ question, ...now }) => (question?.id === id ? now : { ...now, ...(question && { question }) }))
          .catch(() => {})
        if (answer === undefined) reject(new Error('Not answered.'))
        else resolve(answer)
      }
      asking = { id, settle }
      void card.answer.then(answer => {
        if (answer === PHONE_DECLINED) settle(undefined)
        else if (answer !== undefined) settle(answer)
      })
      const question = { id, text, options: [...options], ...(isTypedQuestion(text) && { isTyped: true }) }
      void update($, relay, now => ({ ...now, question })).catch(() => {})
    })
  }
  const end = () => {
    const open = asking
    if (open && open.id > started) open.settle(undefined)
  }
  return { ask, end }
}

/** The person's answer to the question on the Relay row, or undefined for Cancel; a question already settled is left. */
export function answerRelay(id: number, answer: string | undefined): void {
  if (asking?.id === id) asking.settle(answer)
}

/** How often a step that waits on the network shows the seconds it has taken. */
const TICK_MS = 1000

/**
 * Runs one relay setup (the question, the Cloudflare setup, or a move to an
 * address), once at a time: the row shows it open and each step under way,
 * then what it did. Once `signal` aborts (the person left it for another way,
 * own-relay/first.ts) it writes nothing more, on the row or in the
 * transcript: another setup may hold the row by then. `shown` says how it
 * is shown and where its questions go (SetupShown).
 */
export async function setUpRelay($: EngineInterface, run: (deps: FlowDeps) => Promise<Said>, signal?: AbortSignal,
  shown: SetupShown = {}): Promise<Said> {
  if (signal?.aborted) return { text: 'Nothing changed.' }
  const taken: { isFree?: boolean } = {}
  await update($, relay, now => {
    taken.isFree = !now.isAsking
    return now.isAsking ? now : { kind: now.kind, host: now.host, level: now.level, isAsking: true }
  })
  if (!taken.isFree) return { text: 'The relay question is already open on this computer: answer it there.', isError: true }
  const mine = { ...(signal && { signal }) }
  holder = mine
  const isLeft = () => signal?.aborted === true
  /** The step and page the pane shows now, as the transcript line that would say them again. */
  let onPane = ''
  const progress = (text: string, link?: string) => {
    onPane = link ? `${text}
${link}` : ''
    if (isLeft()) return
    afarLines.add(text)
    void update($, relay, ({ link: _old, ...now }) => ({ ...now, progress: text, ...(link && { link }) })).catch(() => {})
  }
  const log = (text: string) => {
    if (isLeft()) return
    afarLines.add(text)
    // A setup started in the pane shows its pages there: the transcript is not told them again.
    if (!(shown.isInPane && text === onPane)) $.ui.log(text)
  }
  const checklist = stepsOnRow($, isLeft, shown.last ?? 'move')
  const onRow = !shown.ask && shown.isInPane ? rowAsker($, shown.canType === true) : undefined
  // A setup left with its question open ends that question: the row is free for the next one.
  signal?.addEventListener('abort', () => onRow?.end(), { once: true })
  const ask = shown.ask ?? onRow?.ask
  const said = await run({ identity: createIdentity($), log, progress, stage: checklist.stage, ...(signal && { signal }), ...(ask && { ask }),
    moved: () => noticeRelay($, true) })
    .catch((): Said => ({ text: "Afar couldn't change the relay, so nothing changed.", isError: true }))
  checklist.end()
  onRow?.end()
  const isHeld = holder === mine
  if (isHeld) holder = undefined
  // Left before freeRelayRow could free the row (it was taking it then): it lets go of it now.
  if (isLeft() && isHeld) await update($, relay, withoutSetup).catch(() => {})
  await refreshRelay($, isLeft() ? undefined : said)
  return said
}

/**
 * The checklist on the Relay row: each step marked as the setup reaches it,
 * and a step that waits on the network timed each second until the next.
 */
function stepsOnRow($: EngineInterface, isLeft: () => boolean, last: keyof typeof LAST_STEP): { stage: Stage; end: () => void } {
  let names: readonly string[] = []
  let ticker: { cancel(): void } | undefined
  const end = () => {
    ticker?.cancel()
    ticker = undefined
  }
  const stage: Stage = (list, at, wait) => {
    if (isLeft()) return
    end()
    names = list ?? names
    const steps = stepsView(names, LAST_STEP[last], at, wait)
    void update($, relay, now => ({ ...now, steps })).catch(() => {})
    if (wait !== 'network') return
    const since = Date.now()
    try {
      ticker = $.clock.every(TICK_MS, () => {
        if (isLeft()) return end()
        const waitedS = Math.round((Date.now() - since) / 1000)
        void update($, relay, now => (now.steps?.at === steps.at && now.steps.waitedS !== undefined
          ? { ...now, steps: { ...now.steps, waitedS } } : now)).catch(() => {})
      })
    } catch { /* Untimed, the step still shows; the setup goes on. */ }
  }
  return { stage, end }
}

/** The row with no setup open on it: no question, no step under way, no page, no checklist. */
function withoutSetup({ isAsking: _asking, progress: _progress, link: _link, steps: _steps, question: _question, ...now }: RelayView): RelayView {
  return now
}

/**
 * Frees the row of the setup `signal` belongs to, once the person left it
 * (own-relay/first.ts): the next setup need not wait for it to end. A row
 * another setup holds stays as it is.
 */
export async function freeRelayRow($: EngineInterface, signal: AbortSignal): Promise<void> {
  if (!holder || holder.signal !== signal) return
  holder = undefined
  await update($, relay, withoutSetup)
}

/**
 * At a load: a setup the row shows open while this module runs none was an
 * earlier module's, which a reload ended, so the row is freed; else
 * `/afar relay` and every setup would wait on it for the whole session.
 */
export async function freeEndedSetup($: EngineInterface): Promise<void> {
  if (!holder) await update($, relay, now => (now.isAsking ? withoutSetup(now) : now))
}

/** The relay row as it stands: which relay, how full its day is, and the last answer's note. */
export async function refreshRelay($: EngineInterface, said?: Said): Promise<void> {
  const now = await currentRelay($).catch(() => undefined)
  if (!now) return
  const view: RelayView = { kind: now.kind, host: hostOf(now.relayUrl), level: now.load,
    ...(now.hasKey !== undefined && { hasKey: now.hasKey }),
    ...(said && said.text !== 'Nothing changed.' && { note: said.text, isError: said.isError }) }
  // A setup under way keeps its open question and its step until it answers.
  await update($, relay, previous => (previous.isAsking && !said
    ? { ...view, isAsking: true, ...(previous.progress && { progress: previous.progress }), ...(previous.link && { link: previous.link }),
      ...(previous.steps && { steps: previous.steps }), ...(previous.question && { question: previous.question }) } : view))
}

function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}
