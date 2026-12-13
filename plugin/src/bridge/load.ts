import type { EngineInterface } from 'claude-code'

import { versionedStore } from '../compat/store'
import { relayBase } from './http'

// How full the relay's day is, as its poll answers say (relay/src/load.ts):
// `load` for the whole relay, `share` for this computer's part of it. Every
// allowance starts again at 00:00 UTC.

export type LoadLevel = 'ok' | 'busy' | 'full'
/**
 * The relay's day as this computer last heard it. `shed`: live thread rows to
 * open phones pause (the relay is near its day, or this computer used its
 * share); session states, decisions and answers to a phone's own asks still go.
 */
export type RelayLoad = {
  level: LoadLevel; shed: boolean; day: number
  /** The two levels `level` is the higher of: the relay's whole day, and this computer's share of it. */
  relay?: LoadLevel; share?: LoadLevel
}

const DAY_MS = 86_400_000
const RANK: Record<LoadLevel, number> = { ok: 0, busy: 1, full: 2 }
const key = (relayUrl: string) => 'relay.load.' + relayBase(relayUrl)
const levelOf = (value: unknown): LoadLevel | undefined =>
  value === 'ok' || value === 'busy' || value === 'full' ? value : undefined
const today = (now: number) => Math.floor(now / DAY_MS)

/** The load in a poll answer; undefined from a relay that reports none (one older than this). */
export function answeredLoad(page: { load?: unknown; share?: unknown }, now = Date.now()): RelayLoad | undefined {
  const relay = levelOf(page.load)
  const share = levelOf(page.share)
  if (!relay && !share) return undefined
  const whole = relay ?? 'ok'
  const own = share ?? 'ok'
  return { level: RANK[whole] >= RANK[own] ? whole : own, shed: whole !== 'ok' || own === 'full', day: today(now), relay: whole, share: own }
}

/** The relay's load today as last heard; fine once the day it was heard on is over. */
export async function relayLoad($: EngineInterface, relayUrl: string, now = Date.now()): Promise<RelayLoad> {
  const kept = await versionedStore($).get(key(relayUrl)) as RelayLoad | undefined
  return kept?.day === today(now) ? kept : { level: 'ok', shed: false, day: today(now) }
}

/** Keeps what the relay said for every session here; true when that changes what they show or send. */
export async function keepLoad($: EngineInterface, relayUrl: string, load: RelayLoad): Promise<boolean> {
  const previous = await relayLoad($, relayUrl, load.day * DAY_MS)
  const isChanged = previous.level !== load.level || previous.shed !== load.shed
  if (isChanged || previous.relay !== load.relay || previous.share !== load.share) await versionedStore($).set(key(relayUrl), load)
  return isChanged
}
