import type { EngineInterface, HttpInit, On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import { createRelayClient } from '../src/bridge/index'
import { lockCommands } from './compat-lock'
import { bellRang, hasPairingInterest } from '../src/bridge/hub'
import { relayLoad } from '../src/bridge/load'
import { createIdentity } from '../src/identity/index'
import { relayLink } from '../src/mirror/link'
import { createTransport, permissionTransport } from '../src/mirror/transport'
import { recordPing } from '../src/push/subscriptions'
import { b64urlEncode, createTicket, derivePairing, exportPublicKey, generateKeyPair, open, seal,
  type Envelope, type Message } from '../src/vendor/deps.js'

const base = 'https://mirror.example'
const room = '0123456789abcdef0123456789abcdef'
const ping = { v: 1, type: 'ping' } as const
const ignored = async () => {}
function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>(r => { resolve = r })
  return { resolve, promise }
}
function response(value: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, text: JSON.stringify(value), headers: {} }
}

function fixture() {
  type Hook = (host: unknown, event: Record<string, unknown>) => { value?: unknown } | void
  const handlers = new Map<string, Hook>()
  mock.store(((name: string, handler: Hook) => handlers.set(name, handler)) as unknown as On)
  async function store(name: string, event: object) {
    const result = await handlers.get('store.' + name)!(undefined, structuredClone(event) as Record<string, unknown>)
    return structuredClone(name === 'get' && 'isVersioned' in event ? result : result?.value)
  }
  let wait = deferred()
  let wake = () => {}
  let serve = async (_url: URL, _init: HttpInit): Promise<ReturnType<typeof response>> => response({})
  const calls: string[] = []
  // A build before 2.1.335 guards its store writes with lock folders.
  const lock = lockCommands()
  const host = {
    store: {
      get: (key: string, options?: object) => store('get', { key, ...options }),
      set: (key: string, value: unknown, options?: object) => store('set', { key, value, ...options }),
      delete: (key: string, options?: object) => store('delete', { key, ...options }),
    },
    clock: { after: (_ms: number, fn: () => void) => { wake = fn; wait.resolve(); return { cancel() {} } } },
    process: { run: async (argv: string[]) => lock.run(argv) ?? { exitCode: 127, stdout: '', stderr: '' } },
    fs: lock.fs,
    http: { async fetch(input: string, init: HttpInit) {
      const url = new URL(input)
      calls.push(url.pathname + url.search)
      if (url.pathname === '/v1/rooms') return response({ room }, 201)
      expect(init.headers?.['X-Afar-Id']).toBe('computer')
      expect(init.headers?.Authorization?.startsWith('Bearer ')).toBe(true)
      expect(init.redirect).toBe('manual')
      return serve(url, init)
    } },
  } as unknown as EngineInterface
  const identity = createIdentity(host)
  async function phone(id: string, addedAt = Date.now()) {
    const keys = await generateKeyPair()
    const publicKey = await exportPublicKey(keys.publicKey)
    const machine = await identity.machineKeys()
    const ticket = await createTicket({ room, relay: base, machinePublicKey: machine.publicKey })
    await identity.addDevice({ deviceId: id, label: id, publicKey, addedAt,
      ticketId: ticket.ticketId, ticketSecret: ticket.secret })
    const { key } = await derivePairing({ role: 'device', ownPrivateKey: keys.privateKey,
      ownPublicKey: publicKey, peerPublicKey: machine.publicKey, ticketId: ticket.ticketId, ticketSecret: ticket.secret })
    return {
      open: (envelope: Envelope) => open({ key, envelope, expectedFrom: 'computer', self: id }),
      seal: (payload: unknown, seq: number, roomId = room) => seal({ key, room: roomId, from: id, to: 'computer', seq, payload }),
    }
  }
  return { host, identity, calls, phone, transport: () => createTransport(host, identity, base),
    relay: () => createRelayClient(host, identity, base),
    serve: (fn: typeof serve) => { serve = fn }, delayed: () => wait.promise,
    wake: () => { wait = deferred(); wake() } }
}

function stored(frames: Envelope[]) {
  return response(frames.map((f, i) => ({ t: 'stored', from: 'computer', seq: f.seq, rseq: i + 1 })))
}

