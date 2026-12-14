import type { ClassicHookInputs, EngineInterface, PermissionRequestDecision } from 'claude-code'
import { sessionFacts } from '../compat/session'
import type { Identity } from '../contracts/identity'
import { createIdentity } from '../identity/index'
import type { PhoneMay } from './asks'
import { mailbox } from './handoff'
import type { deviceKeyCache } from '../bridge/device-keys'
import { noteOnComputer, phoneName } from './notices'
import { permissionTransport } from './transport'
import type { Message } from '../vendor/deps.js'
import { decisionView, headline, type DecisionView, type Question } from '../views/decision'
import { standingChoice, type Standing } from '../views/standing'
import { appAnswer, type AppAsk } from '../views/app-asks'
import { askInBand } from '../ui/band'
import { agentOf } from './agents'

type Request = ClassicHookInputs['PermissionRequest']
type Answer = Extract<Message, { type: 'decision.answer' }>
/** Who answered first, and what their answer stands for; a computer's without one leaves the call to the host. */
type Winner<T> = { by: 'phone' | 'computer'; deviceId?: string; decision?: T }
type Choice = Extract<Message, { type: 'decision.request' }>['choices'][number]
type Pending = {
  decide(m: Answer): unknown
  finish(winner: Winner<unknown>): void
  again: ReturnType<typeof resender>
  /** Phones it was offered to again as they opened Afar (`offerOpen`), so a ping offers it once. */
  offered: Set<string>
  /** The waiting summary went out and the initial request can be offered again. */
  canReoffer: boolean
  /** Its computer's side is Claude Code's own prompt, up already: no band of the mod's. */
  isOnPrompt: boolean
}
/** A permission request as asked: what a phone's answer is checked against; `standing`, its "don't ask again" row. */
type Asked = { kind: DecisionView['kind']; input: unknown; questions?: Question[]; standing?: Standing }

/**
 * One decision put to the phones beside the computer: what they show, what an
 * answer stands for, and how the computer's own side answers.
 */
type Offer<T> = {
  view: DecisionView
  tool: string
  /** The call's input, which the notification leaves typed text out of. */
  input?: unknown
  detail?: string
  choices: Choice[]
  /** Shown to the phones to be answered on the computer only: no choice, and `decide` takes no answer. */
  isComputerOnly?: true
  /** What a phone's answer stands for; undefined when it fits no choice offered. */
  decide(m: Answer): T | undefined
  /** What the computer's transcript says the phone did. */
  verb(decision: T): string
  /**
   * Starts the computer's side once the phones were asked. `answered` takes the
   * computer's answer (none leaves the call to the host); `isOver` says a phone
   * answered meanwhile. What it returns takes the computer's side down once the
   * race is over, whoever answered.
   */
  computer(answered: (decision?: T) => void, isOver: () => boolean): Promise<(() => void) | void> | (() => void) | void
  /**
   * The computer's own dialog for it, up already: once it settles there (answered or dismissed), the race is over
   * at once, also while the phones' request is still on its way to a slow relay.
   */
  ended?: Promise<unknown>
  /** The computer's native permission prompt is already up for this request. */
  isOnPrompt?: boolean
  /** No notification: the person at the computer opened what waits. */
  isQuiet?: boolean
}

/** A "No" takes an optional sentence for Claude, as Claude Code's own prompt does. */
const DENY: Choice = { choiceId: 'deny', label: 'No, and tell Claude what to do differently', asksForText: true }
const ANSWER: Choice = { choiceId: 'answer', label: 'Submit answers' }
/** A question only the computer answers may still be cancelled from a phone, where cancelling changes nothing. */
const DECLINE: Choice = { choiceId: 'decline', label: 'Cancel' }
/** What a phone's Cancel of a question only the computer answers comes back as (mirror/asks.ts). */
export const PHONE_DECLINED: unique symbol = Symbol('cancelled on a phone')
const YES: Choice = { choiceId: 'once', label: 'Yes' }
/**
 * The phone's choices are Claude Code's own, in its words and order (owner, 2026-12-11: the phone offers what the
 * computer offers, never more). PermissionRequest supplies the suggested "don't ask again" row (`standingChoice`). A
 * plan offers manual approval or changes; the native dialog keeps its Auto choice, clearing the context and Ultraplan,
 * which no answer from a hook can do (seen on 2.1.341).
 */
