import type { EngineInterface, HttpInit, On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import { HERE_RECORD } from '../src/bridge/http'
import { hubHelper, socketHub, type SocketState } from '../src/bridge/socket'
import { acceptAtSetup, ACCEPTED_KEY } from '../src/browser/helper-trust'
import { createIdentity } from '../src/identity/index'
import { isLive, relayLink } from '../src/mirror/link'
import { createTransport, FAST_TEXT_PACE_MS, SOCKET_LEASE_MS, TAKEOVER_MS, TEXT_PACE_MS } from '../src/mirror/transport'
import { HERE_KEY } from '../src/own-relay/home'
import { createTicket, derivePairing, exportPublicKey, generateKeyPair, open, seal, type Envelope, type Message } from '../src/vendor/deps.js'
import { sha256Hex } from './browser-fakes'
import { lockCommands } from './compat-lock'

// The room's WebSocket held by the helper (bridge/socket.ts), and the held
// poll on a relay this computer runs (bridge/http.ts wireBase): phones'
// messages reach the computer the moment the relay has them, and polling
// carries on whenever neither can.

const base = 'https://socket.example'
const room = '0123456789abcdef0123456789abcdef'
const ping = { v: 1, type: 'ping' } as const
const stateKey = 'socket.state.' + base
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
  return { stream, push(line: object) { queue.push(JSON.stringify(line) + '\n'); wake?.() },
    end() { ended = true; wake?.() }, isEnded: () => ended }
}

/** The helper AFAR_CORE_BIN names, and the bytes the person accepted it with (browser/helper-trust.ts). */
const CORE = 'C:/afar/afar-core.exe'
const BUILD = 'MZ a developer build of afar-core'

