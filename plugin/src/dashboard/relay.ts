import type { RelayView } from '../../types'
import { relayBase } from '../bridge/http'
import { CHOICES, type Ask, type Said } from '../own-relay/flow'
import { HOME_NEEDS, QUICK_INSTEAD, WAYS } from '../ui/first-pane'
import { qrSvg } from '../ui/qr'
import { b64urlEncode } from '../vendor/deps.js'

// The relay in the dashboard page: the ways the pane's first question offers
// (own-relay/flow.ts, firstWays), in its order and words, and one setup at a
// time run by the pane's own code (own-relay/pane.ts, setUpRelay) with its
// questions answered in the page. Module state, one per session process: a
// setup outlives the page that started it, and the next page shows it.

/** What register.tsx gives the page: the pane's setup, bound to this session. */
export type RelayRunner = {
  /** `/afar relay`'s flow for a way already picked, its questions put to `ask`; aborted by `signal` once the page leaves it. */
  run(way: string, ask: Ask, signal: AbortSignal): Promise<Said>
  /** Frees the Relay row of a setup the page left (own-relay/pane.ts, freeRelayRow). */
  free(signal: AbortSignal): Promise<void>
  /** The quick start, as the pane's first question takes it (own-relay/first.ts), while that question is due. */
  quickStart(): Promise<void>
}

export type WayRow = { way: string; label: string; line: string; isRecommended: boolean; isAddress: boolean }

export const STOP_SETUP = 'Stop this setup'
export const PICK_QUESTION = (label: string, line: string) => `Set up ${label}? ${line}`
export const MOVE_QUESTION = (base: string) => `Move Afar and your phones to the relay at ${base}?`
export const BACK_QUESTION = 'Move Afar and your phones back to the shared relay?'
export const KEEP_QUESTION = "Keep Afar's shared relay? Nothing moves."
export const LEAVE_QUESTION = (label: string, isShared: boolean) => isShared
  ? `Stop setting up ${label} and use the quick start, Afar's shared relay?`
  : `Stop setting up ${label}? The relay in use stays.`

/** The ways in the pane's words, the first recommended; keeping the shared relay reads as going back once another is in use. */
export function wayRows(ways: readonly string[], isShared: boolean): WayRow[] {
  return ways.map((way, index) => {
    const named = WAYS[way] ?? WAYS[CHOICES.address]!
    const isBack = way === CHOICES.keep && !isShared
    return {
      way: isBack ? CHOICES.back : way,
      label: isBack ? CHOICES.back : named.label,
      line: way === CHOICES.home && index > 0 ? HOME_NEEDS : named.line,
      isRecommended: index === 0,
      isAddress: way === CHOICES.address,
    }
  })
}

const PICKABLE: readonly string[] = [CHOICES.home, CHOICES.here, CHOICES.hereTailnet, CHOICES.cloudflare, CHOICES.address,
  CHOICES.keep, CHOICES.back]

/** A way the page may start, with its label and the question that confirms it; an https address is a server's. */
export function pickOf(way: string): { way: string; label: string; question: string } | undefined {
  if (way === CHOICES.keep) return { way, label: WAYS[way]!.label, question: KEEP_QUESTION }
  if (way === CHOICES.back) return { way, label: CHOICES.back, question: BACK_QUESTION }
  if (PICKABLE.includes(way)) {
    const named = WAYS[way]!
    return { way, label: named.label, question: PICK_QUESTION(named.label, named.line) }
  }
  const base = /^https:\/\//i.test(way) ? relayBase(way) : ''
  return base ? { way: base, label: base, question: MOVE_QUESTION(base) } : undefined
}

/** The question a setup asks the page now, answered once with its id. */
export type PageQuestion = { text: string; options: string[]; confirmId: string }

function createQuestions(newId: () => string) {
  let open: (PageQuestion & { settle: (answer: string | undefined) => void }) | undefined
  return {
    ask: ((text, options) => new Promise<string>((resolve, reject) => {
      open?.settle(undefined)
      const asked = {
        text, options: [...options], confirmId: newId(),
        settle: (answer: string | undefined) => {
          if (open === asked) open = undefined
          if (answer === undefined) reject(new Error('Not answered.'))
          else resolve(answer)
        },
      }
      open = asked
    })) as Ask,
    shown: (): PageQuestion | undefined => open && { text: open.text, options: open.options, confirmId: open.confirmId },
    /** Whether `confirmId` is the open question's; its answer goes to the setup, once. */
    answer(confirmId: string, answer: string): boolean {
      if (!open || open.confirmId !== confirmId) return false
      open.settle(answer)
      return true
    },
    drop: () => open?.settle(undefined),
  }
}

const newId = () => b64urlEncode(crypto.getRandomValues(new Uint8Array(16)))
let questions = createQuestions(newId)
let setup: { way: string; label: string; stop: AbortController; said?: Said } | undefined

/** A setup the page runs: its questions put to `ask`, aborted by `signal` once the page leaves it. */
export type PageRun = (ask: Ask, signal: AbortSignal) => Promise<Said>

/** Turning off the relay on this computer, as a setup the page started. */
export const OFF_SETUP = { way: 'off', label: 'Turn off the relay on this computer' }

/** Starts `pick`'s setup, `run`, unless one the page started still runs. */
export function startSetup(pick: { way: string; label: string }, run: PageRun): boolean {
  if (setup && !setup.said) return false
  const mine: NonNullable<typeof setup> = { way: pick.way, label: pick.label, stop: new AbortController() }
  setup = mine
  void run(questions.ask, mine.stop.signal)
    .catch((): Said => ({ text: "Afar couldn't change the relay, so nothing changed.", isError: true }))
    .then(said => {
      if (!mine.stop.signal.aborted) mine.said = said
    })
  return true
}

/** The setup the page started and still runs, if any. */
export function runningSetup(): { label: string } | undefined {
  return setup && !setup.said ? { label: setup.label } : undefined
}

/** Leaves the setup under way: aborted, so it moves nothing later, the Relay row freed, then the quick start where it is due. */
export async function leaveSetup(runner: RelayRunner): Promise<void> {
  const left = setup
  setup = undefined
  questions.drop()
  if (left && !left.said) {
    left.stop.abort()
    await runner.free(left.stop.signal).catch(() => {})
  }
  await runner.quickStart().catch(() => {})
}

/** Answers the page's open question with one of its options, or words typed under Other. */
export function answerQuestion(confirmId: string, answer: string): boolean {
  return questions.answer(confirmId, answer)
}

/** Once the page's helper stopped, nobody can answer: an open question counts as not now. */
export function dropQuestion(): void {
  questions.drop()
}

/** The setup as the page shows it: its step, the page it needs (a link and its QR), its question, or what it did. */
export function setupShown(row: RelayView, isShared: boolean) {
  if (!setup) return row.isAsking ? { isElsewhere: true } : undefined
  const { way, label, said } = setup
  if (said) return { way, label, isDone: true, text: said.text, isError: said.isError === true }
  const question = questions.shown()
  const link = row.progress && row.link && /^https:\/\//i.test(row.link) ? row.link : undefined
  return {
    way, label, isDone: false,
    step: row.progress ?? (question ? 'Answer the question below.' : 'Setting it up…'),
    ...(link && { link, qr: qrSvg(link) }),
    ...(question && { question }),
    escape: isShared ? QUICK_INSTEAD : STOP_SETUP,
  }
}

/** For tests: no setup and no question, as after a reload. */
export function resetPageSetup(): void {
  questions.drop()
  questions = createQuestions(newId)
  setup = undefined
}