function choicesFor(kind: DecisionView['kind'], tool: string, standing: Standing | undefined): Choice[] {
  if (kind === 'question') return [ANSWER, DENY]
  if (kind === 'plan') return [{ choiceId: 'once', label: 'Yes, manually approve edits' },
    { choiceId: 'deny', label: 'Tell Claude what to change', asksForText: true }]
  const deny = tool === 'Bash' ? { ...DENY, label: 'No' } : DENY
  if (!standing) return [YES, deny]
  return [YES, { choiceId: 'always', label: standing.label, ...(standing.isLasting && { isLasting: true }) }, deny]
}
/** The mode each plan choice leaves plan mode for, as Claude Code's plan dialog sets it for the session. */
export function planMode(choiceId: string | undefined): 'acceptEdits' | 'default' | undefined {
  if (choiceId === 'accept-edits') return 'acceptEdits'
  if (choiceId === 'once') return 'default'
  return undefined
}
const ANSWER_CHARS = 2000
/** The part of the hook's own 10 s budget a pause never takes: it is for the hook's code. */
const BUDGET_KEPT_MS = 2_000
/** A relay failure quicker than this did not wait by itself, so the observer pauses before trying again. */
const QUICK_FAILURE_MS = 1_000
const pauseAfter = (failures: number) => Math.min(8_000, 500 * 2 ** failures)
/** A phone whose relay failed a decision's message is sent it again after this, doubling up to RESEND_MAX_MS. */
const RESEND_MS = 2_000
const RESEND_MAX_MS = 60_000
/** How long a decision's resolution is kept to send again, to a phone its relay failed or one that moved relays, and how many at most. */
const RESOLVED_KEPT_MS = 60 * 60_000
const RESOLVED_KEPT = 10

/**
 * One decision message (its request, or its resolution) for the phones whose
 * relay failed it (bridge/outbox.ts): each gets it again alone, on the
 * decision's own outbox so it keeps its order there, at a tick once a growing
 * pause is over, and at once when its route changes.
 */
function resender(dialog: { sendTo(message: Message, deviceId: string): Promise<unknown> }, message: Message) {
  const missed = new Set<string>()
  let isBusy = false
  let tries = 0
  let nextAt = 0
  async function to(deviceId: string) {
    try {
      await dialog.sendTo(message, deviceId)
      missed.delete(deviceId)
      return true
    } catch {
      missed.add(deviceId)
      return false
    }
  }
  return {
    missed,
    add(ids: readonly string[] | void) { for (const id of ids ?? []) missed.add(id) },
    retry(now: number) {
      if (isBusy || !missed.size || now < nextAt) return
      isBusy = true
      void (async () => {
        let isDone = true
        for (const id of [...missed]) isDone = await to(id) && isDone
        tries = isDone ? 0 : tries + 1
        nextAt = now + Math.min(RESEND_MAX_MS, RESEND_MS * 2 ** tries)
      })().finally(() => { isBusy = false })
    },
    offer(deviceId: string) { void to(deviceId) },
  }
}

/**
 * AskUserQuestion's answers as Claude Code's own dialog returns them: keyed by
 * question, picked labels then any typed answer joined by ", ". Undefined
 * unless every question has an answer drawn from its own options.
 */
export function answersFor(questions: Question[], answers: Answer['answers']) {
  if (!answers || answers.length !== questions.length) return undefined
  const out: Record<string, string> = Object.create(null)
  const annotations: Record<string, { preview?: string; notes?: string }> = Object.create(null)
  for (const [i, q] of questions.entries()) {
    const labels = [...new Set(answers[i]!.labels)]
    const typed = answers[i]!.text?.trim().slice(0, ANSWER_CHARS)
    const parts = [...labels, ...(typed ? [typed] : [])]
    if (!parts.length || labels.some(label => !q.options.some(o => o.label === label))) return undefined
    if (!q.multiSelect && parts.length > 1) return undefined
    out[q.question] = parts.join(', ')
    if (q.acceptsNotes) {
      const notes = answers[i]!.notes?.trim().slice(0, ANSWER_CHARS)
      const preview = parts.length === 1 && q.options.find(o => o.label === labels[0])?.preview
      if (preview || notes) annotations[q.question] = { ...(preview && { preview }), ...(notes && { notes }) }
    }
  }
  return { answers: out, ...(Object.keys(annotations).length > 0 && { annotations }) }
}

