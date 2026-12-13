import type { EngineInterface, HttpInit, On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { enableMirrorReader } from '../src/bridge/hub'
import { createRelayClient } from '../src/bridge/index'
import { computerInbox } from '../src/bridge/inbox'
import { lockCommands } from './compat-lock'
import { RelayError } from '../src/contracts/relay'
import { createIdentity } from '../src/identity/index'
import { b64urlDecode, b64urlEncode, exportPrivateKeyJwk } from '../src/vendor/deps.js'

const ROOM = '0123456789abcdef0123456789abcdef'
const BASE = 'https://relay.example'
const roomPath = '/v1/rooms/' + ROOM
const ok = { ok: true }

function response(body: object, status = 200) {
  return { value: { ok: status >= 200 && status < 300, status, text: JSON.stringify(body), headers: {} } }
}

// These unit tests exercise library entry points directly. Wire the testing kit's
// store handlers to a local host so separate client instances share its CAS state.
function fixture() {
  type Hook = (host: unknown, event: Record<string, unknown>) => { value?: unknown } | void
  const handlers = new Map<string, Hook>()
  mock.store(((name: string, handler: Hook) => handlers.set(name, handler)) as unknown as On)
  async function store(name: string, event: object) {
    const result = await handlers.get('store.' + name)!(undefined, structuredClone(event) as Record<string, unknown>)
    return structuredClone(name === 'get' && 'isVersioned' in event ? result : result?.value)
  }
  let wakeRoomCreator: (() => void) | undefined
  let afterSet: ((value: unknown) => void | Promise<void>) | undefined
  // A build before 2.1.335 guards its store writes with lock folders.
  const lock = lockCommands()
  const host = {
    store: {
      get: (key: string, options?: object) => store('get', { key, ...options }),
      async set(key: string, value: unknown, options?: object) {
        const result = await store('set', { key, value, ...options })
        wakeRoomCreator?.()
        await afterSet?.(value)
        return result
      },
      delete: (key: string, options?: object) => store('delete', { key, ...options }),
    },
    http: { fetch: async (url: string, init: HttpInit) => (await http({ url, init })).value },
    process: { run: (argv: string[]) => lock.run(argv) ?? processRun(argv) },
    fs: lock.fs,
    clock: {
      // The room creator's wait (200 ms) ends at the next store write; a lock's short pause just yields.
      sleep: (ms: number) => ms < 100 ? Promise.resolve() : new Promise<void>(resolve => { wakeRoomCreator = resolve }),
      // A clock that runs as fast as it is waited on, once what is under way settled, counting the time it let pass.
      after(ms: number, fn: () => void) {
        let isLive = true
        void (async () => {
          for (let i = 0; i < 200; i++) await Promise.resolve()
          if (!isLive) return
          waited += ms
          await passed?.(waited)
          if (isLive) fn()
        })()
        return { cancel() { isLive = false } }
      },
    },
  } as unknown as EngineInterface
  let waited = 0
  let passed: ((total: number) => void | Promise<void>) | undefined
  let http: (e: { url: string; init: HttpInit }) => ReturnType<typeof response> | Promise<ReturnType<typeof response>> =
    () => { throw new Error('unexpected HTTP request') }
  let processRun: (argv: string[]) => { exitCode: number; stdout: string } =
    () => { throw new Error('unexpected process') }
  const identity = createIdentity(host)
  return { host, identity, client: () => createRelayClient(host, identity, BASE),
    /** How long the clock was asked to pass so far, and what happens as it passes. */
    clock: { waited: () => waited, onPass: (handler: typeof passed) => { passed = handler } },
    onStoreWrite: (handler: typeof afterSet) => { afterSet = handler },
    http: (handler: typeof http) => { http = handler },
    process: (handler: typeof processRun) => { processRun = handler } }
}

function device(deviceId: string) {
  return { deviceId, label: deviceId, publicKey: 'public', addedAt: 1, ticketId: 'ticket', ticketSecret: 'secret' }
}

test('machine identity survives a reload and simultaneous device edits retain both records', async () => {
  const { identity, host } = fixture()
  const other = createIdentity(host)
  const [one, two] = await Promise.all([identity.machineKeys(), other.machineKeys()])
  expect(one.publicKey === two.publicKey).toBe(true)
  expect((await exportPrivateKeyJwk(one.privateKey)).d === (await exportPrivateKeyJwk(two.privateKey)).d).toBe(true)
  await Promise.all([identity.addDevice(device('a')), other.addDevice(device('b'))])
  expect((await other.devices()).map(d => d.deviceId).sort()).toEqual(['a', 'b'])
  await identity.removeDevice('a')
  expect(await other.devices()).toEqual([device('b')])
})

test('computer name is trimmed, uppercased and bounded, with fallback on failure', async () => {
  const { identity, process } = fixture()
  let exitCode = 0
  process(argv => {
    expect(argv).toEqual(['hostname'])
    return { exitCode, stdout: ' abcdefghijklmnopqrstuvwxyz\n' }
  })
  expect(await identity.computerName()).toBe('ABCDEFGHIJKLMNOPQRSTUVWX')
  exitCode = 1
  expect(await identity.computerName()).toBe('This computer')
})

test('creates a room once, hashes decoded bytes and authenticates every protected route', async () => {
  const { client, http } = fixture()
  let creates = 0
  let registered = ''
  const routes: string[] = []
  http(async e => {
    const path = new URL(e.url).pathname
    const init = e.init!
    const body = JSON.parse(String(init.body ?? '{}'))
    expect(init.redirect).toBe('manual')
    if (path === '/v1/rooms') {
      creates++
      expect(Object.keys(body)).toEqual(['computerTokenHash'])
      registered = body.computerTokenHash
      return response({ room: ROOM }, 201)
    }
    routes.push(init.method + ' ' + path)
    const token = init.headers!.Authorization!.slice(7)
    const bytes = b64urlDecode(token)
    expect(bytes.length).toBe(32)
    expect(b64urlEncode(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))) === registered).toBe(true)
    expect(init.headers!['X-Afar-Id']).toBe('computer')
    if (path.endsWith('/tickets')) expect(body).toEqual({ ticketId: 'ticket', expiresAt })
    if (path.endsWith('/reply')) expect(body).toEqual({ sealed: 'sealed' })
    if (path.endsWith('/devices')) expect(body).toEqual({ deviceId: 'phone', deviceTokenHash: 'hash' })
    return response(ok)
  })
  const expiresAt = Date.now() + 60_000
  const relay = client()
  const pair = await Promise.all([relay.ensureRoom(), relay.ensureRoom(), client().ensureRoom()])
  expect(pair[0]).toEqual({ relay: BASE, room: ROOM, computerId: 'computer' })
  expect(await client().ensureRoom()).toEqual(pair[0])
  await relay.openTicket('ticket', expiresAt)
  await relay.sendReply('ticket', 'sealed')
  await relay.registerDevice('phone', 'hash')
  await relay.revokeDevice('phone')
  expect(creates).toBe(1)
  expect(routes).toEqual(['POST ' + roomPath + '/tickets', 'POST /v1/tickets/ticket/reply',
    'POST ' + roomPath + '/devices', 'DELETE ' + roomPath + '/devices/phone'])
})

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

