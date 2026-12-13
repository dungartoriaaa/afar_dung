import type { EngineInterface, HttpInit } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { createIdentity } from '../src/identity/index'
import { sessionCommands } from '../src/mirror/commands'
import { phoneControls } from '../src/mirror/controls'
import { createTransport } from '../src/mirror/transport'
import { eligible, isPushService, type PushDevice } from '../src/push/subscriptions'
import { vapidKey } from '../src/push/vapid'
import { rememberPlan } from '../src/push/usage'
import { b64urlDecode, b64urlEncode, createTicket, derivePairing, exportPublicKey, generateKeyPair,
  open, p256, parseMessage, type Envelope, type Message } from '../src/vendor/deps.js'
import { localStore } from './mirror-store'
import { decryptRecord } from './push-receiver'

declare const setTimeout: (run: () => void, ms: number) => unknown
/** One turn of the event loop, for the engine's crypto and what a receive left running. */
const turn = () => new Promise<void>(resolve => { setTimeout(resolve, 0) })

const relay = 'https://relay.example'
const room = '0123456789abcdef0123456789abcdef'
const note = { sessionId: 'session', kind: 'decision', title: 'Session title', text: '🔐'.repeat(250) } as const
const decoder = new TextDecoder()

function fixture() {
  const store = localStore()
  const sent: { url: string; init: HttpInit }[] = []
  const waits: number[] = [], logs: string[] = []
  const replies: { device: string; message: Message }[] = []
  const timers: (() => void)[] = []
  let respond = async () => ({ status: 201, headers: {} as Record<string, string> })
  let sleep = async () => {}
  const host = { store, http: { fetch: async (url: string, init: HttpInit) => {
    sent.push({ url, init }); return respond()
  } }, ui: { log: (message: string, opts: { to: string }) => { logs.push(opts.to + ' ' + message) } },
  clock: { sleep: async (ms: number) => { waits.push(ms); await sleep() },
    after: (_ms: number, callback: () => void) => { timers.push(callback); return { cancel() {} } } },
  } as unknown as EngineInterface
  const identity = createIdentity(host)
  const transport = createTransport(host, identity, relay)
  const commands = sessionCommands(host, identity, 'hub', {
    summary: () => ({ sessionId: 'hub', title: '', status: 'idle' }), turn: () => undefined, ended: () => false,
    active() {}, ping() {}, answer() {}, send: (message, device) => { replies.push({ message, device: device ?? '' }) },
    controls: phoneControls(host), mode: () => undefined, setMode() {}, expireIfIdle: async () => false,
  })
  async function pair(id = 'phone', kinds = ['decision', 'done', 'error', 'usage']) {
    await store.set('relay.room.' + relay, { room, token: 'fixture' })
    const phone = await generateKeyPair(), publicKey = await exportPublicKey(phone.publicKey)
    const machine = await identity.machineKeys()
    const ticket = await createTicket({ relay, room, machinePublicKey: machine.publicKey })
    await identity.addDevice({ deviceId: id, ticketId: ticket.ticketId, ticketSecret: ticket.secret,
      addedAt: Date.now(), publicKey, label: id })
    const { key } = await derivePairing({ role: 'device', ownPrivateKey: phone.privateKey, ownPublicKey: publicKey,
      peerPublicKey: machine.publicKey, ticketSecret: ticket.secret, ticketId: ticket.ticketId })
    const secret = p256.utils.randomSecretKey(), auth = crypto.getRandomValues(new Uint8Array(16))
    const subscription = { v: 1, type: 'push.subscribe', endpoint: 'https://fcm.googleapis.com/fcm/send/' + id,
      p256dh: b64urlEncode(p256.getPublicKey(secret, false)), auth: b64urlEncode(auth), kinds } as const
    // A ping's answer after its list (the push key, the plan meter) is sent apart from the mail: let it go too.
    const receive = async (m: Message) => {
      await commands.receive(id, m, ticket.ticketId)
      for (let i = 0; i < 5; i++) await turn()
    }
    await receive(subscription)
    return { id, receive, subscription, read: async (i: number) => {
      const body = sent[i]!.init.body
      if (!body || typeof body === 'string') throw Error('Expected a binary POST')
      const bytes = Uint8Array.from(atob(body.base64), c => c.charCodeAt(0))
      expect(bytes.length < 4000).toBe(true)
      const envelope: Envelope = JSON.parse(decoder.decode(decryptRecord(bytes, secret, auth)))
      expect(envelope.room).toBe(room)
      const m = parseMessage(await open({ key, envelope, expectedFrom: 'computer', self: id }))
      if (!m.ok || m.message.type !== 'push.note') throw Error('Expected sealed note')
      return { payload: m.message, seq: envelope.seq }
    } }
  }
  return { host, identity, transport, sent, waits, logs, replies, pair, timers,
    respond: (fn: typeof respond) => { respond = fn }, sleep: (fn: typeof sleep) => { sleep = fn } }
}