/** The permission decision a phone answer stands for, or undefined when it fits no choice offered. */
function decide(asked: Asked, m: Answer): PermissionRequestDecision | undefined {
  const choice = m.choiceIds[0]
  const message = m.text?.trim().slice(0, ANSWER_CHARS)
  if (choice === 'deny') return { behavior: 'deny', ...(message && { message }) }
  if (asked.kind === 'question') {
    const answers = choice === 'answer' && asked.questions ? answersFor(asked.questions, m.answers) : undefined
    return answers && { behavior: 'allow', updatedInput: { ...(asked.input as object), ...answers } }
  }
  // Manual approval returns the plan unchanged. Without updatedInput the engine keeps its plan dialog open.
  if (asked.kind === 'plan') {
    // Only the offered choice: a stale client's earlier mode choice is not an answer.
    if (choice !== 'once') return undefined
    return { behavior: 'allow', updatedInput: { ...(asked.input as object) },
      updatedPermissions: [{ type: 'setMode', mode: planMode(choice)!, destination: 'session' }] }
  }
  // The row's own updates, as the request suggested them: the answer names the row, never a rule.
  if (choice === 'always') return asked.standing && { behavior: 'allow', updatedPermissions: asked.standing.updates }
  return choice === 'once' ? { behavior: 'allow' } : undefined
}
type Services = {
  /** `isStillDue` says, when the quiet wait ends, whether the request is still unanswered. */
  notify?(text: string, isStillDue: () => boolean): void
  readAnswers(reader: ReturnType<typeof mailbox>): Promise<void>
  changed(): void
  /**
   * Settles once the session's word that it waits (changed()) has gone out on its own link and is in the hub's list.
   * A phone drops a card its session does not read waiting for: a word that it works, still on its way or still in
   * the list (right after a plan's approval, Claude asks for its first edit within a second), came after the card.
   */
  asking?(): Promise<void>
}

export function permissionDialog($: EngineInterface, url: string, keys: ReturnType<typeof deviceKeyCache>, override?: Identity,
  budget?: { readonly remainingMs: number }) {
  const identity = override ?? createIdentity($)
  return {
    paired: async () => (await identity.devices()).length > 0,
    /** The paired phones' ids: those that had a decision's card when no relay took its resolution. */
    phones: async () => (await identity.devices()).map(device => device.deviceId),
    ...permissionTransport($, url, identity, keys),
    reader: mailbox($, identity),
    // Before 2.1.335 the engine does not say whether its own prompt is up. Every surface
    // that draws a session (terminal, Desktop, VS Code) shows it with a permission request,
    // and an extra ask cannot be taken back: it stayed open over a call the phone had
    // already answered (2.1.287, 2026-12-08).
    native: async () => {
      const state = (await sessionFacts($)).state
      return state === undefined || state.waitingFor === 'permission prompt'
    },
    // The computer's side of a permission request the phones already hold as a decision of their own: a row
    // in the band above the prompt (ui/band.tsx), never a dialog, which would hold the prompt box and every
    // phone prompt until answered; nor askAnywhere (mirror/asks.ts), which would offer it to the phones twice.
    band: (text: string) => askInBand($, text),
    now: Date.now,
    /**
     * Waits up to `ms` before the next try, or says false when the hook cannot afford to.
     * Every other `$` call stops the hook's own budget; a `$.clock` wait spends it, and an
     * overrun hook is dropped. Its signal (the decision settling) ends the wait at once.
     */
    async pause(ms: number, signal: AbortSignal) {
      const spare = (budget?.remainingMs ?? 0) - BUDGET_KEPT_MS
      if (spare <= 0) return false
      await $.clock.sleep(Math.min(ms, spare), { signal }).catch(error => { if (!signal.aborted) throw error })
      return true
    },
    read: (path: string, limit: number) => $.fs.read(path, { length: limit }),
    exists: async (path: string) => $.fs.exists(path),
    /** "afar: allowed on iPhone" in the computer's transcript, naming the phone that answered. */
    async note(deviceId: string | undefined, verb: string) {
      const phone = deviceId ? (await identity.devices().catch(() => [])).find(d => d.deviceId === deviceId) : undefined
      await noteOnComputer($, `${verb} on ${phoneName(phone?.label)}`)
    },
  }
}

