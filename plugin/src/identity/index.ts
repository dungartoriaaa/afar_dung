import type { EngineInterface } from 'claude-code'

import type { DeviceRecord, Identity, MachineKeys } from '../contracts/identity'
import {
  exportPrivateKeyJwk, exportPublicKey, generateKeyPair, importPrivateKeyJwk,
  type PrivateKeyJwk,
} from '../vendor/deps.js'
import { versionedStore } from '../compat/store'
import { separateProfile } from '../accounts/roots'

const MACHINE = 'identity.machine'
const DEVICES = 'identity.devices'
type StoredMachine = { privateKey: PrivateKeyJwk; publicKey: string }

async function machineKeys($: EngineInterface): Promise<MachineKeys> {
  for (;;) {
    const held = await versionedStore($).get(MACHINE, { isVersioned: true })
    if (held.value !== undefined) {
      const machine = held.value as StoredMachine
      return { publicKey: machine.publicKey, privateKey: await importPrivateKeyJwk(machine.privateKey, true) }
    }
    const keys = await generateKeyPair({ extractable: true })
    const publicKey = await exportPublicKey(keys.publicKey)
    const machine: StoredMachine = { publicKey, privateKey: await exportPrivateKeyJwk(keys.privateKey) }
    if ((await versionedStore($).set(MACHINE, machine, { ifVersion: held.version })).isSet) {
      return { publicKey, privateKey: keys.privateKey }
    }
  }
}

/** Whether a phone was ever paired here: the list is kept, empty, once the last one is removed. */
export async function hasEverPaired($: EngineInterface): Promise<boolean> {
  return (await versionedStore($).get(DEVICES)) !== undefined
}

/**
 * A separate profile's computer name, `HOST (profile)`, no longer in the pairing link than a plain host name (24
 * characters): the space and brackets take four more there, and a longer link would draw a larger QR code.
 */
export function profileComputerName(host: string, profile: string): string {
  const label = profile.slice(0, 12)
  return `${host.slice(0, Math.max(4, 17 - label.length)).replace(/[-_.]+$/, '')} (${label})`
}

async function hostName($: EngineInterface): Promise<string> {
  try {
    const { stdout, exitCode } = await $.process.run(['hostname'])
    if (exitCode === 0 && stdout.trim()) return stdout.trim().toUpperCase().slice(0, 24)
  } catch { /* A host may refuse process.run. */ }
  return 'This computer'
}

export function createIdentity($: EngineInterface): Identity {
  async function editDevices(edit: (devices: DeviceRecord[]) => DeviceRecord[]) {
    for (;;) {
      const held = await versionedStore($).get(DEVICES, { isVersioned: true })
      const devices = edit((held.value ?? []) as DeviceRecord[])
      if ((await versionedStore($).set(DEVICES, devices, { ifVersion: held.version })).isSet) return
    }
  }
  return {
    machineKeys: () => machineKeys($),
    async computerName() {
      const host = await hostName($)
      // A profile with Afar data of its own is a computer apart: its name tells the two apart on the phones.
      const profile = await separateProfile($).catch(() => undefined)
      return profile ? profileComputerName(host, profile) : host
    },
    devices: async () => (await versionedStore($).get(DEVICES) ?? []) as DeviceRecord[],
    addDevice: device => editDevices(list => [...list.filter(d => d.deviceId !== device.deviceId), device]),
    removeDevice: id => editDevices(list => list.filter(d => d.deviceId !== id)),
  }
}
