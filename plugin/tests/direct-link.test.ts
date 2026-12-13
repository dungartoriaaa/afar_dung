import type { EngineInterface, HttpInit, On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import { deviceKeyCache, mirrorPeers } from '../src/bridge/device-keys'
import { directCovers, type DirectState } from '../src/bridge/direct'
import { httpRequest } from '../src/bridge/http'
import { mirrorOutbox, RECHECK_MS } from '../src/bridge/outbox'
import { roomProvider } from '../src/bridge/room'
import { ACCEPTED_KEY } from '../src/browser/helper-trust'
import { createIdentity } from '../src/identity/index'
import { createTransport, permissionTransport } from '../src/mirror/transport'
import { createTicket, derivePairing, exportPublicKey, generateKeyPair, open, seal, type Envelope, type Message } from '../src/vendor/deps.js'
import { sha256Hex } from './browser-fakes'
import { lockCommands } from './compat-lock'

// The direct link on the computer (docs/direct-link.md): the hub starts the
// helper on a phone's offer and answers through the relay; every outbox sends
// on an open link and falls back to the relay with nothing lost.

const base = 'https://direct.example'
const room = '0123456789abcdef0123456789abcdef'
const BLOCK = 2 ** 20
const ping = { v: 1, type: 'ping' } as const
type Frame = Envelope & { k?: string }

function response(value: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, text: JSON.stringify(value), headers: {} }
}

/** The helper's stdout as `$.process.spawn` streams it: lines the test pushes. */
function stdout() {
  const queue: string[] = []
  let wake: (() => void) | undefined
  let ended = false
  const done = { value: { code: 0, signal: null }, done: true as const }
  const stream = {
    async next() {
      while (!queue.length && !ended) await new Promise<void>(resolve => { wake = resolve })
      return queue.length ? { value: { stream: 'stdout' as const, text: queue.shift()! }, done: false as const } : done
    },
    async return() { ended = true; wake?.(); return done },
    async throw(error: unknown) { throw error },
    [Symbol.asyncIterator]() { return this },
    result: Promise.resolve(done.value),
  }
  return { stream, push(line: object) { queue.push(JSON.stringify(line) + '\n'); wake?.() }, isEnded: () => ended }
}

/** The helper AFAR_CORE_BIN names, and the bytes the person accepted it with (browser/helper-trust.ts). */
const CORE = 'C:/afar/afar-core.exe'
const BUILD = 'MZ a developer build of afar-core'