test('empty identity does not create a room; writers lease disjoint blocks and send in order', async () => {
  const f = fixture()
  const a = f.transport(), b = f.transport()
  await a.poll('a', 3000, ignored)
  await b.send([{ message: ping }])
  expect(f.calls).toEqual([])
  const phone = await f.phone('phone')
  // Start the room once, as real pairing does, before racing the two writers.
  await f.relay().ensureRoom()
  const frames: (Envelope & { k?: string })[][] = []
  f.serve(async (_url, init) => {
    const batch = JSON.parse(String(init.body))
    expect(Array.isArray(batch)).toBe(true)
    frames.push(batch)
    return stored(batch)
  })
  const decision = { v: 1, type: 'decision.resolved', sessionId: 'a', decisionId: 'd', answeredBy: 'computer' } as const
  await Promise.all([a.send([{ message: decision }, { message: ping }]), a.send([{ message: ping }]), b.send([{ message: ping }])])
  const grouped = frames.find(batch => batch.length === 2)!
  expect(await phone.open(grouped[0]!)).toEqual(decision)
  expect(grouped.map(envelope => envelope.k)).toEqual(['d', undefined])
  expect(grouped[1]!.seq).toBe(grouped[0]!.seq + 1)
  const seqs = frames.flat().map(e => e.seq)
  expect(new Set(seqs).size).toBe(4)
  expect(seqs.indexOf(grouped[1]!.seq + 1) > seqs.indexOf(grouped[1]!.seq)).toBe(true)
  expect(new Set(seqs.map(seq => Math.floor(seq / (2 ** 20)))).size).toBe(2)
  await f.identity.removeDevice('phone')
  await a.send([{ message: ping }])
  expect(frames.length).toBe(3)
})

test('one atomic batch normally; an unknown recipient is isolated and credential failures do not fan out', async () => {
  const f = fixture()
  const a = f.transport()
  await f.phone('good')
  await f.phone('gone')
  const requests: string[][] = []
  let forbidden = false
  f.serve(async (_url, init) => {
    const frames = JSON.parse(String(init.body)) as Envelope[]
    const ids = frames.map(e => e.to)
    requests.push(ids)
    if (forbidden) return response({ error: 'unauthorized' }, 401)
    if (ids.includes('gone')) return response({ error: 'unknown-recipient' }, 404)
    return stored(frames)
  })
  await a.send([{ message: ping }])
  await a.send([{ message: ping }])
  expect(requests).toEqual([['good', 'gone'], ['good'], ['gone'], ['good']])
  await f.phone('new')
  forbidden = true
  await expect(a.send([{ message: ping }])).rejects.toThrow('relay-unreachable')
  expect(requests.slice(4)).toEqual([['good', 'gone', 'new']])
})

test('forged, replayed, wrong-room and invalid messages have no effect; retrying a lost ACK never replays', async () => {
  const f = fixture()
  const phone = await f.phone('phone')
  const legitimate = await phone.seal(ping, 1)
  const forged = { ...legitimate, ct: b64urlEncode(new Uint8Array(32)) }
  const incorrect = await phone.seal(ping, 12, 'another-room')
  const invalid = await phone.seal({ v: 1, type: 'bad' }, 13)
  const commands: Message[] = []
  const acks: number[] = []
  let ackFails = true
  f.serve(async (url, init) => {
    if (url.pathname.endsWith('/send')) {
      const ack = JSON.parse(String(init.body))
      acks.push(ack.rseq)
      expect(!!(await f.host.store.get('mirror.replay.phone.' + (await f.identity.devices())[0]!.ticketId))).toBe(true)
      if (ackFails) { ackFails = false; return response({}, 503) }
      return response({ ok: true })
    }
    expect(url.searchParams.get('wait')).toBe('0')
    const after = Number(url.searchParams.get('after'))
    return response({ messages: [forged, incorrect, invalid, legitimate, legitimate].map((envelope, i) =>
      ({ rseq: i + 1, envelope })).filter(m => m.rseq > after), notices: [] })
  })
  const receive = async (device: string, message: Message) => { expect(device).toBe('phone'); commands.push(message) }
  const hub = f.transport()
  await expect(hub.poll('first', 3000, receive)).rejects.toThrow('relay-unreachable')
  await hub.poll('first', 3000, receive)
  expect(commands).toEqual([ping])
  expect(acks).toEqual([5, 5])
})