/** What the transcript says the phone did with a request. */
function verbFor(kind: DecisionView['kind'], decision: PermissionRequestDecision): string {
  if (decision.behavior === 'deny') return kind === 'plan' ? 'sent back the plan' : 'denied'
  if (kind === 'question' || kind === 'plan') return kind === 'question' ? 'answered' : 'approved the plan'
  return decision.updatedPermissions?.length ? "allowed, and don't ask again," : 'allowed'
}

export function approvals(sessionId: string, services: Services) {
  const waiting = new Map<string, Pending>()
  /** Resolutions sent lately: a phone that moved relays meanwhile may have missed one, and still show its card. */
  let resolved: { at: number; again: ReturnType<typeof resender> }[] = []
  let closed = false
  let promptClosures = 0
  const computer: Winner<never> = { by: 'computer' }

  /** Offers one decision to the phones and settles on the first answer, a phone's or the computer's. */
  async function race<T>(dialog: ReturnType<typeof permissionDialog>, offer: Offer<T>, signal: AbortSignal): Promise<T | undefined> {
    const decisionId = crypto.randomUUID()
    const askedAt = Date.now()
    let settle!: (winner: Winner<T>) => void
    const settled = new Promise<Winner<T>>(resolve => { settle = resolve })
    let winner: Winner<T> | undefined
    const done = new AbortController()
    const finish = (value: Winner<T>) => {
      if (winner) return
      winner = value
      waiting.delete(decisionId)
      done.abort()
      settle(value)
    }
    const abort = () => finish(computer)
    signal.addEventListener('abort', abort, { once: true })
    offer.ended?.then(abort, abort)
    /** Takes the computer's side down; set once that side is up. */
    let takeDown: (() => void) | undefined
    const request: Message = { v: 1, type: 'decision.request', sessionId, decisionId, ...offer.view,
      tool: offer.tool, ...(offer.detail !== undefined && { detail: offer.detail }), choices: offer.choices, askedAt,
      ...(offer.isComputerOnly && { isComputerOnly: true }) }
    // Sent again on the same outbox as the request and its resolved, so a phone never gets the request after the resolved.
    const again = resender(dialog, request)
    const pending: Pending = { decide: offer.decide, finish: finish as Pending['finish'], again, offered: new Set(),
      isOnPrompt: offer.isOnPrompt === true, canReoffer: false }
    waiting.set(decisionId, pending)
    services.changed()

    // Throughout the race a host operation is in flight. The signal and the
    // mailbox dispatcher can end it immediately, including during a long poll.
    // A failed read (a network blip, a laptop waking, a relay error) is tried
    // again: only the phone's answer, its unpairing, the computer's answer, the
    // mirror closing, or quick failures past what the hook's budget can wait
    // out end the decision.
    async function observe() {
      let cursor = 0
      let failures = 0
      while (!winner) {
        const started = dialog.now()
        try {
          await services.readAnswers(dialog.reader)
          if (winner) return
          if (!await dialog.paired()) { abort(); return }
          cursor = await dialog.wake(cursor)
          failures = 0
        } catch {
          if (winner) return
          // A slow failure (a timed-out long poll) already waited.
          if (dialog.now() - started >= QUICK_FAILURE_MS) continue
          if (!await dialog.pause(pauseAfter(failures++), done.signal)) { abort(); return }
        }
      }
    }
    async function start() {
      if (closed) return
      await services.asking?.().catch(() => {})
      if (closed || winner) return
      pending.canReoffer = true
      // It throws only when no phone got it; one whose relay failed gets it later, and the person hears nothing of it.
      again.add(await dialog.send(request))
      if (winner) return
      if (!offer.isQuiet) services.notify?.(headline(offer.view, offer.tool, offer.input), () => !winner && !closed)
      const down = await offer.computer(decision => finish({ by: 'computer', ...(decision !== undefined && { decision }) }),
        () => winner !== undefined)
      if (winner) { down?.(); return }
      takeDown = down ?? undefined
      await observe()
    }
    try {
      void start().catch(abort)
      const result = await settled
      // Written before the answer returns, so the note sits above the tool's own result.
      if (!signal.aborted && result.by === 'phone' && result.decision !== undefined) {
        try { await dialog.note(result.deviceId, offer.verb(result.decision)) } catch { /* only a courtesy */ }
      }
      return signal.aborted ? undefined : result.decision
    } finally {
      signal.removeEventListener('abort', abort)
      takeDown?.()
      waiting.delete(decisionId)
      services.changed()
      // The outbox serializes this behind the request, even if aborted during send.
      const done: Message = { v: 1, type: 'decision.resolved', sessionId, decisionId,
        answeredBy: signal.aborted ? 'computer' : winner?.by ?? 'computer' }
      const later = resender(dialog, done)
      // A phone that never got the card needs no word that it is gone.
      const hadCard = (ids: readonly string[] | void) => later.add((ids ?? []).filter(id => !again.missed.has(id)))
      if (!closed) resolved = [...resolved.slice(1 - RESOLVED_KEPT), { at: Date.now(), again: later }]
      // No relay took it at all (one restarting, a laptop waking): every phone that had the card gets it at the next
      // ticks, as one whose relay failed it, or its card would wait there for a person already answered.
      void dialog.send(done).then(hadCard, () => dialog.phones().then(hadCard, () => {}))
    }
  }

  /** A permission request Claude Code raised: its decision from a phone or the computer's band, or none for the host. */
  async function request(dialog: ReturnType<typeof permissionDialog>, e: Request, signal: AbortSignal) {
    const started = promptClosures
    if (signal.aborted || e.session_id !== sessionId || !(await dialog.paired()) || signal.aborted || closed) return
    const view = await decisionView(e.tool_name, e.tool_input, dialog.read, dialog.exists)
    if (signal.aborted || closed) return
    // Claude Code shows no prompt of its own for an agent working in the background: only a hook answers its call.
    const agentId = (e as { agent_id?: string }).agent_id
    const isBackground = agentId !== undefined && agentOf(sessionId, agentId)?.isBackground === true
    const native = view.kind === 'question' || view.kind === 'plan' || (!isBackground && await dialog.native())
    if (signal.aborted || closed || (!isBackground && promptClosures !== started)) return
    // A standing rule belongs to the native dialog. The band's Yes and No decide just this call.
    const standing = view.kind === 'plan' || view.kind === 'question' || !native ? undefined
      : standingChoice(e.tool_name, (e as { permission_suggestions?: unknown }).permission_suggestions, e.cwd)
    const asked: Asked = { kind: view.kind, input: e.tool_input, ...(standing && { standing }),
      ...(view.kind === 'question' && { questions: view.questions }) }
    return race<PermissionRequestDecision>(dialog, {
      view, tool: e.tool_name, input: e.tool_input, detail: e.cwd, choices: choicesFor(view.kind, e.tool_name, standing), isOnPrompt: native,
      decide: m => decide(asked, m),
      verb: decision => verbFor(view.kind, decision),
      computer(answered, isOver) {
        if (native || isOver()) return
        const band = dialog.band(`${e.tool_name} in ${e.cwd}${isBackground ? ', for a background agent' : ''}: ` +
          `${(view.kind === 'tool' ? view.text.split('\n')[0]! : view.text).replace(/\s+/g, ' ').trim()}. Allow this call?`)
        void band.answer.then(label => {
          if (label === 'Yes') answered({ behavior: 'allow' })
          else if (label === 'No') answered({ behavior: 'deny' })
        })
        return band.close
      },
    }, signal)
  }

  /**
   * One of the mod's own questions (mirror/asks.ts), put to the phones with its
   * options and Other, as Claude Code's dialog shows it on the computer. That
   * dialog is the computer's side: `onComputer` settles once the person answers
   * or dismisses it there. A phone's answer comes back as the dialog's answers,
   * keyed by question; nothing else, so it can widen nothing. A question the
   * phones only `show` takes no answer from any phone, an older app's or a
   * modified one's included: the computer answers it. Where its asker says
   * Cancel changes nothing (`mayDecline`), a phone may cancel it: the one
   * choice offered, which comes back as PHONE_DECLINED and can only refuse.
   */
  async function question(dialog: ReturnType<typeof permissionDialog>, asked: Question, onComputer: Promise<unknown>,
    signal: AbortSignal, phone: PhoneMay, isQuiet = false, mayDecline = false): Promise<Record<string, string> | typeof PHONE_DECLINED | undefined> {
    // Settled on the computer before the phones could be asked: they are asked nothing.
    let isSettled = false
    onComputer.then(() => { isSettled = true }, () => { isSettled = true })
    if (signal.aborted || closed || !(await dialog.paired()) || signal.aborted || closed || isSettled) return undefined
    const questions = [asked]
    const mayAnswer = phone === 'answer'
    return race<Record<string, string> | typeof PHONE_DECLINED>(dialog, {
      view: { kind: 'question', text: asked.question, questions },
      tool: 'AskUserQuestion',
      // The dialog has no "No, and tell Claude"; typed words go under Other, as there.
      choices: mayAnswer ? [ANSWER] : mayDecline ? [DECLINE] : [],
      ...(!mayAnswer && { isComputerOnly: true as const }),
      ...(isQuiet && { isQuiet }),
      decide: m => (mayAnswer ? (m.choiceIds[0] === 'answer' ? answersFor(questions, m.answers)?.answers : undefined)
        : mayDecline && m.choiceIds[0] === 'decline' ? PHONE_DECLINED : undefined),
      verb: answered => (answered === PHONE_DECLINED ? 'Cancelled' : 'answered'),
      // The computer's side is its dialog, up already: `ended` ends the race the moment it settles.
      computer() {},
      ended: onComputer,
    }, signal)
  }

  /**
   * A question the Claude app shows on its own card beside a running call (mirror/app-asks.ts). The app's card is
   * the only Yes; a phone's No comes back as what Claude reads in place of the call's result. `ended` settles with
   * the call, however the app's card was answered.
   */
  async function appQuestion(dialog: ReturnType<typeof permissionDialog>, asked: AppAsk, ended: Promise<unknown>,
    signal: AbortSignal): Promise<string | undefined> {
    let isSettled = false
    ended.then(() => { isSettled = true }, () => { isSettled = true })
    if (signal.aborted || closed || !(await dialog.paired()) || signal.aborted || closed || isSettled) return undefined
    return race<string>(dialog, {
      view: { kind: 'tool', text: asked.text },
      tool: asked.subject,
      choices: asked.choices,
      decide: m => appAnswer(m.choiceIds[0], m.text?.trim().slice(0, ANSWER_CHARS)),
      verb: () => 'answered No',
      // The computer's side is the app's card, up already.
      computer() {},
      ended,
    }, signal)
  }

  return {
    request,
    question,
    appQuestion,
    pending: () => waiting.size > 0,
    /**
     * Claude Code's own prompt went away, answered or dismissed on the computer: every decision it showed is settled
     * there. 2.1.340 leaves the hook that offered it to the phones running after the person answers in the terminal,
     * so its signal alone would keep every card and Needs you up. A request on the mod's band is not on that prompt.
     */
    promptClosed() {
      promptClosures++
      for (const pending of [...waiting.values()]) if (pending.isOnPrompt) pending.finish(computer)
    },
    close() {
      closed = true
      resolved = []
      for (const pending of waiting.values()) pending.finish(computer)
    },
    /**
     * A phone was heard on another relay (own-relay/move.ts): it no longer
     * reads where earlier messages went. Every decision resolved lately goes to
     * it again there, so a card it still shows clears, then every decision
     * still waiting. The phone replaces a card it already shows, by id, and
     * ignores the resolution of one it never got.
     */
    reoffer(deviceId: string) {
      for (const r of resolved) r.again.offer(deviceId)
      for (const pending of waiting.values()) if (pending.canReoffer) pending.again.offer(deviceId)
    },
    /**
     * A phone opened Afar or a thread (a ping, a history ask): every decision still waiting goes to it again,
     * so one that missed the request (away past the relay's keep, paired since) shows the card. `once`: only
     * those not offered to it this way yet, for the ping that comes every half minute.
     */
    offerOpen(deviceId: string, once = false) {
      for (const pending of waiting.values()) {
        if (!pending.canReoffer || (once && pending.offered.has(deviceId))) continue
        pending.offered.add(deviceId)
        pending.again.offer(deviceId)
      }
    },
    /** At each tick: a decision's request or resolution again to each phone whose relay failed it. */
    retry(now = Date.now()) {
      resolved = resolved.filter(r => now - r.at < RESOLVED_KEPT_MS)
      for (const r of resolved) r.again.retry(now)
      for (const pending of waiting.values()) pending.again.retry(now)
    },
    answer(m: Answer, deviceId?: string) {
      const pending = m.sessionId === sessionId && m.choiceIds.length === 1 ? waiting.get(m.decisionId) : undefined
      const decision = pending?.decide(m)
      if (pending && decision !== undefined) pending.finish({ by: 'phone', deviceId, decision })
    },
  }
}