/** `accepted: false`: nobody said yes to the helper on this computer. */
async function fixture(options: { accepted?: boolean } = {}) {
  type Hook = (host: unknown, event: Record<string, unknown>) => { value?: unknown } | void
  const handlers = new Map<string, Hook>()
  mock.store(((name: string, handler: Hook) => handlers.set(name, handler)) as unknown as On)
  async function store(name: string, event: object) {
    const result = await handlers.get('store.' + name)!(undefined, structuredClone(event) as Record<string, unknown>)
    return structuredClone(name === 'get' && 'isVersioned' in event ? result : result?.value)
  }
  const lock = lockCommands()
  const out = stdout()
  const spawned: (readonly string[])[] = []
  // The helper's loopback API and the relay, both recorded.
  // `ack`: the phone's latest marks, which the helper holds and answers sends and peers with; `looks`: peers asked.
  const helper = { sent: [] as { peer: string; linkId: string; frames: Frame[] }[], acks: [] as unknown[], closes: [] as unknown[],
    refuse: false, ack: null as [number, number][] | null, link: 'L1', looks: 0, offering: undefined as Promise<void> | undefined }
  const asked: string[] = []
  const timers: { ms: number; fn: () => void; isCancelled: boolean }[] = []
  const relayed: Frame[][] = []
  let inbox: Frame[] = []
  const host = {
    store: {
      get: (key: string, options?: object) => store('get', { key, ...options }),
      set: (key: string, value: unknown, options?: object) => store('set', { key, value, ...options }),
      delete: (key: string, options?: object) => store('delete', { key, ...options }),
    },
    clock: {
      after: (ms: number, fn: () => void) => {
        const timer = { ms, fn, isCancelled: false }
        timers.push(timer)
        return { cancel() { timer.isCancelled = true } }
      },
      every: () => ({ cancel() {} }),
      sleep: async () => {},
    },
    env: { get: async (name: string) => (name === 'AFAR_CORE_BIN' ? CORE : undefined) },
    ui: { log() {}, ask: async (question: string) => { asked.push(question); throw new Error('dismissed') } },
    process: {
      run: async (argv: string[]) => lock.run(argv) ?? { exitCode: 127, stdout: '', stderr: '' },
      hookEnv: async () => ({ CLAUDE_PID: '4242' }),
      spawn: (request: { argv: readonly string[] }) => {
        spawned.push(request.argv)
        out.push({ type: 'ready', port: 5150, token: 'local-token', helperVersion: '0.1.0', direct: 1 })
        return out.stream
      },
    },
    fs: {
      ...lock.fs,
      // The helper's bytes, hashed before a hub runs it.
      stat: async (path: string) => path === CORE ? { kind: 'file', size: BUILD.length, mtimeMs: 0, isLink: false } : lock.fs.stat(path),
      read: async (path: string, how: { offset?: number; length?: number }) => {
        if (path !== CORE) throw new Error('ENOENT ' + path)
        const offset = how.offset ?? 0
        return { base64: btoa(BUILD.slice(offset, how.length === undefined ? undefined : offset + how.length)) }
      },
    },
    http: { async fetch(input: string, init: HttpInit) {
      const url = new URL(input)
      const body = init.body ? JSON.parse(String(init.body)) : undefined
      if (url.hostname === '127.0.0.1') {
        expect(url.port).toBe('5150')
        expect(init.headers?.authorization).toBe('Bearer local-token')
        if (url.pathname === '/v1/rtc/offer') {
          await helper.offering
          return response({ sdp: 'v=0\r\na=answer-for-' + body.linkId + '\r\n' })
        }
        if (url.pathname === '/v1/rtc/send') {
          if (helper.refuse) return response({ open: false }, 409)
          helper.sent.push(body)
          return response({ ack: helper.ack })
        }
        if (url.pathname === '/v1/rtc/peers') {
          helper.looks += 1
          return response({ peers: [{ peer: 'phone', linkId: helper.link, state: 'open', ack: helper.ack }] })
        }
        if (url.pathname === '/v1/rtc/ack') { helper.acks.push(body); return response({}, 204) }
        if (url.pathname === '/v1/rtc/close') { helper.closes.push(body); return response({}, 204) }
        return response({}, 204)
      }
      if (url.pathname === '/v1/rooms') return response({ room }, 201)
      if (url.pathname.endsWith('/send')) {
        if (!Array.isArray(body)) return response({ ok: true })
        relayed.push(body)
        return response(body.map((f: Frame, i: number) => ({ t: 'stored', from: 'computer', seq: f.seq, rseq: i + 1 })))
      }
      const after = Number(url.searchParams.get('after'))
      return response({ messages: inbox.map((envelope, i) => ({ rseq: i + 1, envelope })).filter(m => m.rseq > after), notices: [] })
    } },
  } as unknown as EngineInterface
  if (options.accepted !== false) await host.store.set(ACCEPTED_KEY, { path: CORE, sha256: await sha256Hex(btoa(BUILD)) })
  const identity = createIdentity(host)
  async function phone(id: string) {
    const keys = await generateKeyPair()
    const publicKey = await exportPublicKey(keys.publicKey)
    const machine = await identity.machineKeys()
    const ticket = await createTicket({ room, relay: base, machinePublicKey: machine.publicKey })
    await identity.addDevice({ deviceId: id, label: id, publicKey, addedAt: Date.now(), ticketId: ticket.ticketId, ticketSecret: ticket.secret })
    const { key } = await derivePairing({ role: 'device', ownPrivateKey: keys.privateKey, ownPublicKey: publicKey,
      peerPublicKey: machine.publicKey, ticketId: ticket.ticketId, ticketSecret: ticket.secret })
    return {
      open: (envelope: Envelope) => open({ key, envelope, expectedFrom: 'computer', self: id }) as Promise<Message>,
      seal: (payload: unknown, seq: number) => seal({ key, room, from: id, to: 'computer', seq, payload }),
    }
  }
  /** Runs the timers set for `ms` that are still due, as the engine would when they fire. */
  function fire(ms: number) {
    for (const timer of timers.splice(0)) {
      if (timer.ms === ms && !timer.isCancelled) timer.fn()
      else if (timer.ms !== ms) timers.push(timer)
    }
  }
  return { host, identity, phone, out, spawned, asked, helper, relayed, timers, fire, transport: () => createTransport(host, identity, base),
    deliverFromRelay: (frames: Frame[]) => { inbox = frames } }
}