test('a stale outstanding poll cannot dispatch or ACK after another hub takes over', async () => {
  const f = fixture()
  const first = f.transport(), second = f.transport()
  const phone = await f.phone('phone')
  const envelope = await phone.seal(ping, 0)
  const request = deferred(), release = deferred()
  let polls = 0, acks = 0
  f.serve(async url => {
    if (url.pathname.endsWith('/send')) { acks++; return response({ ok: true }) }
    if (++polls === 1) { request.resolve(); await release.promise }
    return response({ notices: [], messages: [{ rseq: 1, envelope }] })
  })
  const received: string[] = []
  const a = first.poll('first', 3000, async () => { received.push('first') })
  await request.promise
  await second.poll('second', 3000, ignored)
  expect(polls).toBe(1)
  const key = 'relay.hub.' + base
  const lease = await f.host.store.get(key) as { owner: string; until: number; retryAt: number }
  await f.host.store.set(key, { ...lease, until: 0 })
  await second.poll('second', 3000, async () => { received.push('second') })
  release.resolve()
  await a
  expect([polls, acks, ...received]).toEqual([2, 1, 'second'])
})

test('a pairing pane takes a hello the hub staged while its own read waits; only the hub acknowledges, and honors backoff', async () => {
  const f = fixture()
  const hub = f.transport(), relay = f.relay()
  let acks = 0, polls = 0, watches = 0
  let endWatch = () => {}
  const watching = new Promise<void>(resolve => { endWatch = resolve })
  f.serve(async (url, init) => {
    if (url.pathname.endsWith('/tickets')) return response({ ok: true })
    if (url.pathname.endsWith('/send')) { acks++; return response({ ok: true }) }
    // The pane's own held read, which hears nothing here before the hub reads.
    if (url.search === '?after=0&wait=25') { watches++; await watching; return response({ notices: [], messages: [] }) }
    expect(url.search).toBe('?after=0&wait=0')
    expect(init.headers?.['X-Afar-Id']).toBe('computer')
    polls++
    return response({ notices: [], retryAfter: 60, messages: [{ t: 'hello', ticketId: 'ticket', rseq: 1, sealed: 'hello' }] })
  })
  await relay.openTicket('ticket', Date.now() + 60_000)
  expect(await hasPairingInterest(f.host, base)).toBe(true)
  const hello = relay.waitForHello('ticket', new AbortController().signal)
  await f.delayed()
  await hub.poll('hub', 1000, ignored)
  f.wake()
  expect(await hello).toBe('hello')
  expect(await hasPairingInterest(f.host, base)).toBe(false)
  await f.phone('new')
  await hub.poll('hub', 1000, ignored)
  endWatch()
  expect([polls, acks, watches]).toEqual([1, 1, 1])
})

test("a busy relay's slower pace holds ordinary reads, but a phone's waiting answer is read at once", async () => {
  const f = fixture()
  const hub = f.transport()
  const phone = await f.phone('device')
  let polls = 0
  const received: string[] = []
  f.serve(async url => {
    if (url.pathname.endsWith('/send')) return response({ ok: true })
    polls++
    return response({ notices: [], retryAfter: 60, messages: polls === 2 ? [{ rseq: 1, envelope: await phone.seal(ping, 1) }] : [] })
  })
  await hub.poll('hub', 1000, ignored)
  // The relay asked for one read a minute: the next ordinary read waits.
  await hub.poll('hub', 1000, async () => { received.push('ordinary') })
  expect(polls).toBe(1)
  // A decision's answer rang the bell: read now.
  await hub.poll('hub', 1000, async (_device, message) => { received.push(message.type) }, undefined, true)
  expect([polls, received]).toEqual([2, ['ping']])
})

test('a definitely unqueued action stays in the inbox; an ambiguous host action cannot execute twice', async () => {
  const f = fixture()
  const receiver = f.transport()
  const phone = await f.phone('device')
  const envelope = await phone.seal(ping, 1)
  let acks = 0, attempts = 0
  f.serve(async url => {
    if (url.pathname.endsWith('/send')) { acks++; return response({ ok: true }) }
    return response({ notices: [], messages: [{ rseq: 1, envelope }] })
  })
  await expect(receiver.poll('hub', 3000, async () => { attempts++; return false as const }))
    .rejects.toThrow('mirror delivery deferred')
  expect(acks).toBe(0)
  await expect(receiver.poll('hub', 3000, async () => { attempts++; throw Error('ambiguous') }))
    .rejects.toThrow('ambiguous')
  await receiver.poll('hub', 3000, async () => { attempts++ })
  expect([attempts, acks]).toEqual([2, 1])
})

