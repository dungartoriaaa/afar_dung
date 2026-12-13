import type { EngineInterface } from 'claude-code'

import { features } from './features'
import { withLock } from './lock'

// `$.store` with versioned reads and conditional writes on every build. 2.1.335
// keeps a version per key; before it, the version is a fingerprint of the
// value, and a conditional write compares and writes under a lock folder
// (lock.ts), so two processes editing one key still cannot lose a change.
//
// Limits of the fallback: a value that changes and changes back between a read
// and a write counts as unchanged (harmless for the lists and leases kept
// here), and a process on 2.1.335 and one on an older build writing the same
// key in the same instant do not see each other's guard.

type Condition = { ifVersion: number }
/** The store as 2.1.335 declares it, written out so this compiles against any build's declarations. */
export type VersionedStore = {
  get(key: string): Promise<unknown>
  get(key: string, options: { isVersioned: true }): Promise<{ value: unknown; version: number }>
  set(key: string, value: unknown): Promise<void>
  set(key: string, value: unknown, condition: Condition): Promise<{ isSet: boolean; version: number }>
  delete(key: string): Promise<void>
  delete(key: string, condition: Condition): Promise<{ isDeleted: boolean; version: number }>
  keys(): Promise<string[]>
}

/** 0 for a key never written, as 2.1.335 answers; otherwise a 32-bit FNV-1a of its JSON, never 0. */
export function versionOf(value: unknown): number {
  if (value === undefined) return 0
  const text = JSON.stringify(value)
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0) || 1
}

/** A key nobody writes, read only to learn whether this store keeps versions. */
const PROBE = 'compat.store.probe'

function lockName(key: string): string {
  return 'store-' + versionOf(key).toString(16)
}

/** Whether the store keeps versions itself; where it does not, each conditional write takes a lock folder (lock.ts). */
export async function hasNativeVersions($: EngineInterface): Promise<boolean> {
  const known = await features($)
  if (known.isKnown) return known.versionedStore
  // A host that cannot say its version: ask the store itself. A key never written reads
  // `{ value: undefined, version: 0 }` where reads are versioned, and plain `undefined` where not.
  const probe = await ($.store as unknown as VersionedStore).get(PROBE, { isVersioned: true })
  return typeof probe === 'object' && probe !== null && (probe as { version?: unknown }).version === 0
}

/** The store as 2.1.335 has it, whatever build runs. */
export function versionedStore($: EngineInterface): VersionedStore {
  // Each call is spelled out on `$.store` (the engine refuses a module that holds a noun of `$` in a
  // variable); the casts only say that 2.1.335 and later take the options.
  const isNative = () => hasNativeVersions($)

  async function read(key: string, options?: { isVersioned: true }) {
    if (!options) return $.store.get(key)
    if (await isNative()) return ($.store as unknown as VersionedStore).get(key, options)
    const value = await $.store.get(key)
    return { value, version: versionOf(value) }
  }

  async function write(key: string, value: unknown, condition?: Condition) {
    if (!condition) return $.store.set(key, value)
    if (await isNative()) return ($.store as unknown as VersionedStore).set(key, value, condition)
    const done = await withLock($, lockName(key), async () => {
      const version = versionOf(await $.store.get(key))
      if (version !== condition.ifVersion) return { isSet: false, version }
      await $.store.set(key, value)
      return { isSet: true, version: versionOf(await $.store.get(key)) }
    })
    return done?.value ?? { isSet: false, version: -1 }
  }

  async function remove(key: string, condition?: Condition) {
    if (!condition) return $.store.delete(key)
    if (await isNative()) return ($.store as unknown as VersionedStore).delete(key, condition)
    const done = await withLock($, lockName(key), async () => {
      const version = versionOf(await $.store.get(key))
      if (version !== condition.ifVersion) return { isDeleted: false, version }
      await $.store.delete(key)
      return { isDeleted: true, version: 0 }
    })
    return done?.value ?? { isDeleted: false, version: -1 }
  }

  return { get: read, set: write, delete: remove, keys: () => $.store.keys() } as VersionedStore
}
