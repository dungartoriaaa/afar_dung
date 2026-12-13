import type { EngineInterface } from 'claude-code'
import { clock, LABELS } from './usage'
import { versionedStore } from '../compat/store'

/** Sessions that stopped on a full plan window, by the time it resets; one push tells them all. */
const KEY = 'push.limitReset.'
/** Pushed this long after the reset, so the window has really opened again. */
export const RESET_GRACE_MS = 30_000

export type LimitStop = { kind: string; resetsAt: number }
type Stopped = { sessions: { sessionId: string }[]; told?: boolean }

/**
 * The full plan window a turn that died on a rate limit stopped on, with when
 * it resets: the latest of the full ones, since the session can go on only
 * when all have. Undefined when none is full (a passing rate limit).
 */
export async function fullWindow($: EngineInterface): Promise<LimitStop | undefined> {
  let limits: { kind: string; percentUsed: number; resetsAt?: string }[]
  try { limits = (await $.session.usage()).rateLimits } catch { return undefined }
  let stop: LimitStop | undefined
  for (const limit of limits) {
    const resetsAt = limit.resetsAt ? Date.parse(limit.resetsAt) : NaN
    if (limit.percentUsed < 100 || !Number.isFinite(resetsAt) || !/^[a-z_]+$/.test(limit.kind)) continue
    if (!stop || resetsAt > stop.resetsAt) stop = { kind: limit.kind, resetsAt }
  }
  return stop
}

/** Adds the session to those its window's reset will tell about. */
export async function rememberStop($: EngineInterface, stop: LimitStop, sessionId: string) {
  for (;;) {
    const held = await versionedStore($).get(KEY + stop.resetsAt, { isVersioned: true })
    const stopped = (held.value as Stopped | undefined) ?? { sessions: [] }
    if (stopped.sessions.some(s => s.sessionId === sessionId)) return
    const next: Stopped = { ...stopped, sessions: [...stopped.sessions, { sessionId }].slice(-20) }
    if ((await versionedStore($).set(KEY + stop.resetsAt, next, { ifVersion: held.version })).isSet) return
  }
}

/**
 * Takes a session that was hidden or closed back out of its window's reset
 * push; the entry goes once no session is left in it.
 */
export async function forgetStop($: EngineInterface, stop: LimitStop, sessionId: string) {
  for (;;) {
    const held = await versionedStore($).get(KEY + stop.resetsAt, { isVersioned: true })
    const stopped = held.value as Stopped | undefined
    if (!stopped || stopped.told || !stopped.sessions.some(s => s.sessionId === sessionId)) return
    const sessions = stopped.sessions.filter(s => s.sessionId !== sessionId)
    const isDone = sessions.length
      ? (await versionedStore($).set(KEY + stop.resetsAt, { ...stopped, sessions }, { ifVersion: held.version })).isSet
      : (await versionedStore($).delete(KEY + stop.resetsAt, { ifVersion: held.version })).isDeleted
    if (isDone) return
  }
}

/**
 * The line the reset push says, once for all terminals: only the one that
 * claims the entry gets it. Undefined when another terminal already told.
 */
export async function resetLine($: EngineInterface, stop: LimitStop): Promise<string | undefined> {
  for (;;) {
    const held = await versionedStore($).get(KEY + stop.resetsAt, { isVersioned: true })
    const stopped = held.value as Stopped | undefined
    if (!stopped || stopped.told || !stopped.sessions.length) return undefined
    if ((await versionedStore($).set(KEY + stop.resetsAt, { ...stopped, told: true }, { ifVersion: held.version })).isSet) {
      // Told: nothing is left to keep, and a terminal reading after this finds nothing to tell.
      await versionedStore($).delete(KEY + stop.resetsAt).catch(() => {})
      const label = LABELS[stop.kind] ?? 'Usage limit'
      // A count, never titles: usage lines reach the lock screen even with previews off.
      const count = stopped.sessions.length
      const who = count === 1 ? 'A session' : `${count} sessions`
      return `${label} reset${clock(stop.resetsAt) ? ' at ' + clock(stop.resetsAt) : ''}. ${who} stopped on it; continue from your phone.`
    }
  }
}