test('a successor cannot ACK an in-flight handoff which the original hub can still roll back', async () => {
  const f = fixture()
  const original = f.transport(), successor = f.transport()
  const envelope = await (await f.phone('device')).seal(ping, 1)
  const started = deferred(), release = deferred()
  let deliveries = 0, acks = 0
  f.serve(async url => {
    if (url.pathname.endsWith('/send')) { acks++; return response({ ok: true }) }
    return response({ notices: [], messages: [{ rseq: 1, envelope }] })
  })
  const first = original.poll('a', 3000, async () => {
    started.resolve()
    await release.promise
    return false as const
  })
  await started.promise
  const key = 'relay.hub.' + base
  const lease = await f.host.store.get(key) as { owner: string; until: number; retryAt: number }
  await f.host.store.set(key, { ...lease, until: 0 })
  const receive = async () => { deliveries++ }
  await expect(successor.poll('b', 3000, receive)).rejects.toThrow('mirror delivery pending')
  expect([deliveries, acks]).toEqual([0, 0])
  release.resolve()
  await expect(first).rejects.toThrow('mirror delivery deferred')
  await successor.poll('b', 3000, receive)
  expect([deliveries, acks]).toEqual([1, 1])
})

test('an oversized atomic prompt does not suppress its neighbors; large text reassembles in sequence', async () => {
  const f = fixture()
  const writer = f.transport()
  const phone = await f.phone('phone')
  const messages: Message[] = []
  const sizes: number[] = []
  f.serve(async (_url, init) => {
    const body = String(init.body)
    sizes.push(new TextEncoder().encode(body).length)
    const frames = JSON.parse(body) as Envelope[]
    for (const frame of frames) messages.push(await phone.open(frame) as Message)
    return stored(frames)
  })
  const text = 'A🙂'.repeat(40_000)
  await expect(writer.send([{ message: ping }, { message: {
    v: 1, type: 'turn.start', sessionId: 's', turnId: 't', text: 'x'.repeat(210_000), from: 'computer',
  } }, { message: { v: 1, type: 'turn.delta', sessionId: 's', rowId: 'r', text } }, { message: ping }]))
    .rejects.toThrow('mirror message exceeds relay limit')
  expect(messages[0]).toEqual(ping)
  expect(messages.at(-1)).toEqual(ping)
  expect(messages.flatMap(m => m.type === 'turn.delta' ? [m.text] : []).join('') === text).toBe(true)
  expect(sizes.length >= 2 && sizes.every(n => n <= 256 * 1024)).toBe(true)
})

test('a phone unused for 30 days is sent nothing while it waits to be removed', async () => {
  const f = fixture()
  await f.phone('daily')
  await f.phone('lost', Date.now() - 31 * 86_400_000)
  await f.relay().ensureRoom()
  const frames: Envelope[] = []
  f.serve(async (_url, init) => {
    const batch = JSON.parse(String(init.body)) as Envelope[]
    frames.push(...batch)
    return stored(batch)
  })
  await f.transport().send([{ message: ping }])
  expect(frames.map(frame => frame.to)).toEqual(['daily'])
})

test("a decision's long poll rings the bell when mail for the computer arrives, and only then", async () => {
  const f = fixture()
  await f.phone('daily')
  await f.relay().ensureRoom()
  const observer = permissionTransport(f.host, base, f.identity, f.transport().keys)
  let mail = false
  f.serve(async url => {
    expect(url.searchParams.get('wait')).toBe('25')
    return response({ notices: [], messages: mail ? [{ rseq: 4, envelope: {} }] : [] })
  })
  expect(await observer.wake(0)).toBe(0)
  expect(await bellRang(f.host, base)).toBe(0)
  mail = true
  const before = Date.now()
  expect(await observer.wake(0)).toBe(4)
  expect(await bellRang(f.host, base)).toBeGreaterThanOrEqual(before)
})

