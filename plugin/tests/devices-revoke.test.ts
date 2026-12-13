import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { DeviceRecord, Identity } from '../src/contracts/identity'
import { RelayError, type RelayClient } from '../src/contracts/relay'
import { finishRevocations, lateLine, revokeAllPhones, revokePhones } from '../src/devices/revoke'
import { createIdentity } from '../src/identity/index'
import { localStore } from './mirror-store'

const phone = (deviceId: string): DeviceRecord =>
  ({ deviceId, label: deviceId, publicKey: 'k', addedAt: 1, ticketId: 't-' + deviceId, ticketSecret: 's' })

function fixture() {
  const store = localStore()
  const host = { store } as unknown as EngineInterface
  const identity: Identity = createIdentity(host)
  const calls: string[] = []
  let isDown = false
  const relay = { revokeDevice: async (id: string) => {
    calls.push(id)
    if (isDown) throw new RelayError('relay-unreachable')
  } } as unknown as RelayClient
  return { host, store, identity, relay, calls, down: (value: boolean) => { isDown = value } }
}

test('a revoked phone is forgotten here first, then closed at the relay', async () => {
  const f = fixture()
  for (const id of ['a', 'b', 'c']) await f.identity.addDevice(phone(id))
  const pairedAtRelayCall: string[][] = []
  const relay: RelayClient = { ...f.relay, async revokeDevice(id) {
    pairedAtRelayCall.push((await f.identity.devices()).map(d => d.deviceId))
    return f.relay.revokeDevice(id)
  } }
  expect(await revokePhones(f.host, f.identity, relay, ['a', 'c'])).toEqual({ removed: 2, isRelayLate: false, lateRelays: [] })
  expect(pairedAtRelayCall).toEqual([['b'], ['b']])
  expect((await f.identity.devices()).map(d => d.deviceId)).toEqual(['b'])
  expect(f.calls).toEqual(['a', 'c'])
  expect(await f.store.get('devices.revokeLater')).toBe(undefined)
})

test('remove all takes every phone paired now, one paired from another terminal since the list drew included', async () => {
  const f = fixture()
  for (const id of ['a', 'b']) await f.identity.addDevice(phone(id))
  // Another terminal pairs a phone after this pane listed two.
  await f.identity.addDevice(phone('c'))
  expect(await revokeAllPhones(f.host, f.identity, f.relay)).toEqual({ removed: 3, isRelayLate: false, lateRelays: [] })
  expect([await f.identity.devices(), f.calls]).toEqual([[], ['a', 'b', 'c']])
})

test('an unreachable relay leaves the phone shut out here and is told at the next start', async () => {
  const f = fixture()
  for (const id of ['a', 'b']) await f.identity.addDevice(phone(id))
  f.down(true)
  expect(await revokePhones(f.host, f.identity, f.relay, ['a', 'b'])).toEqual({ removed: 2, isRelayLate: true, lateRelays: [] })
  expect(await f.identity.devices()).toEqual([])
  const ids = async () => ((await f.store.get('devices.revokeLater') ?? []) as { id: string }[]).map(e => e.id)
  expect(await ids()).toEqual(['a', 'b'])
  // Still down: nothing is lost.
  expect(await finishRevocations(f.host, f.relay)).toBe(undefined)
  expect(await ids()).toEqual(['a', 'b'])
  f.down(false)
  await finishRevocations(f.host, f.relay)
  expect(await f.store.get('devices.revokeLater')).toBe(undefined)
  expect(f.calls).toEqual(['a', 'b', 'a', 'b', 'a', 'b'])
})

test('a revoked phone is deleted on every relay this computer keeps a room on, where a move left it a token', async () => {
  const store = localStore()
  const deleted: string[] = []
  let isOldDown = true
  const host = { store, http: { async fetch(url: string, init: { method?: string; headers?: Record<string, string> }) {
    deleted.push(init.method + ' ' + url + ' ' + init.headers?.Authorization)
    if (url.startsWith('https://old.example') && isOldDown) throw new Error('offline')
    return { ok: true, status: 200, text: '{}', headers: {} }
  } } } as unknown as EngineInterface
  const identity = createIdentity(host)
  await identity.addDevice(phone('a'))
  await store.set('relay.room.https://own.example', { room: 'r', token: 'OWN' })
  await store.set('relay.room.https://old.example', { room: 'r', token: 'OLD' })
  await store.set('relay.room.https://mid.example', { until: Date.now() + 30_000 })
  const calls: string[] = []
  const relay = { base: 'https://own.example', revokeDevice: async (id: string) => { calls.push(id) } } as unknown as RelayClient
  // The relay in use through its client, every other by its own token; one being made has no room yet.
  expect(await revokePhones(host, identity, relay, ['a'])).toEqual({ removed: 1, isRelayLate: false, lateRelays: ['https://old.example'] })
  expect([calls, deleted]).toEqual([['a'], ['DELETE https://old.example/v1/rooms/r/devices/a Bearer OLD']])
  // An old relay that did not answer is named to the person, and told at the next start.
  expect(lateLine(['https://old.example'])).toBe("The relay at old.example can't be reached; it will be told next time Claude Code starts.")
  expect(((await store.get('devices.revokeLater')) as { id: string }[]).map(e => e.id)).toEqual(['a'])
  isOldDown = false
  await finishRevocations(host, relay)
  expect(await store.get('devices.revokeLater')).toBe(undefined)
  expect(deleted.length).toBe(2)
})

test('relays elsewhere are asked at once, and one that never answers is given up on after some starts, saying so', async () => {
  const store = localStore()
  const started: string[] = []
  let inFlight = 0
  let most = 0
  const host = { store, http: { async fetch(url: string) {
    started.push(new URL(url).host)
    most = Math.max(most, ++inFlight)
    // A slow answer: one asked after the other answered would never overlap it.
    for (let i = 0; i < 200; i++) await Promise.resolve()
    inFlight--
    if (url.startsWith('https://gone.example')) throw new Error('offline')
    return { ok: true, status: 200, text: '{}', headers: {} }
  } } } as unknown as EngineInterface
  const identity = createIdentity(host)
  await identity.addDevice(phone('a'))
  await store.set('relay.room.https://own.example', { room: 'r', token: 'OWN' })
  await store.set('relay.room.https://gone.example', { room: 'r', token: 'GONE' })
  await store.set('relay.room.https://old.example', { room: 'r', token: 'OLD' })
  const relay = { base: 'https://own.example', revokeDevice: async () => {} } as unknown as RelayClient
  expect((await revokePhones(host, identity, relay, ['a'])).lateRelays).toEqual(['https://gone.example'])
  expect([started.sort(), most]).toEqual([['gone.example', 'old.example'], 2])
  // A list written before tries were counted still works; past the last try it is dropped, and the person hears of it.
  await store.set('devices.revokeLater', ['a'])
  let line: string | undefined
  for (let start = 1; start <= 20; start++) {
    line = await finishRevocations(host, relay)
    if (start < 20) expect([line, ((await store.get('devices.revokeLater')) as { tries: number }[])[0]!.tries]).toEqual([undefined, start])
  }
  expect(line).toContain('relay at gone.example')
  expect(await store.get('devices.revokeLater')).toBe(undefined)
  // Days count too: one written long ago is given up on at the next start.
  await store.set('devices.revokeLater', [{ id: 'a', since: Date.now() - 8 * 86_400_000, tries: 1 }])
  expect(await finishRevocations(host, relay)).toContain('gone.example')
})