test('one poll dispatches sealed hellos, preserves another ticket and resumes after the ACK', async () => {
  const { client, http } = fixture()
  const queries: string[] = []
  const acks: number[] = []
  const first = deferred<void>()
  const page = deferred<object>()
  http(async e => {
    const url = new URL(e.url)
    if (url.pathname === '/v1/rooms') return response({ room: ROOM })
    if (url.pathname.endsWith('/send')) {
      const ack = JSON.parse(String(e.init?.body))
      expect(ack.t).toBe('ack')
      acks.push(ack.rseq)
      return response(ok)
    }
    queries.push(url.search)
    if (queries.length === 1) { first.resolve(); return response(await page.promise) }
    return response({ notices: [], messages: [{ t: 'hello', ticketId: 'd', rseq: 4, sealed: 'four' }] })
  })
  const signal = new AbortController().signal
  const a = client().waitForHello('a', signal)
  await first.promise
  const b = client().waitForHello('b', signal)
  page.resolve({ notices: [], messages: ['a', 'b', 'c'].map((ticketId, i) =>
    ({ t: 'hello', ticketId, rseq: i + 1, sealed: ticketId + '-sealed' })) })
  expect(await Promise.all([a, b])).toEqual(['a-sealed', 'b-sealed'])
  expect(await client().waitForHello('c', signal)).toBe('c-sealed')
  expect(await client().waitForHello('d', signal)).toBe('four')
  expect(acks).toEqual([3, 4])
  expect(queries).toEqual(['?after=0&wait=25', '?after=3&wait=25'])
})

