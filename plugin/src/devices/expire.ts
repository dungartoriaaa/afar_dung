import type { EngineInterface } from 'claude-code'

import type { Identity } from '../contracts/identity'
import type { RelayClient } from '../contracts/relay'
import type { PushDevice } from '../push/subscriptions'
import { revokePhones } from './revoke'
import { versionedStore } from '../compat/store'

/** ux.md Flow 4: a phone that has not connected for this long is removed. */
export const IDLE_MS = 30 * 24 * 60 * 60 * 1000
/** Phones removed for idleness whose names the Devices tab has not shown yet. */
const UNSHOWN = 'devices.expiredUnshown'

type Removed = { deviceId: string; label: string }

/** A phone's last use: its last ping, or the day it was added if it never connected. */
export function idlePhones(devices: PushDevice[], now: number): PushDevice[] {
  return devices.filter(d => now - (d.lastPing ?? d.addedAt) >= IDLE_MS)
}

export function expiredText(labels: string[]): string {
  return labels.length === 1
    ? `${labels[0]} was removed after 30 days without use.`
    : `${labels.length} phones were removed after 30 days without use: ${labels.join(', ')}.`
}

/**
 * Removes the phones that have not connected for 30 days, the same way a
 * revoke does, and keeps their names for the next Devices tab to show.
 * Returns the names removed.
 */
export async function expireIdlePhones($: EngineInterface, identity: Identity, relay: RelayClient, now = Date.now()) {
  const idle = idlePhones((await identity.devices()) as PushDevice[], now)
  if (!idle.length) return []
  await revokePhones($, identity, relay, idle.map(d => d.deviceId))
  const removed = idle.map(d => ({ deviceId: d.deviceId, label: d.label }))
  for (;;) {
    const held = await versionedStore($).get(UNSHOWN, { isVersioned: true })
    const earlier = (held.value ?? []) as Removed[]
    // Two terminals starting together may both remove the same phone.
    const next = [...earlier, ...removed.filter(r => !earlier.some(e => e.deviceId === r.deviceId))]
    if ((await versionedStore($).set(UNSHOWN, next, { ifVersion: held.version })).isSet) return removed.map(r => r.label)
  }
}

/**
 * A phone back after 30 days or more without use is removed before it may act
 * again. The sweep at session start alone is not enough: the next session reads
 * the phone's queued ping first, and that ping would make it look fresh. True
 * when this phone was removed (other idle phones go with it).
 */
export async function expireIfIdle($: EngineInterface, identity: Identity, relay: () => RelayClient,
  deviceId: string, pairing: string, now = Date.now()): Promise<boolean> {
  const device = ((await identity.devices()) as PushDevice[]).find(d => d.deviceId === deviceId && d.ticketId === pairing)
  if (!device || !idlePhones([device], now).length) return false
  await expireIdlePhones($, identity, relay(), now)
  return true
}

/** The line for phones removed since the Devices tab last opened, taken once. */
export async function takeExpiredLine($: EngineInterface): Promise<string | undefined> {
  for (;;) {
    const held = await versionedStore($).get(UNSHOWN, { isVersioned: true })
    const removed = (held.value ?? []) as Removed[]
    if (!removed.length) return undefined
    if ((await versionedStore($).delete(UNSHOWN, { ifVersion: held.version })).isDeleted) return expiredText(removed.map(r => r.label))
  }
}
