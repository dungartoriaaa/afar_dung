// This computer's long-lived keys and the phones it trusts. The logic worker
// implements it on `$.store` (task T05); the private key never leaves it.

import type { PrivateKeyRef } from '../vendor/deps.js'

// The hooks environment has no WebCrypto beyond digest, so the key handle is
// the protocol backend's own opaque type, not a CryptoKey (task T06).
export type { PrivateKeyRef }

export type MachineKeys = {
  publicKey: string
  privateKey: PrivateKeyRef
}

export type DeviceRecord = {
  deviceId: string
  label: string
  publicKey: string
  addedAt: number
  /** Kept so the pair key can be derived again after a restart. */
  ticketId: string
  ticketSecret: string
  /** Paired by opening a pairing link, with no code typed here (docs/server.md). */
  byLink?: true
}

export interface Identity {
  machineKeys(): Promise<MachineKeys>
  /** The name phones show for this computer, such as "DEV-LAPTOP". */
  computerName(): Promise<string>
  devices(): Promise<DeviceRecord[]>
  addDevice(device: DeviceRecord): Promise<void>
  removeDevice(deviceId: string): Promise<void>
}