test('a poll that says the relay is busy is kept for every session and told to each phone once, closed ones included', async () => {
  const f = fixture()
  const phone = await f.phone('daily')
  await f.relay().ensureRoom()
  const hub = f.transport()
  const frames: Envelope[] = []
  let load = 'busy'
  f.serve(async (url, init) => {
    if (url.pathname.endsWith('/send')) {
      const batch = JSON.parse(String(init.body)) as Envelope[]
      frames.push(...batch)
      return stored(batch)
    }
    return response({ notices: [], messages: [], load, share: 'ok' })
  })
  await hub.poll('hub', 3000, ignored)
  await hub.poll('hub', 3000, ignored)
  expect(await relayLoad(f.host, base)).toMatchObject({ level: 'busy', shed: true })
  expect(frames.length).toBe(1)
  expect(await phone.open(frames[0]!)).toEqual({ v: 1, type: 'relay.load', level: 'busy', shared: false })
  load = 'ok'
  await hub.poll('hub', 3000, ignored)
  expect(await phone.open(frames[1]!)).toEqual({ v: 1, type: 'relay.load', level: 'ok', shared: false })
  expect(await relayLoad(f.host, base)).toMatchObject({ level: 'ok', shed: false })
})

test('a live row goes only to phones with Afar open; session states, replies and decisions reach every phone', async () => {
  const f = fixture()
  const a = f.transport()
  const open = await f.phone('open')
  const closed = await f.phone('closed', Date.now() - 120_000)
  await f.relay().ensureRoom()
  const ticketOf = async (id: string) => (await f.identity.devices()).find(d => d.deviceId === id)!.ticketId
  await recordPing(f.host, 'open', await ticketOf('open'))
  const batches: Envelope[][] = []
  f.serve(async (_url, init) => {
    const batch = JSON.parse(String(init.body))
    batches.push(batch)
    return stored(batch)
  })
  const row: Message = { v: 1, type: 'step.update', sessionId: 's', stepId: 'tool', text: 'Read', status: 'running' }
  const state: Message = { v: 1, type: 'session.update', session: { sessionId: 's', title: 'x', status: 'working' } }
  await a.send([{ message: row }, { message: state }, { message: ping, to: 'closed' }])
  expect(batches.flat().map(e => e.to)).toEqual(['open', 'open', 'closed', 'closed'])
  expect(await open.open(batches[0]![0]!)).toEqual(row)
  expect(await closed.open(batches[0]![2]!)).toEqual(state)
  // Decisions go by the permission path to every phone, open or not.
  const resolved: Message = { v: 1, type: 'decision.resolved', sessionId: 's', decisionId: 'd', answeredBy: 'open' }
  await permissionTransport(f.host, base, f.identity, a.keys).send(resolved)
  expect(batches.at(-1)!.map(e => e.to)).toEqual(['open', 'closed'])
  // A minute after its last ping a phone gets no more rows; with no phone to get one, nothing is sent.
  const devices = await f.host.store.get('identity.devices') as { deviceId: string; lastPing?: number }[]
  devices.find(d => d.deviceId === 'open')!.lastPing = Date.now() - 61_000
  await f.host.store.set('identity.devices', devices)
  const count = batches.length
  await a.send([{ message: row }])
  expect(batches.length).toBe(count)
})

test('a reconciled restore reaches both phones when live updates are paused; the archive list only reaches its asker', async () => {
  const f = fixture()
  const asking = await f.phone('asking')
  const other = await f.phone('other', Date.now() - 120_000)
  await f.relay().ensureRoom()
  const frames: Envelope[] = []
  f.serve(async (_url, init) => {
    const batch = JSON.parse(String(init.body)) as Envelope[]
    frames.push(...batch)
    return stored(batch)
  })
  const transport = f.transport()
  const writer = relayLink({ now: Date.now, after: () => ({ cancel() {} }) }, () => false, transport.send)
  const restored: Message = { v: 1, type: 'session.changed', action: 'unarchive', result: 'done',
    sessionId: 'desktop', restoredIds: ['transcript'] }
  const list: Message = { v: 1, type: 'archived.list', requestId: 'list', sessions: [] }
  writer.link.now(restored)
  writer.link.now(list, 'asking')
  await writer.flush()
  expect(await Promise.all(frames.filter(f => f.to === 'asking').map(asking.open))).toEqual([restored, list])
  expect(await Promise.all(frames.filter(f => f.to === 'other').map(other.open))).toEqual([restored])
})