/** Lets the helper's stream and the hub's promises run until `check` holds. */
async function until(check: () => boolean | Promise<boolean>) {
  for (let i = 0; i < 2000 && !(await check()); i++) await Promise.resolve()
}

async function linkOpen(f: Awaited<ReturnType<typeof fixture>>, linkId = 'L1', extra: Partial<DirectState> = {}) {
  const state: DirectState = { port: 5150, token: 'local-token', owner: 'another-hub', links: { phone: linkId }, at: Date.now(), ...extra }
  await f.host.store.set('direct.state.' + base, state)
  f.helper.link = linkId
}

const step = (text: string) => ({ message: { v: 1, type: 'turn.delta', sessionId: 's', rowId: 'r', text } as Message })
async function texts(phone: { open(e: Envelope): Promise<Message> }, envelopes: Envelope[]) {
  return Promise.all(envelopes.map(async e => ((await phone.open(e)) as { text?: string; type: string }).text ?? (await phone.open(e)).type))
}

test('a phone\'s offer starts the helper, and the answer goes back through the relay under blocks of its own', async () => {
  const f = await fixture()
  const phone = await f.phone('phone')
  const t = f.transport()
  // A stream message first, so the signalling blocks can be told apart from the stream's.
  await t.send([{ message: ping }])
  f.deliverFromRelay([await phone.seal({ v: 1, type: 'rtc.offer', linkId: 'L1', sdp: 'v=0\r\na=offer\r\n' }, 3 * BLOCK)])
  await t.poll('hub', 3000, async () => {})
  await t.signalled()
  expect(f.spawned).toEqual([['C:/afar/afar-core.exe', 'direct', '--parent-pid', '4242', '--room', room]])
  const answer = f.relayed.at(-1)!
  expect(await phone.open(answer[0]!)).toEqual({ v: 1, type: 'rtc.answer', linkId: 'L1', sdp: 'v=0\r\na=answer-for-L1\r\n' })
  expect(Math.floor(answer[0]!.seq / BLOCK)).not.toBe(Math.floor(f.relayed[0]![0]!.seq / BLOCK))
  const state = await f.host.store.get('direct.state.' + base) as DirectState
  expect([state.port, state.token, state.links]).toEqual([5150, 'local-token', {}])
  await t.close()
  expect(f.out.isEnded()).toBe(true)
})

declare const setTimeout: (run: () => void, ms: number) => unknown
/** Whether `work` ends within `ms` of real time. */
const endsWithin = (work: Promise<unknown>, ms: number) =>
  Promise.race([work.then(() => true), new Promise<boolean>(resolve => { setTimeout(() => resolve(false), ms) })])

test('a ping behind a phone\'s offer is answered while the helper still looks up its addresses, and the offer is answered after', async () => {
  const f = await fixture()
  const phone = await f.phone('phone')
  const t = f.transport()
  const pinged: string[] = []
  t.answerPings(deviceId => { pinged.push(deviceId) })
  let lookedUp = () => {}
  f.helper.offering = new Promise<void>(resolve => { lookedUp = resolve })
  f.deliverFromRelay([await phone.seal({ v: 1, type: 'rtc.offer', linkId: 'L1', sdp: 'v=0\r\n' }, 6 * BLOCK)])
  // The read that took the offer ends while the helper works on it: the next read of the relay is not held up.
  expect(await endsWithin(t.poll('hub', 3000, async () => {}), 2000)).toBe(true)
  const offer = await phone.seal({ v: 1, type: 'rtc.offer', linkId: 'L1', sdp: 'v=0\r\n' }, 6 * BLOCK)
  f.deliverFromRelay([offer, await phone.seal(ping, 7 * BLOCK)])
  expect(await endsWithin(t.poll('hub', 3000, async () => {}), 2000)).toBe(true)
  expect(pinged).toEqual(['phone'])
  lookedUp()
  await t.signalled()
  expect(await phone.open(f.relayed.at(-1)![0]!)).toEqual({ v: 1, type: 'rtc.answer', linkId: 'L1', sdp: 'v=0\r\na=answer-for-L1\r\n' })
  await t.close()
})

