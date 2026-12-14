import type { EngineInterface } from 'claude-code'
import type { Identity } from '../contracts/identity'
import { questionsOf, type Question } from '../views/decision'
import { PHONE_DECLINED, permissionDialog } from './approvals'

// Every question the mod itself puts to the person goes through askAnywhere,
// or askPhones where the pane asks it with no dialog, so a paired phone shows
// it in the session's thread: a session waiting on
// the computer's dialog never reads "Needs you" with nothing inside. Each call
// says what a phone may do with its question: answer it, as the dialog would
// (`answer`), or show it to be answered on the computer (`show`), for a
// question no phone may settle. `$.ui.ask` is a `tool.call` of AskUserQuestion
// made by this plugin, and no PermissionRequest hook is consulted on a
// plugin's own call, so the decisions the mirror takes from Claude Code's
// permission prompts never see it. The mirror hears that tool.call instead
// (mirror/index.ts) and offers the question only when it was asked through
// here: the approvals' own Yes or No ask on the computer stands for a decision
// the phones already hold.

/** What a paired phone may do with one of the mod's questions: answer it, or only show it. */
export type PhoneMay = 'answer' | 'show'

/** One ask open now: what a phone may do with it, and what withdraws it, if anything does. */
type OpenAsk = { phone: PhoneMay; signal?: AbortSignal }

/** Questions waiting for an answer, by their text: each ask of it open now. */
const open = new Map<string, OpenAsk[]>()

/** What Claude Code's dialog is refused with when its question is withdrawn, which closes it. */
export const WITHDRAWN_TEXT = 'Afar withdrew this question: its time ran out.'
/** What Claude Code's dialog is refused with when a phone cancelled a question it only shows, which closes it. */
export const DECLINED_TEXT = 'Cancelled on a paired phone. Nothing changed.'
/** What a withdrawn question's race on the computer settles to. */
const WITHDRAWN: unique symbol = Symbol('withdrawn')

/** Called each time the last of the mod's dialogs closes (`whenAsksClose`). */
const onAllClosed = new Set<() => void>()

/**
 * How many of the mod's own dialogs are up now. Each holds the computer's prompt
 * box until answered, so a phone prompt sent meanwhile waits behind it.
 */
export function asksOpen(): number {
  let count = 0
  for (const asks of open.values()) count += asks.length
  return count
}

/** Runs `listener` whenever the last of the mod's dialogs closes; the returned call stops it. */
export function whenAsksClose(listener: () => void): () => void {
  onAllClosed.add(listener)
  return () => { onAllClosed.delete(listener) }
}

/** Settles once `signal` aborts. */
const aborted = (signal: AbortSignal) => new Promise<void>(resolve => {
  if (signal.aborted) resolve()
  else signal.addEventListener('abort', () => resolve(), { once: true })
})

/**
 * Asks on the computer, in Claude Code's own question dialog; a paired phone gets the same question. `signal`
 * withdraws it, its time up: it rejects, and the mirror closes the dialog and the phones' card (answerAsk).
 */
export async function askAnywhere($: EngineInterface, question: string,
  options: { options: string[]; header: string; phone: PhoneMay; signal?: AbortSignal }): Promise<string> {
  const { phone, signal, ...dialog } = options
  if (signal?.aborted) throw new Error(WITHDRAWN_TEXT)
  const ask: OpenAsk = { phone, ...(signal && { signal }) }
  open.set(question, [...(open.get(question) ?? []), ask])
  try {
    const answer = $.ui.ask(question, dialog)
    if (!signal) return await answer
    // The dialog then rejects as refused, or never settles where nothing closed it: nobody waits on it.
    answer.catch(() => {})
    return await Promise.race([answer, aborted(signal).then((): never => { throw new Error(WITHDRAWN_TEXT) })])
  } finally {
    const left = (open.get(question) ?? []).filter(other => other !== ask)
    if (left.length) open.set(question, left)
    else open.delete(question)
    if (!asksOpen()) for (const listener of [...onAllClosed]) { try { listener() } catch { /* one listener never stops the rest */ } }
  }
}

/**
 * The running mirror, as the phones' cards for a question asked with no
 * dialog need it (askPhones): the relay its session is on, its keys and
 * identity, and its race for one question (mirror/approvals.ts, question).
 * Served by the mirror (mirror/index.ts) while it runs.
 */
export type PhoneMirror = {
  url: string
  keys: Parameters<typeof permissionDialog>[2]
  identity?: Identity | undefined
  question: (dialog: ReturnType<typeof permissionDialog>, asked: Question, onComputer: Promise<unknown>, signal: AbortSignal,
    phone: PhoneMay, isQuiet?: boolean, mayDecline?: boolean) => Promise<Record<string, string> | typeof PHONE_DECLINED | undefined>
}

let mirror: (() => PhoneMirror | undefined) | undefined

/** The mirror serves the phones' cards; a session with no mirror puts no card anywhere. */
export function servePhoneCards(serve: (() => PhoneMirror | undefined) | undefined): void {
  mirror = serve
}

/**
 * A card on the phones: the answer a phone gives, PHONE_DECLINED once a phone cancelled a question it only shows,
 * and `cancel` once the computer answered, which clears it there.
 */
export type PhoneCard = { answer: Promise<string | typeof PHONE_DECLINED | undefined>; cancel: () => void }