test('a writer leases one block of sequence numbers for all its phones, each seeing them rise', async () => {
  const f = fixture()
  const a = f.transport()
  for (const id of ['p0', 'p1', 'p2']) await f.phone(id)
  await f.relay().ensureRoom()
  const frames: Envelope[] = []
  f.serve(async (_url, init) => {
    const batch = JSON.parse(String(init.body))
    frames.push(...batch)
    return stored(batch)
  })
  await a.send([{ message: ping }, { message: ping }])
  await a.send([{ message: ping }])
  expect(new Set(frames.map(e => Math.floor(e.seq / 2 ** 20))).size).toBe(1)
  expect(await f.host.store.get('mirror.sequence')).toBe(1)
  for (const id of ['p0', 'p1', 'p2']) {
    const mine = frames.filter(e => e.to === id).map(e => e.seq)
    expect(mine.length).toBe(3)
    expect(mine).toEqual([...mine].sort((x, y) => x - y))
  }
})

// Routes (own-relay/move.ts): each phone is written to and read on the relay it was last heard on.
const old = 'https://old.example'

test('a route moves only on a fresh envelope that opens with the pair key, and never back off the relay in use', async () => {
  const f = fixture()
  const phone = await f.phone('phone')
  await f.relay().ensureRoom()
  await f.host.store.set('relay.room.' + old, { room, token: 'OLD' })
  await f.host.store.set('relay.phones', { phone: old })
  const mail = new Map<string, { rseq: number; envelope: unknown }[]>([[base, []], [old, []]])
  f.serve(async url => {
    if (url.pathname.endsWith('/send')) return response({ ok: true })
    const after = Number(url.searchParams.get('after'))
    return response({ notices: [], messages: mail.get(url.origin)!.filter(m => m.rseq > after) })
  })
  const hub = f.transport()
  const received: string[] = []
  const receive = async (_device: string, message: Message) => { received.push(message.type) }
  const route = async () => (await f.host.store.get('relay.phones') as Record<string, string>).phone
  // Taken on the old relay, where it listens: the route stays.
  const first = await phone.seal(ping, 3)
  mail.get(old)!.push({ rseq: 1, envelope: first })
  await hub.poll('hub', 3000, receive)
  await hub.othersRead()
  expect([received, await route()]).toEqual([['ping'], old])
  // On the relay in use: a forged copy and a replay of what was taken move nothing.
  mail.get(base)!.push({ rseq: 1, envelope: { ...first, ct: b64urlEncode(new Uint8Array(32)) } }, { rseq: 2, envelope: first })
  await hub.poll('hub', 3000, receive)
  await hub.othersRead()
  expect([received, await route()]).toEqual([['ping'], old])
  // A fresh one does: the phone listens there now.
  mail.get(base)!.push({ rseq: 3, envelope: await phone.seal(ping, 4) })
  await hub.poll('hub', 3000, receive)
  await hub.othersRead()
  expect([received, await route()]).toEqual([['ping', 'ping'], base])
  // No route points to the old relay now: the hub lets go of it.
  await hub.poll('hub', 3000, receive)
  await hub.othersRead()
  // Mail it left on the old relay, read late there for a phone still routed to it, is taken once but cannot move it back.
  await f.phone('other')
  await f.host.store.set('relay.phones', { phone: base, other: old })
  mail.get(old)!.push({ rseq: 2, envelope: await phone.seal(ping, 2 ** 20) })
  await hub.poll('hub', 3000, receive)
  await hub.othersRead()
  expect([received, await route()]).toEqual([['ping', 'ping', 'ping'], base])
})

