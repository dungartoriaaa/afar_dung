import type { EngineInterface } from 'claude-code'
import type { DeviceRecord } from '../contracts/identity'
import { b64urlDecode, p256, type Message } from '../vendor/deps.js'
import { versionedStore } from '../compat/store'
import { isConnected } from '../devices/presence'

type Subscribe = Extract<Message, { type: 'push.subscribe' }>
export type PushKind = 'decision' | 'done' | 'error' | 'usage'
type Subscription = Omit<Subscribe, 'v' | 'type'> & { id: string }
export type PushDevice = DeviceRecord & { lastPing?: number; subscription?: Subscription }

// Keep both fields on T05's pairing record. Revocation and replacement then
// erase the endpoint, keys and presence in the same conditional store write.
async function edit($: EngineInterface, id: string, pairing: string, update: (d: PushDevice) => boolean) {
  for (;;) {
    const held = await versionedStore($).get('identity.devices', { isVersioned: true })
    const devices = (held.value ?? []) as PushDevice[]
    const device = devices.find(d => d.deviceId === id && d.ticketId === pairing)
    if (!device || !update(device)) return
    if ((await versionedStore($).set('identity.devices', devices, { ifVersion: held.version })).isSet) return
  }
}

export function recordPing($: EngineInterface, id: string, pairing: string) {
  return edit($, id, pairing, d => { d.lastPing = Date.now(); return true })
}

// The push services browsers subscribe through: Chrome and Android, Safari,
// Firefox, Edge. A paired phone may only name one of these, so it can never make
// the computer post to another host (an internal address, say).
const PUSH_HOSTS = ['fcm.googleapis.com', 'push.apple.com', 'push.services.mozilla.com', 'notify.windows.com']

export function isPushService(host: string): boolean {
  return PUSH_HOSTS.some(known => host === known || host.endsWith('.' + known))
}

export function subscribe($: EngineInterface, id: string, pairing: string, m: Subscribe) {
  try {
    const url = new URL(m.endpoint)
    if (url.protocol !== 'https:' || !isPushService(url.hostname) || url.port || url.username || url.password || url.hash ||
        !p256.utils.isValidPublicKey(b64urlDecode(m.p256dh), false) || b64urlDecode(m.auth).length !== 16 ||
        m.kinds.some(k => !['decision', 'done', 'error', 'usage'].includes(k))) return
  } catch { return }
  const sub = { endpoint: m.endpoint, p256dh: m.p256dh, auth: m.auth, kinds: m.kinds, id: crypto.randomUUID() }
  return edit($, id, pairing, d => { d.subscription = sub; return true })
}

export function unsubscribe($: EngineInterface, id: string, pairing: string, expected?: string) {
  return edit($, id, pairing, d => {
    if (!d.subscription || (expected !== undefined && expected !== d.subscription.id)) return false
    delete d.subscription
    return true
  })
}

export function eligible(device: PushDevice, kind: PushKind) {
  return !isConnected(device.lastPing, Date.now()) && device.subscription?.kinds.includes(kind)
}