test('with direct links off on this computer, an offer is answered no and nothing starts', async () => {
  const f = await fixture()
  const phone = await f.phone('phone')
  await f.host.store.set('direct.off', true)
  const t = f.transport()
  f.deliverFromRelay([await phone.seal({ v: 1, type: 'rtc.offer', linkId: 'L2', sdp: 'v=0\r\n' }, 4 * BLOCK)])
  await t.poll('hub', 3000, async () => {})
  await t.signalled()
  expect(f.spawned).toEqual([])
  expect(await phone.open(f.relayed.at(-1)![0]!)).toEqual({ v: 1, type: 'rtc.bye', linkId: 'L2', reason: 'off' })
  await t.close()
})

test('an offer with a helper AFAR_CORE_BIN names that nobody accepted here, and no pinned release installed, is answered no, saying the helper waits to be accepted; nothing starts or asks', async () => {
  const f = await fixture({ accepted: false })
  const phone = await f.phone('phone')
  const t = f.transport()
  f.deliverFromRelay([await phone.seal({ v: 1, type: 'rtc.offer', linkId: 'L3', sdp: 'v=0\r\n' }, 4 * BLOCK)])
  await t.poll('hub', 3000, async () => {})
  await t.signalled()
  expect([f.spawned, f.asked]).toEqual([[], []])
  expect(await phone.open(f.relayed.at(-1)![0]!)).toEqual({ v: 1, type: 'rtc.bye', linkId: 'L3', reason: 'unavailable', detail: 'unaccepted' })
  await t.close()
})

test('the helper\'s frames reach the session like relay frames, and the phone hears what was handled', async () => {
  const f = await fixture()
  const phone = await f.phone('phone')
  const t = f.transport()
  const received: Message[] = []
  f.deliverFromRelay([await phone.seal({ v: 1, type: 'rtc.offer', linkId: 'L1', sdp: 'v=0\r\n' }, 5 * BLOCK)])
  await t.poll('hub', 3000, async (_device, message) => { received.push(message) })
  await t.signalled()
  f.out.push({ type: 'link', peer: 'phone', linkId: 'L1', state: 'open' })
  f.out.push({ type: 'frame', peer: 'phone', envelope: await phone.seal(ping, 5 * BLOCK + 1) })
  await until(() => f.helper.acks.length >= 2)
  expect(received).toEqual([ping])
  // At open, then after the frame: the computer's marks for this phone's blocks.
  expect(f.helper.acks.at(-1)).toEqual({ peer: 'phone', linkId: 'L1', marks: [[5, 5 * BLOCK + 1]] })
  expect((await f.host.store.get('direct.state.' + base) as DirectState).links).toEqual({ phone: 'L1' })
  f.out.push({ type: 'link', peer: 'phone', linkId: 'L1', state: 'closed', reason: 'silent' })
  await until(async () => !Object.keys((await f.host.store.get('direct.state.' + base) as DirectState).links).length)
  expect((await f.host.store.get('direct.state.' + base) as DirectState).links).toEqual({})
  await t.close()
})

test('an outbox sends on the open link; when it refuses, the unconfirmed go by the relay in order, and a new link gets them first', async () => {
  const f = await fixture()
  const phone = await f.phone('phone')
  await linkOpen(f)
  const t = f.transport()
  await t.send([step('a')])
  await t.send([step('b')])
  expect(f.relayed).toEqual([])
  expect(f.helper.sent.map(s => [s.peer, s.linkId, s.frames.length])).toEqual([['phone', 'L1', 1], ['phone', 'L1', 1]])
  // The helper says the link is gone: a, b (never confirmed) and c go by the relay, in that order.
  f.helper.refuse = true
  await t.send([step('c')])
  const fallback = f.relayed.flat()
  expect(await Promise.all(fallback.map(async e => ((await phone.open(e)) as { text: string }).text))).toEqual(['a', 'b', 'c'])
  expect(fallback.map(e => e.seq)).toEqual([...fallback.map(e => e.seq)].sort((x, y) => x - y))
  expect(f.helper.closes).toEqual([{ peer: 'phone', linkId: 'L1' }])
  // Still listed, the link that refused is not taken again.
  f.helper.refuse = false
  await t.send([step('d')])
  expect(f.relayed.length).toBe(2)
  // A new link: what the relay carried and the phone has not confirmed goes on it first, in order, then e.
  await linkOpen(f, 'L2')
  await t.send([step('e')])
  expect(f.relayed.length).toBe(2)
  const onLink = f.helper.sent.at(-1)!
  expect(onLink.linkId).toBe('L2')
  expect(await Promise.all(onLink.frames.map(async e => ((await phone.open(e)) as { text: string }).text))).toEqual(['a', 'b', 'c', 'd', 'e'])
  // On the link now, the next message goes alone.
  await t.send([step('f')])
  expect(f.helper.sent.at(-1)!.frames.length).toBe(1)
  await t.close()
})

