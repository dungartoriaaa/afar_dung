import type { EngineInterface } from 'claude-code'
import type { DeviceRecord, Identity } from '../contracts/identity'
import { idlePhones } from '../devices/expire'
import type { PushDevice } from '../push/subscriptions'
import { derivePairing, ReplayGuard, SequenceSource, type PairKey, type ReplayState } from '../vendor/deps.js'
import { versionedStore } from '../compat/store'

export function samePair(a: DeviceRecord, b: DeviceRecord) {
  return a.deviceId === b.deviceId && a.publicKey === b.publicKey &&
    a.ticketId === b.ticketId && a.ticketSecret === b.ticketSecret
}

// Each writer leases its own sequence blocks. The session shares only derived
// keys so a permission request can send while a stream POST is still in flight.
export function deviceKeyCache() {
  const cache = new Map<string, { record: DeviceRecord; key: Promise<PairKey> }>()
  let machine: ReturnType<Identity['machineKeys']> | undefined
  async function derive(record: DeviceRecord, identity: Identity) {
    machine ??= identity.machineKeys().catch(error => { machine = undefined; throw error })
    const keys = await machine
    return (await derivePairing({
      role: 'computer', ownPrivateKey: keys.privateKey, ownPublicKey: keys.publicKey, peerPublicKey: record.publicKey,
      ticketId: record.ticketId, ticketSecret: record.ticketSecret,
    })).key
  }
  return {
    get(record: DeviceRecord, identity: Identity) {
      const found = cache.get(record.deviceId)
      if (found && samePair(found.record, record)) return found.key
      const key = derive(record, identity)
      cache.set(record.deviceId, { record, key })
      void key.catch(() => { if (cache.get(record.deviceId)?.key === key) cache.delete(record.deviceId) })
      return key
    },
    prune(devices: DeviceRecord[]) {
      for (const [id, entry] of cache) {
        if (!devices.some(d => samePair(d, entry.record))) cache.delete(id)
      }
    },
  }
}

export function mirrorPeers($: EngineInterface, identity: Identity, keys: ReturnType<typeof deviceKeyCache>) {
  type Peer = { record: DeviceRecord; key: Promise<PairKey>; seq: SequenceSource }
  const peers = new Map<string, Peer>()
  async function lease() {
    for (;;) {
      const held = await versionedStore($).get('mirror.sequence', { isVersioned: true })
      const block = held.value ?? 0
      if (typeof block !== 'number' || !Number.isSafeInteger(block) || block < 0) throw Error('invalid sequence counter')
      if ((await versionedStore($).set('mirror.sequence', block + 1, { ifVersion: held.version })).isSet) return block
    }
  }
  // One source for every phone: each phone sees this writer's numbers rise, with gaps, which its
  // ReplayGuard takes. One per phone would write the shared counter every minute for each phone in
  // each session (docs/architecture.md, How many devices).
  const sequence = new SequenceSource(lease)
  /** The paired phones as last read, for what must not wait on the engine (a ping's answer). */
  let known: DeviceRecord[] = []
  return {
    known: () => known,
    async devices() {
      const devices = await identity.devices()
      known = devices
      keys.prune(devices)
      for (const [id, peer] of peers) {
        if (!devices.some(record => samePair(record, peer.record))) peers.delete(id)
      }
      return devices
    },
    /**
     * The phones to send to and push to: all paired ones but those unused for
     * 30 days, which stop getting anything at once, before a sweep removes them.
     */
    async recipients() {
      const devices = (await this.devices()) as PushDevice[]
      const idle = idlePhones(devices, Date.now())
      return idle.length ? devices.filter(d => !idle.includes(d)) : devices
    },
    peer(record: DeviceRecord) {
      const found = peers.get(record.deviceId)
      if (found && samePair(record, found.record)) return found
      const value = { record, key: keys.get(record, identity), seq: sequence }
      peers.set(record.deviceId, value)
      void value.key.catch(() => { if (peers.get(record.deviceId) === value) peers.delete(record.deviceId) })
      return value
    },
    /** Takes `seq` once, on every relay and the direct link alike: the guard is per phone, not per relay. */
    async claim(record: DeviceRecord, seq: number) {
      const key = 'mirror.replay.' + record.deviceId + '.' + record.ticketId
      for (;;) {
        const held = await versionedStore($).get(key, { isVersioned: true })
        const state = held.value as (ReplayState & { pendingUntil?: number }) | undefined
        // A successor may receive the same unacked page while the old hub is
        // still handing off. Leave it at the relay until that outcome is known.
        if (state?.pendingUntil && state.pendingUntil > Date.now()) throw Error('mirror delivery pending')
        const guard = new ReplayGuard(state)
        const prior = guard.state()
        if (!guard.accept(seq)) return undefined
        const next = guard.state()
        const claimed = await versionedStore($).set(key, { ...next, pendingUntil: Date.now() + 60_000 }, { ifVersion: held.version })
        if (!claimed.isSet) continue
        return async (delivered: boolean) => {
          // An ambiguous or interrupted host action remains consumed. Only an
          // explicit pre-delivery failure rolls the sequence back for retry.
          await versionedStore($).set(key, delivered ? next : prior, { ifVersion: claimed.version })
        }
      }
    },
  }
}