test('hub ping targets its sender; another session sees device presence, subscriptions and revocation', async () => {
  const f = fixture(), visible = await f.pair('visible'), quiet = await f.pair('quiet', ['done', 'usage'])
  const eventSession = createTransport(f.host, f.identity, relay)
  const keys = await Promise.all([vapidKey(f.host), vapidKey(f.host)])
  expect(keys[0]).toEqual(keys[1])
  await visible.receive({ v: 1, type: 'ping' })
  expect(f.replies).toEqual([
    // `canManage`: the device then offers rename and delete.
    { device: visible.id, message: { v: 1, type: 'session.list', sessions: [], canManage: true, canArchive: true } },
    { device: visible.id, message: { v: 1, type: 'push.key', publicKey: keys[0]!.publicKey } },
  ])
  await eventSession.push.send(note)
  expect(f.sent.length).toBe(0)
  await eventSession.push.send({ ...note, kind: 'done' })
  expect(f.sent.map(x => x.url)).toEqual([quiet.subscription.endpoint])
  await quiet.receive({ v: 1, type: 'push.unsubscribe' })
  await eventSession.push.send({ ...note, kind: 'done' })
  await quiet.receive({ ...quiet.subscription, kinds: ['error'] })
  await f.identity.removeDevice(quiet.id)
  await eventSession.push.send({ ...note, kind: 'error' })
  expect(f.sent.length).toBe(1)
  await eventSession.close()
  await f.transport.close()
})

test('binary POST, sealed note, ES256 JWT, topic and shorter 413 retry agree with the receiver', async () => {
  const f = fixture(), phone = await f.pair()
  f.respond(async () => ({ status: f.sent.length === 1 ? 413 : 202, headers: {} }))
  await f.transport.push.send(note)
  expect(f.sent.length).toBe(2)
  const one = await phone.read(0), retry = await phone.read(1)
  expect(one.payload).toEqual({ v: 1, type: 'push.note', ...note, text: '🔐'.repeat(200) })
  expect(retry.payload.text).toBe('🔐'.repeat(100))
  expect(retry.seq > one.seq).toBe(true)
  const { init, url } = f.sent[0]!, h = init.headers!
  expect([url, init.method, init.redirect, h.TTL, h.Urgency, h['Content-Encoding']]).toEqual([
    phone.subscription.endpoint, 'POST', 'manual', '86400', 'high', 'aes128gcm'])
  const parts = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(h.Authorization!)!
  const signature = b64urlDecode(parts[3]!)
  expect(signature.length).toBe(64)
  expect(parts[4]).toBe((await vapidKey(f.host)).publicKey)
  expect(p256.verify(signature, new TextEncoder().encode(parts[1] + '.' + parts[2]), b64urlDecode(parts[4]!))).toBe(true)
  expect(JSON.parse(decoder.decode(b64urlDecode(parts[1]!))).alg).toBe('ES256')
  const claims = JSON.parse(decoder.decode(b64urlDecode(parts[2]!)))
  const now = Math.floor(Date.now() / 1000)
  expect([claims.aud, claims.sub, claims.exp > now, claims.exp <= now + 43200]).toEqual([
    'https://fcm.googleapis.com', 'https://github.com/nk-batman21/afar', true, true])
  await f.transport.push.send(note)
  await f.transport.push.send({ ...note, kind: 'error' })
  await f.transport.push.send({ ...note, sessionId: 'other' })
  const topics = f.sent.map(post => post.init.headers!.Topic)
  expect(topics.slice(0, 3)).toEqual([h.Topic, h.Topic, h.Topic])
  expect(new Set(topics).size).toBe(3)
  expect(/^[\w-]{1,32}$/.test(h.Topic!)).toBe(true)
  // A decision's note waits a day for a phone that is off; anything else an hour.
  expect([f.sent[3]!.init.headers!.Urgency, f.sent[3]!.init.headers!.TTL]).toEqual(['normal', '3600'])
  await f.transport.close()
})