test('the relay\'s poll keeps the quiet pace only while every open phone has a link', () => {
  const now = 1_000_000
  const state: DirectState = { port: 1, token: 't', owner: 'o', links: { a: 'L' }, at: now }
  expect(directCovers(state, [{ deviceId: 'a', lastPing: now - 1000 }, { deviceId: 'b', lastPing: now - 120_000 }], now)).toBe(true)
  expect(directCovers(state, [{ deviceId: 'a', lastPing: now - 1000 }, { deviceId: 'b', lastPing: now - 1000 }], now)).toBe(false)
  expect(directCovers(state, [{ deviceId: 'a' }], now)).toBe(false)
  expect(directCovers(undefined, [{ deviceId: 'a', lastPing: now }], now)).toBe(false)
})

function outboxAt(f: Awaited<ReturnType<typeof fixture>>, now: () => number) {
  return mirrorOutbox(f.host, base, mirrorPeers(f.host, f.identity, deviceKeyCache()),
    roomProvider(f.host, base, httpRequest(f.host, base)), false, now)
}

test('a writer that pauses past STUCK_MS keeps its link when the phone confirmed what it got', async () => {
  const f = await fixture()
  await f.phone('phone')
  await linkOpen(f)
  let now = 1_000_000
  const send = outboxAt(f, () => now)
  await send([step('a')])
  // Streaming, the writer asks the helper only when it moves to the link: each write's answer brings the marks.
  now += 500
  await send([step('b')])
  expect(f.helper.looks).toBe(1)
  // The phone acknowledged both at once; the helper holds that, and the next write's own answer is not needed.
  const b = f.helper.sent[1]!.frames[0]!.seq
  f.helper.ack = [[Math.floor(b / BLOCK), b]]
  now += 10_500
  await send([step('c')])
  expect({ closes: f.helper.closes, relayed: f.relayed.flat().length, onLink: f.helper.sent.length, looks: f.helper.looks })
    .toEqual({ closes: [], relayed: 0, onLink: 3, looks: 2 })
})

test('a permission decision goes by the relay, kept in its mailbox, even while the phone has a link', async () => {
  const f = await fixture()
  const phone = await f.phone('phone')
  const t = f.transport()
  await t.send([step('before')])
  f.relayed.length = 0
  await linkOpen(f)
  const dialog = permissionTransport(f.host, base, f.identity, deviceKeyCache())
  await dialog.send({ v: 1, type: 'decision.request', sessionId: 's', decisionId: 'd1', kind: 'tool', text: 'Run ls',
    choices: [{ choiceId: 'once', label: 'Allow' }] } as unknown as Message)
  expect(f.helper.sent).toEqual([])
  const [request] = f.relayed.flat()
  expect([(await phone.open(request!)).type, request!.k]).toEqual(['decision.request', 'd'])
  await t.close()
})

test('what a link holds unconfirmed goes by the relay once the link closes, with no further write', async () => {
  const f = await fixture()
  const phone = await f.phone('phone')
  await linkOpen(f)
  let now = 1_000_000
  const send = outboxAt(f, () => now)
  const armed = () => f.timers.some(timer => timer.ms === RECHECK_MS && !timer.isCancelled)
  await send([step('a')])
  await until(armed)
  // Confirmed by the phone: the next look learns it from the helper, and does not look again.
  const a = f.helper.sent[0]!.frames[0]!.seq
  f.helper.ack = [[Math.floor(a / BLOCK), a]]
  now += RECHECK_MS
  f.fire(RECHECK_MS)
  for (let i = 0; i < 500; i++) await Promise.resolve()
  expect([f.relayed.length, armed()]).toEqual([0, false])
  // b goes on the link, and the link dies before the phone confirms it (a lock screen, Wi-Fi gone).
  await send([step('b')])
  await until(armed)
  await f.host.store.set('direct.state.' + base, { port: 5150, token: 'local-token', owner: 'another-hub', links: {}, at: Date.now() })
  now += RECHECK_MS
  f.fire(RECHECK_MS)
  await until(() => f.relayed.length > 0)
  expect(await texts(phone, f.relayed.flat())).toEqual(['b'])
})

