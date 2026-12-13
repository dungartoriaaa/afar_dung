import type { EngineInterface } from 'claude-code'
import { versionedStore } from '../compat/store'
import { pathKey } from '../launch/places'
import { registry } from '../mirror/registry'
import { holderOf, type MovableSession } from './board'
import { openUnder, type OpenRefusal, type Resume } from './open'
import type { Profile } from './profiles'
import type { AccountRoots } from './roots'
import { bringOver, locate, mayBeRunning, type BringRefusal } from './transcripts'

// Moving sessions from the dashboard's Accounts page: each conversation is
// copied to the target profile (the original transcript always stays), resumed
// there in a new terminal, and only once Afar sees that one running is the old
// live session asked to end, when the person ticked it. Never more than
// MOVES_AT_ONCE at a time, each row with its own progress.

export const MOVES_AT_ONCE = 3
/** How long a resumed session has to show up in Afar's registry: a cold start with plugins takes several seconds. */
export const START_WAIT_MS = 45_000
/** How long an old session has to end once asked: it ends when its turn does. */
export const STOP_WAIT_MS = 30_000
const POLL_MS = 1_000

export type MoveStep = 'queued' | 'copying' | 'opening' | 'starting' | 'stopping' | 'done' | 'failed'
export type MoveRow = { sessionId: string; title: string; target: string; step: MoveStep; text?: string; isWarning?: boolean }

export type MoveDeps = {
  /** Copies the conversation to `target`, kept where it was too: where it ran and how to resume it, or why not. */
  carry(session: MovableSession, target: Profile): Promise<{ cwd: string; resume: Resume } | { text: string }>
  /** Resumes it in a new terminal under `target`: the id it runs under, or why not. */
  open(target: Profile, cwd: string, resume: Resume): Promise<{ sessionId: string } | { text: string }>
  isLive(sessionId: string): Promise<boolean>
  askToStop(sessionId: string): Promise<void>
  sleep(ms: number): Promise<void>
}

const FINISHED: ReadonlySet<MoveStep> = new Set(['done', 'failed'])

async function within(test: () => Promise<boolean>, ms: number, deps: Pick<MoveDeps, 'sleep'>): Promise<boolean> {
  for (let waited = 0; ; waited += POLL_MS) {
    if (await test().catch(() => false)) return true
    if (waited >= ms) return false
    await deps.sleep(POLL_MS)
  }
}

/** One session's move, each step said through `set`; never throws. */
export async function moveOne(session: MovableSession, target: Profile, stopOld: boolean, deps: MoveDeps,
  set: (change: Partial<MoveRow>) => void): Promise<void> {
  set({ step: 'copying' })
  const carried = await deps.carry(session, target).catch(() => ({ text: "Afar couldn't copy the conversation, so nothing changed." }))
  if ('text' in carried) return set({ step: 'failed', text: carried.text })
  set({ step: 'opening' })
  const opened = await deps.open(target, carried.cwd, carried.resume).catch(() => ({ text: "Afar couldn't open a new terminal" }))
  if ('text' in opened) return set({ step: 'failed', text: `${target.label} has the conversation, but ${opened.text}. Resume it there with claude --resume.` })
  set({ step: 'starting' })
  if (!(await within(() => deps.isLive(opened.sessionId), START_WAIT_MS, deps))) {
    return set({ step: 'done', isWarning: true,
      text: `Opened on ${target.label}, but Afar has not seen it start yet${session.isLive ? ', so the old session keeps running' : ''}.` })
  }
  const running = `Running on ${target.label}.`
  if (!stopOld || !session.isLive) return set({ step: 'done', text: running })
  if (!session.canStop) return set({ step: 'done', text: `${running} End the old one where it runs.` })
  if (!(await deps.isLive(session.sessionId).catch(() => true))) return set({ step: 'done', text: `${running} The old session had already ended.` })
  set({ step: 'stopping' })
  await deps.askToStop(session.sessionId).catch(() => {})
  const isEnded = await within(async () => !(await deps.isLive(session.sessionId)), STOP_WAIT_MS, deps)
  return set(isEnded ? { step: 'done', text: `${running} The old session ended.` }
    : { step: 'done', isWarning: true, text: `${running} The old session has not ended yet: end it in its terminal.` })
}