test('expired endpoints are forgotten without deleting a concurrent replacement', async () => {
  const f = fixture(), phone = await f.pair()
  const replacement = { ...phone.subscription, endpoint: phone.subscription.endpoint + '/new' }
  f.respond(async () => { await phone.receive(replacement); return { status: 410, headers: {} } })
  await f.transport.push.send(note)
  f.respond(async () => ({ status: 404, headers: {} }))
  await f.transport.push.send(note)
  await f.transport.push.send(note)
  expect(f.sent.map(x => x.url)).toEqual([phone.subscription.endpoint, replacement.endpoint])
  await phone.receive(phone.subscription)
  f.respond(async () => ({ status: 410, headers: {} }))
  await f.transport.push.send(note)
  expect(((await f.identity.devices())[0] as PushDevice).subscription).toBe(undefined)
  await f.transport.close()
})

test('rate limits and server errors wait once, and recheck presence before retry', async () => {
  const f = fixture(), phone = await f.pair()
  for (const status of [429, 503]) {
    f.respond(async () => ({ status, headers: { 'retry-after': '7' } }))
    await f.transport.push.send(note)
  }
  expect(f.waits).toEqual([7000, 7000])
  expect(f.sent.length).toBe(4)
  expect(f.logs).toEqual(['debug Afar: push delivery failed', 'debug Afar: push delivery failed'])
  f.sleep(async () => { await phone.receive({ v: 1, type: 'ping' }) })
  await f.transport.push.send(note)
  expect(f.sent.length).toBe(5)
  await f.transport.close()
})

test('large unicode titles and escaped content fit under 4000 bytes after shortening text first', async () => {
  const f = fixture(), phone = await f.pair()
  await f.transport.push.send({ ...note, title: '🔐'.repeat(2000), text: '\u0000'.repeat(200) })
  const { payload } = await phone.read(0)
  expect(payload.text).toBe('')
  expect(payload.title.length > 0 && payload.title.length < 4000).toBe(true)
  await f.transport.close()
})

test('scheduled push returns before POST; the 60-second presence window expires per device', async () => {
  const f = fixture(), phone = await f.pair()
  const device = (await f.identity.devices())[0] as PushDevice
  expect(eligible({ ...device, lastPing: Date.now() - 59_000 }, 'decision')).toBe(false)
  expect(eligible({ ...device, lastPing: Date.now() - 60_000 }, 'decision')).toBe(true)
  let posted!: () => void, finish!: () => void
  const started = new Promise<void>(resolve => { posted = resolve })
  const pending = new Promise<void>(resolve => { finish = resolve })
  f.respond(async () => { posted(); await pending; return { status: 201, headers: {} } })
  expect(f.transport.push.schedule(note)).toBe(undefined)
  expect(f.sent.length).toBe(0)
  expect(f.timers.length).toBe(1)
  f.timers[0]!()
  await started
  expect(f.sent[0]!.url).toBe(phone.subscription.endpoint)
  finish()
  await f.transport.close()
})

test('a newer note replaces a pending retry of the same kind', async () => {
  const f = fixture(), phone = await f.pair()
  let sleeping!: () => void, resume!: () => void
  const started = new Promise<void>(resolve => { sleeping = resolve })
  const pending = new Promise<void>(resolve => { resume = resolve })
  f.sleep(async () => { sleeping(); await pending })
  f.respond(async () => ({ status: f.sent.length === 1 ? 503 : 201, headers: { 'retry-after': '5' } }))
  const old = f.transport.push.send(note)
  await started
  await f.transport.push.send({ ...note, text: 'newer' })
  resume()
  await old
  expect(f.sent.length).toBe(2)
  expect((await phone.read(1)).payload.text).toBe('newer')
  await f.transport.close()
})

test('a phone can only name a real push service as its endpoint', () => {
  expect(['fcm.googleapis.com', 'web.push.apple.com', 'updates.push.services.mozilla.com', 'wns2-by3p.notify.windows.com']
    .map(isPushService)).toEqual([true, true, true, true])
  expect(['push.example', 'googleapis.com.evil.test', 'evilfcm.googleapis.com.test', '192.168.1.10', 'localhost']
    .map(isPushService)).toEqual([false, false, false, false, false])
})

test('a ping is answered with the newest plan reading any terminal kept', async () => {
  const f = fixture(), phone = await f.pair('phone')
  const limits = [{ kind: 'seven_day', percentUsed: 47, resetsAt: Date.parse('2027-01-08T09:00:00') }]
  await rememberPlan(f.host, limits)
  await phone.receive({ v: 1, type: 'ping' })
  expect(f.replies.at(-1)).toEqual({ device: phone.id, message: { v: 1, type: 'plan.usage', limits } })
})