test('each envelope goes to its phone\'s route only; one relay failing keeps none of the others from theirs', async () => {
  const f = fixture()
  await f.phone('moved')
  await f.phone('here')
  await f.phone('older')
  await f.relay().ensureRoom()
  await f.host.store.set('relay.room.' + old, { room, token: 'OLD' })
  await f.host.store.set('relay.phones', { moved: old, here: base })
  const batches: [string, string, string[]][] = []
  let isOldDown = false
  f.serve(async (url, init) => {
    const frames = JSON.parse(String(init.body)) as Envelope[]
    batches.push([url.origin, init.headers!.Authorization!, frames.map(e => e.to)])
    if (url.origin === old && isOldDown) return response({ error: 'relay-error' }, 500)
    return stored(frames)
  })
  const writer = f.transport()
  await writer.send([{ message: ping }])
  // Each relay with its own token there; a phone with no route (paired before routes were kept) on the relay in use.
  const byRelay = () => batches.map(([origin, auth, to]) => [origin, auth === 'Bearer OLD', to]).sort()
  expect(byRelay()).toEqual([[base, false, ['here', 'older']], [old, true, ['moved']]])
  // Decisions too, from the permission path.
  batches.length = 0
  const resolved: Message = { v: 1, type: 'decision.resolved', sessionId: 's', decisionId: 'd', answeredBy: 'computer' }
  await permissionTransport(f.host, base, f.identity, writer.keys).send(resolved)
  expect(byRelay()).toEqual([[base, false, ['here', 'older']], [old, true, ['moved']]])
  isOldDown = true
  batches.length = 0
  // Others got theirs: the send goes through, naming the phone its relay failed.
  await writer.send([{ message: ping }])
  expect(byRelay()).toEqual([[base, false, ['here', 'older']], [old, true, ['moved']]])
  expect(await permissionTransport(f.host, base, f.identity, writer.keys).send(resolved)).toEqual(['moved'])
  // Nothing went anywhere: it fails.
  await expect(permissionTransport(f.host, base, f.identity, writer.keys).sendTo(resolved, 'moved')).rejects.toThrow('relay-unreachable')
})

const third = 'https://third.example'
const request: Message = { v: 1, type: 'decision.request', sessionId: 's', decisionId: 'd', kind: 'command', text: 't',
  tool: 'Bash', choices: [{ choiceId: 'once', label: 'Yes' }], askedAt: 1 }

test('a decision reaches the phones on healthy relays though another phone\'s relay fails or is full, and names that phone', async () => {
  for (const status of [500, 503]) {
    const f = fixture()
    await f.phone('moved')
    await f.phone('here')
    await f.relay().ensureRoom()
    await f.host.store.set('relay.room.' + old, { room, token: 'OLD' })
    await f.host.store.set('relay.phones', { moved: old, here: base })
    const got: string[] = []
    f.serve(async (url, init) => {
      const frames = JSON.parse(String(init.body)) as Envelope[]
      if (url.origin === old) return response({ error: status === 503 ? 'relay-busy' : 'relay-error' }, status)
      got.push(...frames.map(e => url.origin + ' ' + e.to))
      return stored(frames)
    })
    const permission = permissionTransport(f.host, base, f.identity, f.transport().keys)
    expect(await permission.send(request)).toEqual(['moved'])
    expect(got).toEqual([base + ' here'])
    // Only the failed phone: no recipient got it, so the decision goes to the computer.
    await expect(permission.sendTo(request, 'moved')).rejects.toThrow()
  }
})

test('a route moves to a relay besides the one in use only when the phone was told to move there', async () => {
  const f = fixture()
  const phone = await f.phone('phone')
  await f.relay().ensureRoom()
  await f.host.store.set('relay.room.' + old, { room, token: 'OLD' })
  await f.host.store.set('relay.room.' + third, { room, token: 'THIRD' })
  await f.host.store.set('relay.phones', { phone: third })
  const mail = new Map<string, { rseq: number; envelope: unknown }[]>([[base, []], [old, []], [third, []]])
  f.serve(async url => {
    if (url.pathname.endsWith('/send')) return response({ ok: true })
    const after = Number(url.searchParams.get('after'))
    return response({ notices: [], messages: (mail.get(url.origin) ?? []).filter(m => m.rseq > after) })
  })
  const route = async () => (await f.host.store.get('relay.phones') as Record<string, string>).phone
  // `old` releases an envelope it held back, never taken: read there, it moves nothing.
  await f.host.store.set('relay.phones', { phone: third, other: old })
  await f.phone('other')
  mail.get(old)!.push({ rseq: 1, envelope: await phone.seal(ping, 5) })
  const hub = f.transport()
  const received: string[] = []
  await hub.poll('hub', 3000, async (_d, m) => { received.push(m.type) })
  await hub.othersRead()
  expect([received, await route()]).toEqual([['ping'], third])
  // Told to move to `old`: heard there, it moves.
  await f.host.store.set('relay.phones.told', { phone: [old] })
  mail.get(old)!.push({ rseq: 2, envelope: await phone.seal(ping, 6) })
  const next = f.transport()
  await hub.close()
  await next.poll('next', 3000, async (_d, m) => { received.push(m.type) })
  await next.othersRead()
  expect([received, await route()]).toEqual([['ping', 'ping'], old])
})

