import type { EngineInterface, HttpInit } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { hubLease } from '../src/bridge/hub'
import { BUILD_ID, installedBuild, isOldCode } from '../src/build'
import { createIdentity } from '../src/identity/index'
import { registry, type Member } from '../src/mirror/registry'
import { createTransport } from '../src/mirror/transport'
import { OLD_CODE, updateRelayNow } from '../src/own-relay/upgrade'
import { codeCheck, RELOAD_FIX } from '../src/setup/doctor'
import { createTicket, derivePairing, exportPublicKey, generateKeyPair, seal, type Envelope } from '../src/vendor/deps.js'
import { localStore } from './mirror-store'

// After an update, sessions on the code the plugin folder holds run beside
// sessions still on older code until /reload-plugins. The folder's build id
// (hooks/build-id.txt) decides: a session on it takes the hub from one on older
// code at once, the older hub stops serving at its next renewal, a message is
// handled once, and the older session neither updates the relay here nor
// hides from /afar doctor.

const base = 'https://mirror.example'
const room = '0123456789abcdef0123456789abcdef'
const OLD = 'aaaaaaaaaaaa'
const NEW = 'bbbbbbbbbbbb'
const key = 'relay.hub.' + base
let roots = 0

function response(value: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, text: JSON.stringify(value), headers: {} }
}

/** One computer's store and relay, with the plugin folder holding `installed` (none: unreadable). */
function computer(installed: string | undefined) {
  const store = localStore()
  // Each computer its own folder: the folder's id is looked at once per 30 seconds.
  const root = 'C:\\plugins\\afar-' + ++roots
  let serve = async (_url: URL, _init: HttpInit) => response({ notices: [], messages: [] })
  const host = {
    store,
    plugin: { root, name: 'afar' },
    fs: { read: async (path: string) => {
      if (path === root + '\\hooks\\build-id.txt' && installed) return installed + '\n'
      throw new Error('ENOENT')
    } },
    clock: { after: () => ({ cancel() {} }), sleep: () => new Promise<void>(() => {}) },
    env: { get: async () => undefined },
    process: { run: async () => ({ exitCode: 127, stdout: '', stderr: '' }) },
    http: { async fetch(input: string, init: HttpInit) {
      const url = new URL(input)
      if (url.pathname === '/v1/rooms') return response({ room }, 201)
      return serve(url, init)
    } },
  } as unknown as EngineInterface
  return { host, store, serve: (fn: typeof serve) => { serve = fn } }
}

test('the folder\'s build is read from hooks/build-id.txt; a process on another one runs old code, and one unread is never old', async () => {
  expect(await installedBuild(computer(NEW).host)).toBe(NEW)
  expect(await isOldCode(computer(NEW).host, OLD)).toBe(true)
  expect(await isOldCode(computer(NEW).host, NEW)).toBe(false)
  expect(await isOldCode(computer(undefined).host, OLD)).toBe(false)
  // Tests run the source unbuilt: its placeholder is never a folder's build.
  expect(BUILD_ID).toBe('__AFAR_BUILD_ID__')
})

test('a session on the folder\'s code takes the hub from older code at once; never the other way, and equals wait their turn', async () => {
  const pc = computer(NEW)
  const old = hubLease(pc.host, base, 'old', 'mirror', OLD)
  expect((await old.renew(60_000))?.build).toBe(OLD)
  // The same older code elsewhere waits for the lease to run out, as before.
  expect(await hubLease(pc.host, base, 'other-old', 'mirror', OLD).renew(1000)).toBe(undefined)
  const fresh = hubLease(pc.host, base, 'new', 'mirror', NEW)
  expect(await fresh.renew(1000)).toEqual(expect.objectContaining({ owner: 'new', build: NEW }))
  // The older hub finds another holder: it stops serving, and cannot take the lease back while it runs.
  expect(await old.renew(60_000)).toBe(undefined)
  expect(await old.current()).toBe(false)
  expect(old.held()).toBe(false)
  expect(await hubLease(pc.host, base, 'peer', 'mirror', NEW).renew(1000)).toBe(undefined)
  expect(fresh.held()).toBe(true)

  // A lease an Afar from before builds wrote is older code too.
  const before = computer(NEW)
  await before.store.set(key, { owner: 'before', kind: 'mirror', until: Date.now() + 60_000, retryAt: 0 })
  expect((await hubLease(before.host, base, 'new', 'mirror', NEW).renew(1000))?.owner).toBe('new')
  // With the folder unreadable nothing is taken early.
  const unread = computer(undefined)
  await hubLease(unread.host, base, 'old', 'mirror', OLD).renew(60_000)
  expect(await hubLease(unread.host, base, 'new', 'mirror', NEW).renew(1000)).toBe(undefined)
  // A process on older code than the folder holds asks the store, not its memory, whether it still holds the hub.
  const alone = computer(NEW)
  const stale = hubLease(alone.host, base, 'stale', 'mirror', OLD)
  expect((await stale.renew(60_000))?.owner).toBe('stale')
  expect([stale.held(), await stale.current()]).toEqual([false, true])
})