/** The moves under way and finished in this dashboard's process, a queue that runs `limit` at once. */
export function createMoves(limit = MOVES_AT_ONCE) {
  const rows = new Map<string, MoveRow>()
  const queue: (() => Promise<void>)[] = []
  let running = 0
  function pump() {
    while (running < limit && queue.length) {
      const work = queue.shift()!
      running++
      void work().catch(() => {}).finally(() => {
        running--
        pump()
      })
    }
  }
  return {
    rows: (): MoveRow[] => [...rows.values()],
    isBusy: () => running > 0 || queue.length > 0,
    /** Queues each session not already moving; how many were queued. */
    start(sessions: readonly MovableSession[], target: Profile, stopOld: boolean, deps: MoveDeps): number {
      let queued = 0
      for (const session of sessions) {
        const now = rows.get(session.sessionId)
        if (now && !FINISHED.has(now.step)) continue
        // A newer move goes last, so the page lists them in the order they were asked.
        rows.delete(session.sessionId)
        rows.set(session.sessionId, { sessionId: session.sessionId, title: session.title, target: target.label, step: 'queued' })
        const set = (change: Partial<MoveRow>) => {
          const row = rows.get(session.sessionId)
          if (row) rows.set(session.sessionId, { ...row, ...change })
        }
        queue.push(() => moveOne(session, target, stopOld, deps, set))
        queued++
      }
      pump()
      return queued
    },
  }
}

const BRING_TEXT: Record<BringRefusal, (target: string) => string> = {
  'exists': target => `${target} already has this conversation.`,
  'running': () => 'That session is still running.',
  'failed': () => "Afar couldn't copy the conversation, so nothing changed.",
}

/** The moves' work on this computer: Afar's own copy, terminal and registry, and the stop ask below. */
export function moveDeps($: EngineInterface, roots: AccountRoots, profiles: readonly Profile[],
  openRefusals: Record<OpenRefusal, string>): MoveDeps {
  const { separator, isWindows } = roots.current
  return {
    async carry(session, target) {
      const source = holderOf(profiles, session.from)
      const conversation = source && await locate($, source, separator, session.sessionId)
      if (!source || !conversation) return { text: 'Afar could not find this conversation any more.' }
      if (!session.cwd) return { text: "The conversation doesn't say which folder it ran in. Resume it with claude --resume." }
      // Desktop's conversations are kept in the default profile already: resumed there as they are.
      if (pathKey(source.config, isWindows) === pathKey(target.config, isWindows)) {
        return { cwd: session.cwd, resume: { sessionId: session.sessionId, fork: await mayBeRunning($, session.sessionId), trustFrom: source } }
      }
      const brought = await bringOver($, roots, conversation, target, 'copy')
      if ('reason' in brought) return { text: BRING_TEXT[brought.reason](target.label) }
      // The original stays where it was and may be resumed there too: this one gets an id of its own.
      return { cwd: session.cwd, resume: { sessionId: session.sessionId, fork: true, trustFrom: source } }
    },
    async open(target, cwd, resume) {
      const opened = await openUnder($, roots, target, cwd, resume)
      return 'reason' in opened ? { text: openRefusals[opened.reason] } : opened
    },
    isLive: async sessionId => (await registry($).read()).some(m => m.summary.sessionId === sessionId),
    askToStop: sessionId => askToStop($, sessionId),
    sleep: ms => $.clock.sleep(ms),
  }
}

// Ending another session: the dashboard leaves an ask in the store, and the
// session it names takes it at its next tick and ends itself as /exit typed
// at its prompt would, once its turn is over.

const STOP_ASKS = 'accounts.stopAsks'
const STOP_ASK_MS = 60_000
const TRIES = 8
type StopAsk = { sessionId: string; until: number }

function asksOf(value: unknown, now: number): StopAsk[] {
  return Array.isArray(value) ? (value as StopAsk[]).filter(a => a && typeof a.sessionId === 'string' && typeof a.until === 'number' && a.until > now) : []
}

async function editAsks($: EngineInterface, change: (list: StopAsk[], now: number) => StopAsk[]): Promise<void> {
  for (let tries = 0; tries < TRIES; tries++) {
    const held = await versionedStore($).get(STOP_ASKS, { isVersioned: true })
    const now = Date.now()
    if ((await versionedStore($).set(STOP_ASKS, change(asksOf(held.value, now), now), { ifVersion: held.version })).isSet) return
  }
}

export async function askToStop($: EngineInterface, sessionId: string): Promise<void> {
  await editAsks($, (list, now) => [...list.filter(a => a.sessionId !== sessionId), { sessionId, until: now + STOP_ASK_MS }])
}

/** In each session's tick: whether this session was asked to end, and then ends it. A store read when nobody asked. */
export async function serveStopAsk($: EngineInterface, sessionId: string): Promise<boolean> {
  if (!asksOf(await versionedStore($).get(STOP_ASKS), Date.now()).some(a => a.sessionId === sessionId)) return false
  let isAsked = false
  await editAsks($, list => {
    isAsked = list.some(a => a.sessionId === sessionId)
    return list.filter(a => a.sessionId !== sessionId)
  })
  if (!isAsked) return false
  await $.command.run({ command: 'exit' })
  return true
}