/** `bytes`: what the helper holds now; `accepted: false`, nobody said yes to it on this computer. */
async function fixture(options: { helper?: boolean; accepted?: boolean; bytes?: string } = {}) {
  type Hook = (host: unknown, event: Record<string, unknown>) => { value?: unknown } | void
  const handlers = new Map<string, Hook>()
  mock.store(((name: string, handler: Hook) => handlers.set(name, handler)) as unknown as On)
  async function store(name: string, event: object) {
    const result = await handlers.get('store.' + name)!(undefined, structuredClone(event) as Record<string, unknown>)
    return structuredClone(name === 'get' && 'isVersioned' in event ? result : result?.value)
  }
  const lock = lockCommands()
  const out = stdout()
  const spawned: { argv: readonly string[]; input?: string }[] = []
  // The helper's loopback API, and the relay: polls by URL, batches sent.
  const helper = { sent: [] as Frame[][], acks: [] as unknown[], shutdowns: 0, refuse: false }
  const bytes = options.bytes ?? BUILD
  const asked: string[] = []
  const polls: { url: URL; timeoutMs?: number }[] = []
  const relayed: Frame[][] = []
  const sentTo: string[] = []
  let inbox: { rseq: number; envelope: Frame }[] = []
  const host = {
    store: {
      get: (key: string, opts?: object) => store('get', { key, ...opts }),
      set: (key: string, value: unknown, opts?: object) => store('set', { key, value, ...opts }),
      delete: (key: string, opts?: object) => store('delete', { key, ...opts }),
    },
    clock: { after: () => ({ cancel() {} }), every: () => ({ cancel() {} }), sleep: async () => {} },
    env: { get: async (name: string) => ({ TEMP: 'C:\\Temp', ...(options.helper !== false && { AFAR_CORE_BIN: CORE }) } as Record<string, string>)[name] },
    ui: { log() {}, ask: async (question: string) => { asked.push(question); throw new Error('dismissed') } },
    process: {
      run: async (argv: string[]) => lock.run(argv) ?? { exitCode: 127, stdout: '', stderr: '' },
      hookEnv: async () => ({ CLAUDE_PID: '4242', CLAUDE_PLUGIN_DATA: 'C:\\data\\afar' }),
      spawn: (request: { argv: readonly string[]; input?: string }) => {
        spawned.push(request)
        out.push({ type: 'ready', port: 5151, token: 'socket-token', helperVersion: '0.1.0', protocolVersion: 1 })
        return out.stream
      },
    },
    fs: {
      ...lock.fs,
      // The helper's bytes, hashed before a hub runs it.
      stat: async (path: string) => path === CORE ? { kind: 'file', size: bytes.length, mtimeMs: 0, isLink: false } : lock.fs.stat(path),
      read: async (path: string, how: { offset?: number; length?: number }) => {
        if (path !== CORE) throw new Error('ENOENT ' + path)
        const offset = how.offset ?? 0
        return { base64: btoa(bytes.slice(offset, how.length === undefined ? undefined : offset + how.length)) }
      },
    },
    http: { async fetch(input: string, init: HttpInit & { timeoutMs?: number }) {
      const url = new URL(input)
      const body = init.body ? JSON.parse(String(init.body)) : undefined
      if (url.host === '127.0.0.1:5151') {
        expect(init.headers?.authorization).toBe('Bearer socket-token')
        if (url.pathname === '/v1/send') {
          if (helper.refuse) return response({}, 429)
          helper.sent.push(body)
          return response({}, 202)
        }
        if (url.pathname === '/v1/ack') { helper.acks.push(body); return response({}, 204) }
        if (url.pathname === '/v1/shutdown') helper.shutdowns += 1
        return response({}, 204)
      }
      if (url.pathname === '/v1/rooms') return response({ room }, 201)
      if (url.pathname.endsWith('/send')) {
        if (!Array.isArray(body)) return response({ ok: true })
        relayed.push(body)
        sentTo.push(url.host)
        return response(body.map((f: Frame, i: number) => ({ t: 'stored', from: 'computer', seq: f.seq, rseq: i + 1 })))
      }
      polls.push({ url, ...(init.timeoutMs !== undefined && { timeoutMs: init.timeoutMs }) })
      const after = Number(url.searchParams.get('after'))
      return response({ messages: inbox.filter(m => m.rseq > after), notices: [] })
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
  return { host, identity, phone, out, spawned, asked, helper, polls, relayed, sentTo, transport: () => createTransport(host, identity, base),
    fromRelay: (frames: Frame[]) => { inbox = frames.map((envelope, i) => ({ rseq: i + 1, envelope })) } }
}

/** Lets the helper's stream and the hub's promises run until `check` holds. */
async function until(check: () => boolean | Promise<boolean>) {
  for (let i = 0; i < 4000 && !(await check()); i++) await (i % 50 === 49 ? turn() : Promise.resolve())
  expect(await check()).toBe(true)
}

declare const setTimeout: (run: () => void, ms: number) => unknown
/** One turn of the event loop: the SHA-256 of the helper, which a hub checks before it starts it, finishes on one, never between promises. */
const turn = () => new Promise<void>(resolve => { setTimeout(resolve, 0) })

async function connected(f: Awaited<ReturnType<typeof fixture>>) {
  await until(() => f.spawned.length === 1)
  f.out.push({ type: 'connection', state: 'reconnecting' })
  f.out.push({ type: 'connection', state: 'live' })
  await until(async () => (await f.host.store.get(stateKey) as SocketState | undefined)?.live === true)
}

test('the hub starts the helper with the room token on stdin, takes phones\' messages from its socket, and stops polling while it is connected', async () => {
  const f = await fixture()
  const phone = await f.phone('phone')
  const t = f.transport()
  const received: Message[] = []
  const receive = async (_device: string, message: Message) => { received.push(message) }
  expect(await t.poll('hub', 3000, receive)).toBe(true)
  await connected(f)
  const { token } = await f.host.store.get('relay.room.' + base) as { token: string }
  expect(f.spawned[0]!.argv).toEqual(['C:/afar/afar-core.exe', 'serve', '--data', 'C:\\data\\afar', '--relay', base, '--room', room, '--parent-pid', '4242'])
  expect(f.spawned[0]!.input).toBe(token + '\n')
  expect(f.spawned[0]!.argv.join(' ')).not.toContain(token)
  // Connected: the hub renews its lease every few seconds and asks the relay nothing; text goes four times a second.
  expect(await t.pace(15_000)).toEqual({ intervalMs: SOCKET_LEASE_MS, isHeld: false })
  expect(t.textPace()).toBe(FAST_TEXT_PACE_MS)
  f.out.push({ type: 'frame', rseq: 1, envelope: await phone.seal(ping, 10) })
  await until(() => f.helper.acks.length === 1)
  expect(received).toEqual([ping])
  expect(f.helper.acks).toEqual([{ rseq: 1 }])
  await until(async () => (await f.host.store.get('relay.inbox.' + base + '/' + room) as { after: number }).after === 1)
  const polled = f.polls.length
  expect(await t.poll('hub', SOCKET_LEASE_MS, receive)).toBe(false)
  expect(f.polls.length).toBe(polled)
  // The same message again (a reconnect resends what was not acknowledged) is not handled twice.
  f.out.push({ type: 'frame', rseq: 2, envelope: await phone.seal(ping, 10) })
  await until(() => f.helper.acks.length === 2)
  expect(received).toEqual([ping])
  // The relay refused a message (a phone that unpaired itself): sessions send by HTTP a while, which sets it aside.
  await t.send([{ message: ping }])
  expect([f.helper.sent.length, f.relayed.length]).toEqual([1, 0])
  f.out.push({ type: 'error', code: 'relay-message', message: 'The relay rejected a message.' })
  await until(async () => (await f.host.store.get(stateKey) as SocketState).refusedAt !== undefined)
  await t.send([{ message: ping }])
  expect([f.helper.sent.length, f.relayed.length]).toEqual([1, 1])
  await t.pace(15_000)
  expect(t.textPace()).toBe(TEXT_PACE_MS)
  await t.close()
  await until(() => f.helper.shutdowns === 1)
  expect(f.out.isEnded()).toBe(true)
  await until(async () => await f.host.store.get(stateKey) === undefined)
})

test('every session sends on the helper\'s socket while it is connected, and by HTTP when it is not, refuses or went quiet', async () => {
  const f = await fixture()
  const phone = await f.phone('phone')
  const t = f.transport()
  const live: SocketState = { port: 5151, token: 'socket-token', owner: 'another-hub', live: true, at: Date.now() }
  await f.host.store.set(stateKey, live)
  await t.send([{ message: ping }])
  expect(f.relayed).toEqual([])
  expect(await phone.open(f.helper.sent[0]![0]!)).toEqual(ping)
  f.helper.refuse = true
  await t.send([{ message: ping }])
  expect(f.relayed.length).toBe(1)
  f.helper.refuse = false
  await f.host.store.set(stateKey, { ...live, live: false })
  await t.send([{ message: ping }])
  await f.host.store.set(stateKey, { ...live, at: Date.now() - 60_000 })
  await t.send([{ message: ping }])
  expect([f.helper.sent.length, f.relayed.length]).toEqual([1, 3])
  await t.close()
})

test('a pairing hello on the socket is kept for the pairing, and a message the session could not take is read again by poll', async () => {
  const f = await fixture()
  const phone = await f.phone('phone')
  const t = f.transport()
  let isTaking = false
  const received: Message[] = []
  const receive = async (_device: string, message: Message) => {
    if (!isTaking) return false as const
    received.push(message)
  }
  await t.poll('hub', 3000, receive)
  await connected(f)
  f.out.push({ type: 'notice', rseq: 1, notice: { rseq: 1, t: 'hello', ticketId: 'ticket-1', sealed: 'sealed.hello' } })
  await until(() => f.helper.acks.length === 1)
  const kept = await f.host.store.get('relay.inbox.' + base + '/' + room) as { hellos: { ticketId: string; sealed?: string }[] }
  expect(kept.hellos.map(h => [h.ticketId, h.sealed])).toEqual([['ticket-1', 'sealed.hello']])
  // Not taken now: nothing is acknowledged, and the hub's next read goes to the relay, which still holds it.
  const envelope = await phone.seal(ping, 20)
  f.out.push({ type: 'frame', rseq: 2, envelope })
  for (let i = 0; i < 200; i++) await Promise.resolve()
  expect(f.helper.acks.length).toBe(1)
  isTaking = true
  f.fromRelay([envelope, envelope])
  const polled = f.polls.length
  expect(await t.poll('hub', SOCKET_LEASE_MS, receive)).toBe(true)
  expect(f.polls.length).toBe(polled + 1)
  expect(received).toEqual([ping])
  await t.close()
})

test('with no helper for this computer nothing starts, and a helper that ends hands reading back to polls', async () => {
  const none = await fixture({ helper: false })
  await none.phone('phone')
  const t = none.transport()
  await t.poll('hub', 3000, async () => {})
  for (let i = 0; i < 200; i++) await Promise.resolve()
  expect(none.spawned).toEqual([])
  expect(await t.pace(3000)).toEqual({ intervalMs: 3000, isHeld: false })
  expect(t.textPace()).toBe(TEXT_PACE_MS)
  await t.close()

  const f = await fixture()
  await f.phone('phone')
  const hub = f.transport()
  await hub.poll('hub', 3000, async () => {})
  await connected(f)
  f.out.end()
  await until(async () => await f.host.store.get(stateKey) === undefined)
  expect(await hub.pace(3000)).toEqual({ intervalMs: 3000, isHeld: false })
  const polled = f.polls.length
  expect(await hub.poll('hub', 3000, async () => {})).toBe(true)
  expect(f.polls.length).toBe(polled + 1)
  await hub.close()
})

test('a relay this computer runs is read and written on its loopback port, by a poll that waits for mail', async () => {
  expect(HERE_RECORD).toBe(HERE_KEY)
  const f = await fixture()
  await f.phone('phone')
  await f.host.store.set(HERE_RECORD, { base: base + '/', port: 8788 })
  const t = f.transport()
  expect(await t.poll('hub', 0, async () => {})).toBe(true)
  const read = f.polls.at(-1)!
  expect([read.url.host, read.url.searchParams.get('wait'), read.timeoutMs]).toEqual(['127.0.0.1:8788', '20', 25_000])
  expect(await t.pace(60_000)).toEqual({ intervalMs: 0, isHeld: true })
  expect(t.textPace()).toBe(FAST_TEXT_PACE_MS)
  // Free and at once: no helper, and the computer's sends skip the trip out through Funnel.
  expect(f.spawned).toEqual([])
  await t.send([{ message: ping }])
  expect(f.sentTo).toEqual(['127.0.0.1:8788'])
  await t.close()
})

test('on a relay here another session looks for the lease each second, and reads at once when the hub ends', async () => {
  const f = await fixture()
  await f.phone('phone')
  await f.host.store.set(HERE_RECORD, { base, port: 8788 })
  const hub = f.transport(), other = f.transport()
  expect(await hub.poll('hub', 0, async () => {})).toBe(true)
  // An idle computer's pace would be a minute: the session that is not the hub looks each second instead.
  expect(await other.poll('other', 60_000, async () => {})).toBe(false)
  expect(await other.pace(60_000)).toEqual({ intervalMs: TAKEOVER_MS, isHeld: false })
  await hub.close()
  const polled = f.polls.length
  expect(await other.poll('other', TAKEOVER_MS, async () => {})).toBe(true)
  expect(f.polls.length).toBe(polled + 1)
  expect(await other.pace(60_000)).toEqual({ intervalMs: 0, isHeld: true })
  await other.close()
})

// The stand-in computer reports no OS, so the pinned release has no build for it.
const NO_BUILD = 'Afar has no Chrome helper built for this computer. Set AFAR_CORE_BIN to the full path of an afar-core built for it.'

test('the hub runs only the accepted helper build and asks nothing; until then phones keep the relay', async () => {
  // Never accepted: never started, and with no pinned release installed the hub reads the room by poll, as with no helper at all.
  for (const f of [await fixture({ accepted: false }), await fixture({ bytes: 'MZ rebuilt since it was accepted' })]) {
    expect(await hubHelper(f.host)).toEqual({ problem: NO_BUILD })
    await f.phone('phone')
    const t = f.transport()
    expect(await t.poll('hub', 3000, async () => {})).toBe(true)
    for (let i = 0; i < 5; i++) await turn()
    expect([f.spawned, f.asked]).toEqual([[], []])
    expect(await t.pace(3000)).toEqual({ intervalMs: 3000, isHeld: false })
    await t.close()
  }
  // The unchanged, accepted build still starts.
  const f = await fixture()
  expect(await hubHelper(f.host)).toEqual({ binary: CORE })
  const hub = socketHub(f.host, base, 'owner', { room: async () => ({ room, token: 'T' }), arrived: async () => true })
  hub.ensure()
  await until(() => f.spawned.length === 1)
  expect([f.spawned[0]!.argv[0], f.asked]).toEqual([CORE, []])
  hub.stop()
})

test('the server setup\'s --core-bin is the yes for the path the host\'s AFAR_CORE_BIN names, and only that one', async () => {
  const f = await fixture({ accepted: false })
  expect(await acceptAtSetup(f.host, '/tmp/other-afar-core')).toMatchObject({ error: 'not-named' })
  expect(await hubHelper(f.host)).toEqual({ problem: NO_BUILD })
  expect(await acceptAtSetup(f.host, CORE)).toEqual({ text: `Afar runs its helper from ${CORE} now.`, isNew: true })
  expect(await f.host.store.get(ACCEPTED_KEY)).toEqual({ path: CORE, sha256: await sha256Hex(btoa(BUILD)) })
  expect(await hubHelper(f.host)).toEqual({ binary: CORE })
  // Run again, the setup changes nothing and restarts nothing.
  expect(await acceptAtSetup(f.host, CORE)).toEqual({ text: `Afar runs its helper from ${CORE}.` })
  expect(f.asked).toEqual([])
  // A host started without AFAR_CORE_BIN accepts nothing.
  const none = await fixture({ helper: false, accepted: false })
  expect(await acceptAtSetup(none.host, CORE)).toMatchObject({ error: 'not-named' })
  expect(await none.host.store.get(ACCEPTED_KEY)).toBeUndefined()
})

test('a streaming reply\'s text goes at the pace the way to the phones allows', () => {
  let now = 0
  const timers: number[] = []
  const clock = { now: () => now, after: (ms: number) => { timers.push(ms); return { cancel() {} } } }
  const delta = (text: string) => ({ v: 1, type: 'turn.delta', sessionId: 's', rowId: 'r', text } as const)
  expect(FAST_TEXT_PACE_MS).toBeLessThanOrEqual(100)
  for (const [pace, wait] of [[FAST_TEXT_PACE_MS, FAST_TEXT_PACE_MS - 20], [TEXT_PACE_MS, TEXT_PACE_MS - 20]] as const) {
    timers.length = 0
    now = 0
    const { link } = relayLink(clock, () => true, async () => {}, () => pace)
    link.paced(delta('a'), 'turn-' + pace)
    now = 20
    link.paced(delta('b'), 'turn-' + pace)
    expect(timers.filter(ms => ms > 0)).toEqual([wait])
  }
})

test('a busy relay pauses live rows to open phones, except when every open phone is on its direct link', () => {
  expect(isLive(true, false, false)).toBe(true)
  expect(isLive(true, true, false)).toBe(false)
  expect(isLive(true, true, true)).toBe(true)
  expect(isLive(false, false, true)).toBe(false)
})

test('a socket to the relay this computer runs dials its loopback port, not its public address', async () => {
  const f = await fixture()
  const home = 'https://box.tail1.ts.net'
  await f.host.store.set(HERE_RECORD, { base: home, port: 8788 })
  const hub = socketHub(f.host, home, 'owner', { room: async () => ({ room, token: 'HOME' }), arrived: async () => true })
  hub.ensure()
  await until(() => f.spawned.length === 1)
  expect(f.spawned[0]!.argv.slice(4, 6)).toEqual(['--relay', 'http://127.0.0.1:8788'])
  hub.stop()
})