test('hand-over on a relay: the newer hub reads and handles the phone\'s message once, the older stops, and phones are read by the newer', async () => {
  const pc = computer(NEW)
  const identity = createIdentity(pc.host)
  const keys = await generateKeyPair()
  const publicKey = await exportPublicKey(keys.publicKey)
  const machine = await identity.machineKeys()
  const ticket = await createTicket({ room, relay: base, machinePublicKey: machine.publicKey })
  await identity.addDevice({ deviceId: 'phone', label: 'phone', publicKey, addedAt: Date.now(), ticketId: ticket.ticketId, ticketSecret: ticket.secret })
  const pair = await derivePairing({ role: 'device', ownPrivateKey: keys.privateKey, ownPublicKey: publicKey,
    peerPublicKey: machine.publicKey, ticketId: ticket.ticketId, ticketSecret: ticket.secret })
  const message = (seq: number): Promise<Envelope> =>
    seal({ key: pair.key, room, from: 'phone', to: 'computer', seq, payload: { v: 1, type: 'ping' } })
  // The relay keeps what the phone sent until a hub acknowledges it.
  const mail: { rseq: number; envelope: Envelope }[] = []
  let acked = 0
  pc.serve(async (url, init) => {
    if (url.pathname.endsWith('/send')) {
      acked = Math.max(acked, (JSON.parse(String(init.body)) as { rseq: number }).rseq)
      return response({ ok: true })
    }
    return response({ notices: [], messages: mail.filter(m => m.rseq > acked) })
  })
  const hubs: string[] = []
  const handled: string[] = []
  const older = createTransport(pc.host, identity, base, Date.now, OLD, () => hubs.push('older'))
  const newer = createTransport(pc.host, identity, base, Date.now, NEW, () => hubs.push('newer'))
  mail.push({ rseq: 1, envelope: await message(0) })
  expect(await older.poll('older', 3000, async () => { handled.push('older 1') })).toBe(true)
  mail.push({ rseq: 2, envelope: await message(1) })
  // The newer session's first look takes the hub though the older one's lease has a minute left.
  expect(await newer.poll('newer', 60_000, async () => { handled.push('newer 2') })).toBe(true)
  expect(await older.poll('older', 3000, async () => { handled.push('older again') })).toBe(false)
  mail.push({ rseq: 3, envelope: await message(2) })
  expect(await newer.poll('newer', 60_000, async () => { handled.push('newer 3') })).toBe(true)
  expect(await older.poll('older', 3000, async () => { handled.push('older again') })).toBe(false)
  expect([hubs, handled, acked]).toEqual([['older', 'newer'], ['older 1', 'newer 2', 'newer 3'], 3])
  expect(((await pc.store.get(key)) as { build?: string }).build).toBe(NEW)
  await older.close()
  await newer.close()
})

test('each session\'s row names its code; /afar doctor lists sessions on older code and says /reload-plugins fixes them', async () => {
  const pc = computer(NEW)
  const book = registry(pc.host)
  const summary = (sessionId: string, title: string) => ({ sessionId, title, status: 'idle', folder: '~' }) as Member['summary']
  await book.write('a', summary('11111111-aaaa', 'Release notes'), Date.now())
  const [row] = await book.read()
  expect(row?.build).toBe(BUILD_ID)
  const member = (title: string, build?: string): Member =>
    ({ owner: title, summary: summary(title + '-id', title), seen: 0, activity: 0, decisionPending: false, ...(build && { build }) })
  expect(codeCheck(NEW, [member('fresh', NEW)], NEW)).toEqual({ name: 'Code', level: 'ok', text: 'every session runs the Afar code in the plugin folder.' })
  expect(codeCheck(NEW, [member('fresh', NEW), member('Old one', OLD), member('Older', undefined)], NEW)).toEqual({ name: 'Code', level: 'fix',
    text: '2 sessions ("Old one", "Older") run older Afar code than the plugin folder holds.', fix: RELOAD_FIX })
  expect(codeCheck(NEW, [member('Old one', OLD)], OLD).text).toBe('this session and 1 session ("Old one") run older Afar code than the plugin folder holds.')
  expect(codeCheck(NEW, [], OLD).text).toBe('this session runs older Afar code than the plugin folder holds.')
  expect(RELOAD_FIX).toContain('/reload-plugins')
})

test('a session on older code never updates the relay here: /afar relay update there says to reload first', async () => {
  // The source runs as BUILD_ID, which the folder's build never is.
  expect(await updateRelayNow(computer(NEW).host, { kind: 'composer' })).toEqual({ text: OLD_CODE })
  expect(OLD_CODE).toContain('/reload-plugins')
})
