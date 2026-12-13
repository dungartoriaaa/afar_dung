import type { EngineInterface } from 'claude-code'
import { samePair, type mirrorPeers } from '../bridge/device-keys'
import { b64urlDecode, b64urlEncode, seal } from '../vendor/deps.js'
import { encryptPush, OVERHEAD } from './encryption'
import { eligible, unsubscribe, type PushDevice, type PushKind } from './subscriptions'
import { authorization, vapidKey } from './vapid'
import { fetchCompat } from '../compat/http'

type Peers = ReturnType<typeof mirrorPeers>
export type PushNote = { sessionId: string; kind: PushKind; title: string; text: string }
type Note = PushNote
const utf8 = new TextEncoder()
/**
 * How long Apple's or Google's push service keeps a note for a phone that is
 * off or out of reach. A decision keeps its session waiting, so its note waits
 * a day (the relay keeps the decision itself a week); the rest are news of the hour.
 */
const ttl = (kind: PushKind) => kind === 'decision' ? 86_400 : 3600

function prefix(value: string, count: number) {
  return Array.from(value.slice(0, count * 2)).slice(0, count).join('')
}

function shorter(value: string) {
  return prefix(value, Math.floor(Array.from(value).length / 2))
}

function retryDelay(value?: string) {
  if (!value) return 1000
  const ms = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now()
  return Number.isNaN(ms) ? 1000 : Math.max(0, ms)
}

export function pushSender($: EngineInterface, peers: Peers, roomId: () => Promise<string>) {
  function debug() {
    try { $.ui.log('Afar: push delivery failed', { to: 'debug' }) } catch { /* The host may already have closed. */ }
  }
  const newest = new Map<string, object>()

  async function deliver(device: PushDevice, note: Note, topic: string, current: () => boolean) {
    const sub = device.subscription
    if (!sub || !eligible(device, note.kind)) return
    const peer = peers.peer(device)
    const [room, key, vapid] = await Promise.all([roomId(), peer.key, vapidKey($)])
    const payload = { v: 1, type: 'push.note', ...note, title: prefix(note.title, 4000), text: prefix(note.text, 200) }
    for (let attempt = 0; attempt < 2; attempt++) {
      const seq = await peer.seq.next()
      let plaintext: Uint8Array
      for (;;) {
        const envelope = await seal({ room, key, from: 'computer', to: device.deviceId, seq, payload })
        plaintext = utf8.encode(JSON.stringify(envelope))
        if (plaintext.length + OVERHEAD < 4000) break
        if (payload.text) payload.text = shorter(payload.text)
        else if (payload.title) payload.title = shorter(payload.title)
        else throw Error('Push envelope exceeds byte limit')
      }
      const body = encryptPush(plaintext, b64urlDecode(sub.p256dh), b64urlDecode(sub.auth))
      const headers = { 'Content-Type': 'application/octet-stream', 'Content-Encoding': 'aes128gcm',
        TTL: String(ttl(note.kind)), Urgency: note.kind === 'decision' ? 'high' : 'normal', Topic: topic,
        Authorization: authorization(vapid, sub.endpoint) }
      // Recheck immediately before each POST, including after slow key derivation
      // or a Retry-After during which the device may have come back or unpaired.
      const live: PushDevice | undefined = (await peers.devices()).find(d => samePair(d, device))
      if (!current() || !live || live.subscription?.id !== sub.id || !eligible(live, note.kind)) return
      const response = await fetchCompat($, sub.endpoint, { method: 'POST', redirect: 'manual', headers,
        body: { base64: btoa(String.fromCharCode(...body)) } })
      if (response.status === 201 || response.status === 202) return
      if (response.status === 404 || response.status === 410) {
        await unsubscribe($, device.deviceId, device.ticketId, sub.id)
        return
      }
      if (attempt === 0 && response.status === 413) {
        if (payload.text) payload.text = shorter(payload.text)
        else payload.title = shorter(payload.title)
      } else if (attempt === 0 && (response.status === 429 || (response.status >= 500 && response.status <= 599))) {
        const delay = retryDelay(response.headers['retry-after'])
        if (!Number.isSafeInteger(delay)) { debug(); return }
        // Host timers use signed 32-bit intervals. A longer Retry-After
        // must not overflow to an immediate POST.
        let remaining = delay
        while (remaining > 0 && current()) {
          const interval = Math.min(remaining, 0x7fffffff)
          await $.clock.sleep(interval)
          remaining -= interval
        }
        if (!current()) return
      } else { debug(); return }
    }
  }

  // Each sender belongs to one session. A newer note of the same kind
  // supersedes a previous note that is still preparing or waiting to retry.
  async function send(note: Note) {
    const token = {}
    newest.set(note.kind, token)
    const current = () => newest.get(note.kind) === token
    try {
      const devices: PushDevice[] = await peers.recipients()
      if (!devices.some(d => eligible(d, note.kind))) return
      const digest = await crypto.subtle.digest('SHA-256', utf8.encode(JSON.stringify([note.sessionId, note.kind])))
      const topic = b64urlEncode(new Uint8Array(digest)).slice(0, 32)
      await Promise.all(devices.map(d => deliver(d, note, topic, current).catch(debug)))
    } catch { debug() }
    finally { if (current()) newest.delete(note.kind) }
  }

  return { send, schedule(note: Note) {
    try { $.clock.after(0, () => { void send(note) }) } catch { debug() }
  } }
}