test('an outbox keeps what it relays for a phone only while that phone\'s link is being set up', async () => {
  const f = await fixture()
  const phone = await f.phone('phone')
  const t = f.transport()
  // No helper running: a and b go by the relay and are not kept. Once a link opens, c waits for the phone's
  // acknowledgement of them by the relay, rather than writing them on the link again.
  await t.send([step('a')])
  await t.send([step('b')])
  await linkOpen(f)
  await t.send([step('c')])
  expect([f.helper.sent.length, await texts(phone, f.relayed.flat())]).toEqual([0, ['a', 'b', 'c']])

  const g = await fixture()
  const other = await g.phone('phone')
  const u = g.transport()
  // The hub answered the phone's offer: its link is being set up, so d is kept and written on the link first.
  await linkOpen(g, 'L1', { links: {}, dialing: { phone: 'L1' } })
  await u.send([step('d')])
  await linkOpen(g)
  await u.send([step('e')])
  expect(await texts(other, g.helper.sent.at(-1)!.frames)).toEqual(['d', 'e'])
  await t.close()
  await u.close()
})

test('a link message that arrives while the poll hands over the same phone\'s relay message waits its turn, and the link stays', async () => {
  const f = await fixture()
  const phone = await f.phone('phone')
  const t = f.transport()
  const offer = await phone.seal({ v: 1, type: 'rtc.offer', linkId: 'L1', sdp: 'v=0\r\n' }, 6 * BLOCK)
  f.deliverFromRelay([offer])
  await t.poll('hub', 3000, async () => {})
  await t.signalled()
  f.out.push({ type: 'link', peer: 'phone', linkId: 'L1', state: 'open' })
  await until(() => f.helper.acks.length >= 1)
  let release = () => {}
  const gate = new Promise<void>(resolve => { release = resolve })
  const handled: string[] = []
  let isHandingOver = false
  f.deliverFromRelay([offer, await phone.seal({ ...step('by relay').message }, 7 * BLOCK + 1)])
  const polled = t.poll('hub', 3000, async (_device, message) => {
    const text = (message as { text?: string }).text ?? message.type
    if (text === 'by relay') { isHandingOver = true; await gate }
    handled.push(text)
  })
  await until(() => isHandingOver)
  f.out.push({ type: 'frame', peer: 'phone', envelope: await phone.seal({ ...step('by link').message }, 7 * BLOCK + 2) })
  for (let i = 0; i < 500; i++) await Promise.resolve()
  release()
  await polled
  await until(() => handled.length >= 2)
  expect({ handled, closes: f.helper.closes }).toEqual({ handled: ['by relay', 'by link'], closes: [] })
  await t.close()
})

test('a quiet link brings back the fast poll, and an opened link has the relay read at once', async () => {
  const f = await fixture()
  const phone = await f.phone('phone')
  const t = f.transport()
  f.deliverFromRelay([await phone.seal({ v: 1, type: 'rtc.offer', linkId: 'L1', sdp: 'v=0\r\n' }, 6 * BLOCK)])
  await t.poll('hub', 3000, async () => {})
  await t.signalled()
  const state = async () => await f.host.store.get('direct.state.' + base) as DirectState
  const devices = [{ deviceId: 'phone', lastPing: Date.now() }]
  // Answered, not open yet: every outbox keeps what it relays to this phone.
  expect((await state()).dialing).toEqual({ phone: 'L1' })
  f.out.push({ type: 'link', peer: 'phone', linkId: 'L1', state: 'open' })
  await until(async () => (await state()).links.phone === 'L1')
  expect([directCovers(await state(), devices), (await state()).dialing]).toEqual([true, undefined])
  await until(async () => (await f.host.store.get('relay.bell.' + base)) !== undefined)
  expect(typeof await f.host.store.get('relay.bell.' + base)).toBe('number')
  f.out.push({ type: 'link', peer: 'phone', linkId: 'L1', state: 'quiet' })
  await until(async () => (await state()).quiet?.phone === true)
  expect(directCovers(await state(), devices)).toBe(false)
  f.out.push({ type: 'link', peer: 'phone', linkId: 'L1', state: 'open' })
  await until(async () => (await state()).quiet === undefined)
  expect(directCovers(await state(), devices)).toBe(true)
  await t.close()
})
