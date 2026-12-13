import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { hubLease } from '../src/bridge/hub'
import { createIdentity } from '../src/identity/index'
import { createTransport } from '../src/mirror/transport'
import { lockCommands } from './compat-lock'
import { localStore } from './mirror-store'

const base = 'https://mirror.example'
const key = 'relay.hub.' + base
const room = '0123456789abcdef0123456789abcdef'
type Lease = { owner: string; kind: string; until: number; retryAt: number }
/** Windows' own cmd.exe, by its full path. */
const CMD = 'C:\\Windows\\System32\\cmd.exe'

function response(value: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, text: JSON.stringify(value), headers: {} }
}

// A Windows host as Claude Code before 2.1.335 has it: plain store calls, so
// every conditional write takes a lock folder through `cmd`, counted here.
// Each write yields once, so two writers interleave as two processes would.
function olderHost() {
  const values = new Map<string, unknown>()
  const lock = lockCommands()
  const commands: string[][] = []
  const host = {
    store: {
      get: async (k: string) => structuredClone(values.get(k)),
      async set(k: string, value: unknown) {
        await Promise.resolve()
        values.set(k, structuredClone(value))
      },
      delete: async (k: string) => { values.delete(k) },
      keys: async () => [...values.keys()],
    },
    env: { get: async (name: string) => name === 'TEMP' ? 'C:\\Users\\me\\AppData\\Local\\Temp' : undefined },
    process: { async run(argv: string[]) {
      commands.push(argv)
      return lock.run(argv) ?? { exitCode: 127, stdout: '', stderr: '' }
    } },
    fs: lock.fs,
    // The lock's short pauses pass at once; a request's time limit never runs out.
    clock: { sleep: (ms: number) => ms < 1000 ? Promise.resolve() : new Promise<void>(() => {}) },
    http: { async fetch(input: string) {
      const url = new URL(input)
      if (url.pathname === '/v1/rooms') return response({ room }, 201)
      return response({ notices: [], messages: [] })
    } },
  } as unknown as EngineInterface
  const lease = () => values.get(key) as Lease
  const expire = (until: number) => { values.set(key, { ...lease(), until }) }
  return { host, commands, lease, expire }
}

test('before 2.1.335 a mirror with a phone watching starts no command per poll once it holds the hub', async () => {
  const older = olderHost()
  await createIdentity(older.host).addDevice({ deviceId: 'phone', label: 'phone', publicKey: 'key',
    addedAt: Date.now(), ticketId: 'ticket', ticketSecret: 'secret' })
  const transport = createTransport(older.host, createIdentity(older.host), base)
  const receive = async () => {}
  // The first poll takes the hub and makes the room.
  await transport.poll('session', 1000, receive)
  expect(older.lease().owner.startsWith('session:')).toBe(true)
  older.commands.length = 0
  for (let poll = 0; poll < 10; poll++) await transport.poll('session', 1000, receive)
  expect(older.commands).toEqual([])
  // Within three polls of its end the lease is written again: one lock, two commands.
  older.expire(Date.now() + 2000)
  await transport.poll('session', 1000, receive)
  expect(older.commands.map(argv => argv.slice(0, 3).join(' '))).toEqual([CMD + ' /c mkdir', CMD + ' /c rmdir'])
  expect(older.lease().until).toBeGreaterThan(Date.now() + 25_000)
  older.commands.length = 0
  await transport.poll('session', 1000, receive)
  expect(older.commands).toEqual([])
  await transport.close()
})

test('before 2.1.335 a lease is written again only near its end, for a backoff, or for a slower pace', async () => {
  const older = olderHost()
  const lease = hubLease(older.host, base, 'a', 'mirror')
  const locks = () => older.commands.filter(argv => argv[2] === 'mkdir').length
  const first = await lease.renew(1000)
  expect(first!.until).toBeGreaterThanOrEqual(Date.now() + 29_000)
  expect(locks()).toBe(1)
  for (let poll = 0; poll < 5; poll++) expect(await lease.renew(1000)).toEqual(first)
  expect(locks()).toBe(1)

  const backoff = Date.now() + 60_000
  expect((await lease.renew(1000, backoff))!.retryAt).toBe(backoff)
  expect((await lease.renew(1000))!.retryAt).toBe(backoff)
  expect(locks()).toBe(2)

  older.expire(Date.now() + 3000)
  expect((await lease.renew(1000))!.until).toBeGreaterThanOrEqual(Date.now() + 29_000)
  expect(locks()).toBe(3)
  // A slower pace needs a lease three of its polls long.
  expect((await lease.renew(60_000))!.until).toBeGreaterThanOrEqual(Date.now() + 179_000)
  expect(locks()).toBe(4)
  expect(await lease.current()).toBe(true)
})

test('before 2.1.335 a dead holder is taken over once its lease ends, by one of two writers racing for it', async () => {
  const older = olderHost()
  const dead = hubLease(older.host, base, 'dead', 'mirror')
  const b = hubLease(older.host, base, 'b', 'mirror'), c = hubLease(older.host, base, 'c', 'mirror')
  await dead.renew(1000)
  const before = older.commands.length
  // Waiting on a live lease only reads it.
  expect(await b.renew(1000)).toBe(undefined)
  expect(older.commands.length).toBe(before)

  older.expire(Date.now() - 1)
  const [byB, byC] = await Promise.all([b.renew(1000), c.renew(1000)])
  expect([byB, byC].filter(Boolean).length).toBe(1)
  const winner = byB ? b : c, loser = byB ? c : b
  expect(older.lease().owner).toBe(byB ? 'b' : 'c')
  expect([await winner.current(), await loser.current(), await dead.current()]).toEqual([true, false, false])
  expect(await dead.renew(1000)).toBe(undefined)
  expect(await loser.renew(1000)).toBe(undefined)
})

test('with native versions (2.1.335) every poll writes a lease three polls long, as before', async () => {
  const store = localStore()
  let writes = 0
  const host = {
    store: { ...store, set(k: string, value: unknown, options?: { ifVersion: number }) {
      writes++
      return store.set(k, value, options)
    } },
    process: { run: async () => { throw Error('no commands on this build') } },
  } as unknown as EngineInterface
  const lease = hubLease(host, base, 'a', 'mirror')
  for (let poll = 0; poll < 3; poll++) {
    const held = await lease.renew(1000)
    expect(held!.until).toBeLessThanOrEqual(Date.now() + 3000)
  }
  expect(writes).toBe(3)
})

test("the hub knows it holds a mirror lease without asking the store, only until it runs out or goes", async () => {
  const store = localStore()
  const host = { store, process: { run: async () => { throw Error('no commands on this build') } } } as unknown as EngineInterface
  const lease = hubLease(host, base, 'a', 'mirror')
  expect(lease.held()).toBe(false)
  const held = await lease.renew(1000)
  expect(lease.held()).toBe(true)
  // Another process found it held and took nothing.
  expect(await hubLease(host, base, 'b', 'mirror').renew(1000)).toBeUndefined()
  expect(lease.held()).toBe(true)
  // Past its end it is not held, whatever happened since.
  await store.set(key, { ...held!, until: Date.now() - 1 })
  expect(await lease.current()).toBe(false)
  expect(lease.held()).toBe(false)
  await lease.renew(1000)
  await lease.release()
  expect(lease.held()).toBe(false)
  // A pairing reader's lease can be taken over early by a mirror: it always asks.
  const pairing = hubLease(host, base, 'c', 'pair')
  await pairing.renew(1000)
  expect(pairing.held()).toBe(false)
})