/**
 * A card raced outside any hook (the pane's Relay row, engine-waits.ts): no
 * hook's deadline bounds its waits, so its retries are never cut short.
 */
export const NO_HOOK_BUDGET = { remainingMs: Number.MAX_SAFE_INTEGER }

/**
 * Puts one of the mod's questions to the paired phones only, with no dialog
 * on the computer: the computer asks it its own way (the pane's Relay row,
 * own-relay/pane.ts) and races the card. A phone may answer it (`answer`) or
 * only show it (`show`), as with askAnywhere; a shown one never resolves to a
 * phone's answer, only to PHONE_DECLINED where the asker lets a phone cancel
 * it (`mayDecline`: its Cancel changes nothing). While it is open a phone
 * reads the session as waiting, the mirror's own status (mirror/session.ts):
 * Claude Code's state is untouched.
 */
export function askPhones($: EngineInterface, question: string, options: readonly string[], phone: PhoneMay,
  header = 'Relay', mayDecline = false): PhoneCard {
  const stop = new AbortController()
  const cancel = () => stop.abort()
  const active = mirror?.()
  if (!active) return { answer: Promise.resolve(undefined), cancel }
  const asked: Question = { question, header, options: options.map(label => ({ label })), multiSelect: false }
  // Nothing on the computer settles the card by itself: it waits on the computer's answer, `cancel`, alone.
  const onComputer = new Promise<void>(settled => stop.signal.addEventListener('abort', () => settled(), { once: true }))
  const card = Promise.resolve()
    .then(() => active.question(permissionDialog($, active.url, active.keys, active.identity, NO_HOOK_BUDGET), asked, onComputer,
      stop.signal, phone, false, mayDecline && phone === 'show'))
    .then(answers => (stop.signal.aborted ? undefined : answers === PHONE_DECLINED ? PHONE_DECLINED
      : phone !== 'answer' ? undefined : answers?.[question]), () => undefined)
  // Cancelled, it answers nothing at once, whatever the card still has to clear.
  const answer = Promise.race([card, onComputer.then(() => undefined)])
  return { answer, cancel }
}

/**
 * One of the mod's questions as the phones get it, whether they may answer it, and, when every ask of its words
 * open now can be withdrawn, what settles once they all are.
 */
export type Mirrored = { question: Question; phone: PhoneMay; withdrawn?: Promise<void> }

/**
 * The question asked through askAnywhere that an AskUserQuestion call's input
 * is, or undefined. Only shown while any ask of the same words open now says so.
 */
export function mirroredQuestion(input: unknown): Mirrored | undefined {
  const questions = questionsOf(input)
  const question = questions?.length === 1 && !questions[0]!.multiSelect ? questions[0]! : undefined
  const asks = question && open.get(question.question)
  if (!question || !asks) return undefined
  const signals = asks.flatMap(ask => (ask.signal ? [ask.signal] : []))
  const withdrawn = signals.length === asks.length ? Promise.all(signals.map(aborted)).then(() => {}) : undefined
  return { question, phone: asks.some(ask => ask.phone === 'show') ? 'show' : 'answer', ...(withdrawn && { withdrawn }) }
}

/**
 * The phones' side of one question: their answer keyed by question, or undefined once the computer's dialog
 * settled or the question was withdrawn (`onComputer` settles on either).
 */
export type PhoneAsk = (asked: Question, onComputer: Promise<unknown>, phone: PhoneMay) =>
  Promise<Record<string, string> | typeof PHONE_DECLINED | undefined>

/**
 * A `tool.call` of AskUserQuestion. One of the mod's own questions goes to the
 * phones too, beside Claude Code's dialog beneath (`next`): a phone that
 * answers first answers in the dialog's place, as its result, which closes the
 * dialog; one answered on the computer closes the phone's card. A question the
 * phones only show takes the dialog's answer alone, or a phone's Cancel, which
 * refuses in the dialog's place: every such question's asker reads a refused
 * dialog as no answer, so nothing changes. One withdrawn first (its
 * time up) is refused in the dialog's place, which closes the dialog, and its
 * card goes with it, phones or not. Any other call (the model's own, another
 * plugin's, the approvals' Yes or No) passes by.
 */
export async function answerAsk<R>(e: { questions?: unknown }, isOwn: boolean, next: () => Promise<R>,
  phones: PhoneAsk | undefined): Promise<R | { result: { questions: unknown; answers: Record<string, string> } } | { deny: string }> {
  const mirrored = isOwn ? mirroredQuestion(e) : undefined
  if (!mirrored || (!phones && !mirrored.withdrawn)) return next()
  const dialog = next()
  // Settled either way; a phone's answer or a withdrawal leaves it aborted beneath.
  dialog.catch(() => {})
  const withdrawn = mirrored.withdrawn?.then((): typeof WITHDRAWN => WITHDRAWN)
  const onComputer = (withdrawn ? Promise.race([dialog, withdrawn]) : dialog) as Promise<R | typeof WITHDRAWN>
  const answers = phones && await phones(mirrored.question, onComputer, mirrored.phone).catch(() => undefined)
  if (answers === PHONE_DECLINED) return { deny: DECLINED_TEXT }
  if (answers && mirrored.phone === 'answer') return { result: { questions: e.questions, answers } }
  const settled = await onComputer
  return settled === WITHDRAWN ? { deny: WITHDRAWN_TEXT } : settled
}