test('a hung relay elsewhere holds up no read of the relay in use, is read once at a time, and keeps its lease past a held read', async () => {
  const f = fixture()
  await f.phone('phone')
  await f.relay().ensureRoom()
  await f.host.store.set('relay.room.' + old, { room, token: 'OLD' })
  await f.host.store.set('relay.phones', { phone: old })
  const hung = deferred()
  const polls: string[] = []
  f.serve(async url => {
    if (url.pathname.endsWith('/send')) return response({ ok: true })
    polls.push(url.origin)
    if (url.origin === old) await hung.promise
    return response({ notices: [], messages: [] })
  })
  const hub = f.transport()
  expect(await hub.poll('hub', 3000, ignored)).toBe(true)
  expect(await hub.poll('hub', 3000, ignored)).toBe(true)
  expect(polls.filter(p => p === old).length).toBe(1)
  expect(polls.filter(p => p === base).length).toBe(2)
  // Its lease lasts past the longest read of the relay in use, a held one (25 s), whatever the pace here.
  const lease = await f.host.store.get('relay.hub.' + old) as { until: number }
  expect(lease.until - Date.now() > 25_000).toBe(true)
  hung.resolve()
  await hub.othersRead()
  await hub.close()
})

test('while a decision waits, a relay elsewhere is read every few seconds instead of once a minute', async () => {
  const f = fixture()
  await f.phone('phone')
  await f.relay().ensureRoom()
  await f.host.store.set('relay.room.' + old, { room, token: 'OLD' })
  await f.host.store.set('relay.phones', { phone: old })
  const polls: string[] = []
  f.serve(async url => {
    if (url.pathname.endsWith('/send')) return response({ ok: true })
    polls.push(url.origin)
    return response({ notices: [], messages: [] })
  })
  let shift = 0
  const hub = createTransport(f.host, f.identity, base, () => Date.now() + shift)
  await hub.poll('hub', 3000, ignored)
  await hub.othersRead()
  for (const isDeciding of [false, true]) {
    shift += 4_000
    polls.length = 0
    await hub.poll('hub', 3000, ignored, undefined, false, isDeciding)
    await hub.othersRead()
    expect([isDeciding, polls.includes(old)]).toEqual([isDeciding, isDeciding])
  }
  await hub.close()
})

test('the hub reads every relay a route points to, under its own lease, and lets go once none does', async () => {
  const f = fixture()
  const phone = await f.phone('phone')
  await f.relay().ensureRoom()
  await f.host.store.set('relay.room.' + old, { room, token: 'OLD' })
  await f.host.store.set('relay.phones', { phone: old })
  const polls: string[] = []
  const acks: string[] = []
  const late = await phone.seal(ping, 7)
  f.serve(async (url, init) => {
    if (url.pathname.endsWith('/send')) { acks.push(url.origin + ' ' + JSON.parse(String(init.body)).rseq); return response({ ok: true }) }
    polls.push(url.origin)
    return response({ notices: [], messages: url.origin === old && url.searchParams.get('after') === '0' ? [{ rseq: 9, envelope: late }] : [] })
  })
  const hub = f.transport()
  const received: string[] = []
  await hub.poll('hub', 3000, async (device, message) => { received.push(device + ' ' + message.type) })
  await hub.othersRead()
  expect(polls.sort()).toEqual([base, old].sort())
  // Taken from the old relay with its own read position, and acknowledged there.
  expect([received, acks]).toEqual([['phone ping'], [old + ' 9']])
  expect(await f.host.store.get('relay.inbox.' + old + '/' + room)).toMatchObject({ after: 9 })
  expect(await f.host.store.get('relay.hub.' + old)).toBeTruthy()
  // Without the helper's socket, a relay elsewhere is read once a minute, not at every poll.
  polls.length = 0
  await hub.poll('hub', 3000, ignored)
  await hub.othersRead()
  expect(polls).toEqual([base])
  // Heard on the relay in use: nothing points to the old relay, and the hub lets go of it.
  await f.host.store.set('relay.phones', { phone: base })
  polls.length = 0
  await hub.poll('hub', 3000, ignored)
  await hub.othersRead()
  expect(polls).toEqual([base])
  expect(await f.host.store.get('relay.hub.' + old)).toBe(undefined)
})