test('abort releases an outstanding poll and discards its late response', async () => {
  const { client, http } = fixture()
  const started = deferred<void>()
  const page = deferred<object>()
  let requests = 0
  http(async e => {
    requests++
    if (new URL(e.url).pathname === '/v1/rooms') return response({ room: ROOM })
    started.resolve()
    return response(await page.promise)
  })
  const stop = new AbortController()
  const wait = client().waitForHello('a', stop.signal)
  await started.promise
  stop.abort()
  expect(await wait).toBe(undefined)
  expect(await client().waitForHello('a', stop.signal)).toBe(undefined)
  page.resolve({ notices: [], messages: [{ t: 'hello', ticketId: 'a', rseq: 1, sealed: 'late' }] })
  expect(requests).toBe(2)
})

test('maps relay failures to stable codes and can retry a failed first use', async () => {
  const { client, http } = fixture()
  let status = 503
  let error = 'relay-busy'
  http(() => {
    if (status === 200) return response({ room: ROOM })
    if (status === 0) throw new Error('network failure')
    return response({ error }, status)
  })
  const relay = client()
  async function failure(action: Promise<unknown>) {
    try { await action } catch (e) { if (e instanceof RelayError) return e.code }
    return undefined
  }
  expect(await failure(relay.ensureRoom())).toBe('relay-busy')
  status = 429
  error = 'rate-limited'
  expect(await failure(relay.ensureRoom())).toBe('room-limit')
  status = 200
  await relay.ensureRoom()
  status = 409
  error = 'ticket-used'
  expect(await failure(relay.sendReply('a', 'sealed'))).toBe('ticket-used')
  status = 404
  error = 'not-found'
  expect(await failure(relay.sendReply('a', 'sealed'))).toBe('ticket-expired')
  // A phone the relay no longer has is already revoked: that is success.
  expect(await failure(relay.revokeDevice('a'))).toBe(undefined)
  error = 'forbidden'
  status = 403
  expect(await failure(relay.revokeDevice('a'))).toBe('relay-unreachable')
  status = 404
  error = 'not-found'
  expect(await failure(relay.openTicket('a', Date.now() - 1))).toBe('ticket-expired')
  status = 0
  expect(await failure(relay.openTicket('a', Date.now() + 1000))).toBe('relay-unreachable')
  // A full room, and a ticket longer than an older relay takes, each named, so pairing answers each as it is.
  status = 409
  error = 'ticket-cap'
  expect(await failure(relay.openTicket('a', Date.now() + 1000))).toBe('ticket-cap')
  status = 400
  error = 'invalid-request'
  expect(await failure(relay.openTicket('a', Date.now() + 600_000))).toBe('ticket-refused')
  expect(await failure(relay.sendReply('a', 'sealed'))).toBe('relay-unreachable')
})

test('a staged hello reaches a new waiter while the shared reader is still polling', async () => {
  const { client, http } = fixture()
  const second = deferred<void>()
  const release = deferred<void>()
  let polls = 0
  http(async e => {
    if (e.url.endsWith('/rooms')) return response({ room: ROOM })
    if (e.url.endsWith('/send')) return response(ok)
    polls++
    const ticketId = polls === 1 ? 'b' : 'a'
    if (polls === 2) { second.resolve(); await release.promise }
    return response({ notices: [], messages: [{ t: 'hello', rseq: polls, ticketId, sealed: ticketId }] })
  })
  const signal = new AbortController().signal
  const a = client().waitForHello('a', signal)
  await second.promise
  expect(await client().waitForHello('b', signal)).toBe('b')
  expect(polls).toBe(2)
  release.resolve()
  expect(await a).toBe('a')
})

test('aborting during the conditional delivery write leaves the acknowledged hello available', async () => {
  const { client, http, onStoreWrite } = fixture()
  const stop = new AbortController()
  const restored = deferred<void>()
  let polls = 0
  http(e => {
    if (e.url.endsWith('/rooms')) return response({ room: ROOM })
    if (e.url.endsWith('/send')) return response(ok)
    polls++
    return response({ notices: [], messages: [{ t: 'hello', rseq: 1, ticketId: 'a', sealed: 'sealed' }] })
  })
  onStoreWrite(value => {
    const inbox = value as { after?: number; hellos?: { sealed?: string }[] }
    if (inbox.after !== 1) return
    if (!inbox.hellos?.[0]?.sealed) stop.abort()
    else if (stop.signal.aborted) restored.resolve()
  })
  expect(await client().waitForHello('a', stop.signal)).toBe(undefined)
  await restored.promise
  expect(await client().waitForHello('a', new AbortController().signal)).toBe('sealed')
  expect(polls).toBe(1)
})

