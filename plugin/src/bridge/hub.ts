import type { EngineInterface } from 'claude-code'

import { relayBase } from './http'
import { hasNativeVersions, versionedStore } from '../compat/store'
import { BUILD_ID, installedBuild } from '../build'

/** `build`: the holder's code (build.ts); absent in a lease an older Afar wrote. */
type Lease = { owner: string; kind: 'mirror' | 'pair'; until: number; retryAt: number; build?: string }

// One hooks module instance per Claude process. The pane can open before its
// mirror's first scheduled tick, even when this is the first phone ever paired.
const installed = new Map<string, number>()
export function enableMirrorReader(base: string) {
  installed.set(base, (installed.get(base) ?? 0) + 1)
  return () => {
    const count = installed.get(base) ?? 0
    if (count <= 1) installed.delete(base)
    else installed.set(base, count - 1)
  }
}
export const usesMirrorReader = (base: string) => installed.has(base)

/**
 * Before 2.1.335 each conditional write starts two commands (compat/lock.ts),
 * so there a lease lasts at least this long and its holder writes it again only
 * when three polls or less of it are left, not on every poll. The cost: a
 * holder that dies without letting go is taken over up to this long after its
 * last write, instead of three polls after it.
 */
const LOCKED_LEASE_MS = 30_000

/**
 * The pairing reader uses this same lease when it runs without the mirror.
 *
 * A session on the code the plugin folder holds takes the mirror lease from
 * one on older code at once, without waiting for it to run out: the older hub
 * finds another holder at its next renewal and stops serving (its direct links
 * and sockets close, and phones reconnect to the new hub), and each message's
 * claim (bridge/device-keys.ts) keeps one the two read together from being
 * handled twice. `build`: this process's code (build.ts).
 */
export function hubLease($: EngineInterface, base: string, owner: string, kind: Lease['kind'], build: string = BUILD_ID) {
  const key = 'relay.hub.' + base
  const get = () => versionedStore($).get(key, { isVersioned: true })
  /** The lease as this process last wrote or read it: held() answers from it with no engine call. */
  let seen: Lease | undefined
  /**
   * This process runs older code than the folder holds: a newer session may
   * take its lease before it runs out, so held() always asks the store.
   */
  let isOld = false
  /** Whether a mirror lease `previous` holds may be taken now: it runs older code than this process, which runs the folder's. */
  async function outdates(previous: Lease) {
    if (kind !== 'mirror' || previous.kind !== 'mirror' || previous.build === build) return false
    return (await installedBuild($)) === build
  }
  async function renew(interval: number, backoff = 0) {
    const margin = 3 * interval
    const isLocked = !(await hasNativeVersions($))
    const installed = await installedBuild($)
    isOld = installed !== undefined && installed !== build
    for (;;) {
      const held = await get()
      const previous = held.value as Lease | undefined
      const now = Date.now()
      if (previous && previous.owner !== owner && previous.until > now &&
          !(kind === 'mirror' && previous.kind === 'pair') && !(await outdates(previous))) return (seen = undefined)
      // Ours for longer than the margin, with no new backoff to keep: writing it again changes nothing yet.
      if (isLocked && previous?.owner === owner && previous.kind === kind && previous.retryAt >= backoff &&
          previous.build === build && previous.until - now > margin) return (seen = previous)
      const retryAt = Math.max(previous?.retryAt ?? 0, backoff)
      const until = now + (isLocked ? Math.max(margin, LOCKED_LEASE_MS) : margin)
      const lease: Lease = { owner, kind, retryAt, until, build }
      if ((await versionedStore($).set(key, lease, { ifVersion: held.version })).isSet) return (seen = lease)
    }
  }
  return {
    renew,
    async current() {
      const lease = await versionedStore($).get(key) as Lease | undefined
      seen = lease?.owner === owner ? lease : undefined
      return lease?.owner === owner && lease.until > Date.now()
    },
    /**
     * Held by this process as it last saw: no other can take a mirror lease
     * before it runs out, so this is true only while current() would be. A
     * pairing reader's lease can be taken over sooner: it always asks the store.
     */
    held: () => kind === 'mirror' && !isOld && seen !== undefined && seen.until > Date.now(),
    async release() {
      seen = undefined
      const held = await get()
      const lease = held.value as Lease | undefined
      if (lease?.owner === owner) await versionedStore($).delete(key, { ifVersion: held.version })
    },
  }
}

/**
 * The doorbell: when a permission hook's long poll (the decision's wake-up)
 * last saw mail for the computer. With every phone closed the hub polls at its
 * slow pace while a decision waits; a phone opening Afar or answering rings
 * this, and the hub polls at its next tick instead.
 */
const bell = (relayUrl: string) => 'relay.bell.' + relayBase(relayUrl)

export async function ringBell($: EngineInterface, relayUrl: string) {
  await versionedStore($).set(bell(relayUrl), Date.now())
}

/** When the bell last rang, 0 if never. */
export async function bellRang($: EngineInterface, relayUrl: string): Promise<number> {
  const at = await versionedStore($).get(bell(relayUrl))
  return typeof at === 'number' ? at : 0
}

type Interest = { ticket: string; until: number }[]

export async function hasPairingInterest($: EngineInterface, relayUrl: string) {
  const value = await versionedStore($).get('relay.pairing.' + relayBase(relayUrl)) as Interest | undefined
  return value?.some(w => w.until > Date.now()) ?? false
}

/** Whether a code or link is open on any relay, or a phone paired there moments ago (register.tsx) is still connecting. */
export async function isAnyPairing($: EngineInterface): Promise<boolean> {
  const keys = (await $.store.keys()).filter(key => key.startsWith('relay.pairing.'))
  const values = await Promise.all(keys.map(key => versionedStore($).get(key) as Promise<Interest | undefined>))
  return values.some(value => Array.isArray(value) && value.some(w => w.until > Date.now()))
}

export async function pairingInterest($: EngineInterface, base: string, ticket: string, expiresAt?: number) {
  const key = 'relay.pairing.' + base
  for (;;) {
    const held = await versionedStore($).get(key, { isVersioned: true })
    const previous = (held.value ?? []) as Interest
    if (!expiresAt && !previous.some(w => w.ticket === ticket)) return
    const live = previous.filter(w => w.until > Date.now() && w.ticket !== ticket)
    if (expiresAt) live.push({ ticket, until: expiresAt })
    if ((await versionedStore($).set(key, live, { ifVersion: held.version })).isSet) return
  }
}
