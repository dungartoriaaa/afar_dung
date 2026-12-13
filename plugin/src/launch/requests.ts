import type { EngineInterface } from 'claude-code'
import { versionedStore } from '../compat/store'

// A phone's asks for a new session, remembered by request id for a while. An
// idle computer reads the relay once a minute, so a phone may give up on an
// ask and send it again with the same id; a copy (that one, or one the relay
// delivered twice) gets the first one's answer instead of a second session.

const REQUESTS = 'launch.requests'
/** How long the answer of an ask that opened a session is kept for its copies. */
export const REQUEST_KEEP_MS = 10 * 60_000
/** How long an ask being opened holds its id: longer than a launch takes, short should its process die meanwhile. */
const OPENING_MS = 2 * 60_000
/** Conditional writes tried while other asks write the same key. */
const TRIES = 8

/** What an ask opened, as its copies are answered: a session, and whether it took the prompt. */
export type Opened = { sessionId: string; hasPrompt?: true }
type Kept = { until: number; sessionId?: string; hasPrompt?: true }

function liveEntries(value: unknown, now: number): Record<string, Kept> {
  if (typeof value !== 'object' || value === null) return {}
  return Object.fromEntries(Object.entries(value as Record<string, Kept>)
    .filter(([, kept]) => typeof kept?.until === 'number' && kept.until > now))
}

async function edit($: EngineInterface, change: (entries: Record<string, Kept>, now: number) => Record<string, Kept> | undefined) {
  for (let tries = 0; tries < TRIES; tries++) {
    const held = await versionedStore($).get(REQUESTS, { isVersioned: true })
    const now = Date.now()
    const entries = change(liveEntries(held.value, now), now)
    if (!entries) return
    if ((await versionedStore($).set(REQUESTS, entries, { ifVersion: held.version })).isSet) return
  }
}

/**
 * Takes the request id for this ask. Undefined when it is new (or the store
 * would not say): the ask goes on. Otherwise an earlier copy has it: what that
 * one opened, or `{}` while it is still being opened, whose answer then goes.
 */
export async function claimRequest($: EngineInterface, requestId: string): Promise<Partial<Opened> | undefined> {
  let earlier: Partial<Opened> | undefined
  await edit($, (entries, now) => {
    const kept = entries[requestId]
    if (kept) {
      earlier = kept.sessionId ? { sessionId: kept.sessionId, ...(kept.hasPrompt && { hasPrompt: true as const }) } : {}
      return undefined
    }
    return { ...entries, [requestId]: { until: now + OPENING_MS } }
  }).catch(() => {})
  return earlier
}

/** Keeps what the ask opened for its copies; one refused or failed lets go, so the phone may ask again at once. */
export async function settleRequest($: EngineInterface, requestId: string, opened: Opened | undefined): Promise<void> {
  await edit($, (entries, now) => {
    const rest = { ...entries }
    delete rest[requestId]
    return opened ? { ...rest, [requestId]: { until: now + REQUEST_KEEP_MS, ...opened } } : rest
  }).catch(() => {})
}