test('a hello behind an envelope does not acknowledge or replay the envelope', async () => {
  const { client, http } = fixture()
  let acks = 0
  http(e => {
    if (e.url.endsWith('/rooms')) return response({ room: ROOM })
    if (e.url.endsWith('/send')) { acks++; return response(ok) }
    return response({ notices: [], messages: [
      { rseq: 1, envelope: { ct: 'opaque' } },
      { rseq: 2, t: 'hello', ticketId: 'a', sealed: 'sealed' },
    ] })
  })
  expect(await client().waitForHello('a', new AbortController().signal)).toBe('sealed')
  expect(acks).toBe(0)
})

test('an invalid relay setting reaches the caller as an asynchronous pairing failure', async () => {
  const { host, identity } = fixture()
  const relay = createRelayClient(host, identity, 'invalid relay setting')
  await expect(relay.ensureRoom()).rejects.toThrow('relay-unreachable')
})

test('a failed shared poll cannot discard a hello being claimed from the cache', async () => {
  const { client, http, onStoreWrite } = fixture()
  const polling = deferred<void>()
  const failPoll = deferred<void>()
  const claimed = deferred<void>()
  const finishWrite = deferred<void>()
  const restored = deferred<void>()
  let polls = 0
  http(async e => {
    if (e.url.endsWith('/rooms')) return response({ room: ROOM })
    if (e.url.endsWith('/send')) return response(ok)
    if (++polls === 1) return response({ notices: [], messages: [
      { rseq: 1, t: 'hello', ticketId: 'b', sealed: 'sealed' },
    ] })
    polling.resolve()
    await failPoll.promise
    throw new Error('network failure')
  })
  const signal = new AbortController().signal
  const a = client().waitForHello('a', signal)
  await polling.promise
  onStoreWrite(async value => {
    const inbox = value as { hellos?: { sealed?: string }[] }
    if (inbox.hellos?.[0]?.sealed) restored.resolve()
    else { claimed.resolve(); await finishWrite.promise }
  })
  const b = client().waitForHello('b', signal)
  await claimed.promise
  const results = Promise.allSettled([a, b])
  failPoll.resolve()
  expect((await results).map(r => r.status)).toEqual(['rejected', 'rejected'])
  finishWrite.resolve()
  await restored.promise
  expect(await client().waitForHello('b', signal)).toBe('sealed')
})

test('the Pair tab hears its hello within a second while another session holds the room at its own pace', async () => {
  // The Pair tab's session with its own mirror, and one without: either way another session's hub holds the room.
  for (const hasMirror of [true, false]) {
    const { host, client, http, clock } = fixture()
    await host.store.set('relay.hub.' + BASE, { owner: 'another-session', kind: 'mirror', until: Date.now() + 600_000, retryAt: 0 })
    const stopMirror = hasMirror ? enableMirrorReader(BASE) : () => {}
    const said = deferred<void>()
    const acks: number[] = []
    const hello = { rseq: 7, t: 'hello', ticketId: 'a', sealed: 'sealed' }
    http(async e => {
      const url = new URL(e.url)
      if (url.pathname === '/v1/rooms') return response({ room: ROOM })
      if (url.pathname.endsWith('/send')) { acks.push(JSON.parse(String(e.init?.body)).rseq); return response(ok) }
      expect(url.searchParams.get('wait')).toBe('25')
      await said.promise
      return response({ notices: [], messages: [{ rseq: 6, envelope: { ct: 'for the hub' } }, hello] })
    })
    // The hub stages hellos a minute after they came, as an idle or stalled one did on the owner's computer.
    const inbox = computerInbox(host, 'relay.inbox.' + BASE + '/' + ROOM)
    clock.onPass(async total => { if (total >= 60_000) await inbox.stage({ messages: [hello], notices: [] }, 6) })
    const wait = client().waitForHello('a', new AbortController().signal)
    said.resolve()
    expect(await wait).toBe('sealed')
    expect(clock.waited() < 1000).toBe(true)
    // Only read: the envelope and the hello stay the hub's to take and acknowledge.
    expect(acks).toEqual([])
    expect(await inbox.read()).toMatchObject({ after: 0, pendingAck: 0 })
    stopMirror()
  }
})
