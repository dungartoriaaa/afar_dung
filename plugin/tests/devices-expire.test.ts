import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { DeviceRecord, Identity } from '../src/contracts/identity'
import type { RelayClient } from '../src/contracts/relay'
import { expireIdlePhones, expireIfIdle, expiredText, IDLE_MS, idlePhones, takeExpiredLine } from '../src/devices/expire'
import { createIdentity } from '../src/identity/index'
import { deviceKeyCache, mirrorPeers } from '../src/bridge/device-keys'
import type { PushDevice } from '../src/push/subscriptions'
import { localStore } from './mirror-store'

const NOW = 1_800_000_000_000
const DAY = 86_400_000
const phone = (deviceId: string, addedAt: number, lastPing?: number): PushDevice =>
  ({ deviceId, label: 'Phone ' + deviceId, publicKey: 'k', addedAt, ticketId: 't-' + deviceId, ticketSecret: 's',
    ...(lastPing !== undefined && { lastPing }) }) as PushDevice

function fixture() {
  const store = localStore()
  const host = { store } as unknown as EngineInterface
  const identity: Identity = createIdentity(host)
  const closed: string[] = []
  const relay = { revokeDevice: async (id: string) => { closed.push(id) } } as unknown as RelayClient
  return { host, store, identity, relay, closed }
}

test('a phone is idle 30 days after its last ping, or after the day it was added if it never connected', () => {
  const list = [
    phone('fresh', NOW - 90 * DAY, NOW - DAY),
    phone('edge', NOW - 90 * DAY, NOW - IDLE_MS + 1),
    phone('old', NOW - 90 * DAY, NOW - IDLE_MS),
    phone('silent', NOW - 31 * DAY),
    phone('new', NOW - 2 * DAY),
  ]
  expect(idlePhones(list, NOW).map(d => d.deviceId)).toEqual(['old', 'silent'])
})

test('idle phones are revoked like any other, and the next Devices tab names them once', async () => {
  const f = fixture()
  await f.identity.addDevice(phone('a', NOW - 40 * DAY, NOW - 35 * DAY) as DeviceRecord)
  await f.identity.addDevice(phone('b', NOW - 40 * DAY, NOW - 3 * DAY) as DeviceRecord)
  expect(await expireIdlePhones(f.host, f.identity, f.relay, NOW)).toEqual(['Phone a'])
  expect((await f.identity.devices()).map(d => d.deviceId)).toEqual(['b'])
  expect(f.closed).toEqual(['a'])
  // Nothing idle: nothing changes.
  expect(await expireIdlePhones(f.host, f.identity, f.relay, NOW)).toEqual([])
  expect(await takeExpiredLine(f.host)).toBe('Phone a was removed after 30 days without use.')
  expect(await takeExpiredLine(f.host)).toBe(undefined)
})

test('removals add up until shown, and one phone removed by two terminals is named once', async () => {
  const f = fixture()
  await f.identity.addDevice(phone('a', NOW - 40 * DAY) as DeviceRecord)
  const other = createIdentity(f.host)
  // Both terminals read the list before either removes.
  const [first, second] = await Promise.all([
    expireIdlePhones(f.host, f.identity, f.relay, NOW),
    expireIdlePhones(f.host, other, f.relay, NOW),
  ])
  expect([first, second]).toEqual([['Phone a'], ['Phone a']])
  await f.identity.addDevice(phone('b', NOW - 40 * DAY) as DeviceRecord)
  await expireIdlePhones(f.host, f.identity, f.relay, NOW)
  expect(await takeExpiredLine(f.host)).toBe('2 phones were removed after 30 days without use: Phone a, Phone b.')
  expect(expiredText(['X'])).toBe('X was removed after 30 days without use.')
})

test('a phone back after 30 days is removed when its message arrives, before its ping counts as use', async () => {
  const f = fixture()
  await f.identity.addDevice(phone('lost', NOW - 60 * DAY, NOW - 45 * DAY) as DeviceRecord)
  await f.identity.addDevice(phone('daily', NOW - 60 * DAY, NOW - DAY) as DeviceRecord)
  const relay = () => f.relay
  expect(await expireIfIdle(f.host, f.identity, relay, 'daily', 't-daily', NOW)).toBe(false)
  // Another pairing with the same id is not this phone.
  expect(await expireIfIdle(f.host, f.identity, relay, 'lost', 't-other', NOW)).toBe(false)
  expect(await expireIfIdle(f.host, f.identity, relay, 'lost', 't-lost', NOW)).toBe(true)
  expect((await f.identity.devices()).map(d => d.deviceId)).toEqual(['daily'])
  expect(f.closed).toEqual(['lost'])
  expect(await expireIfIdle(f.host, f.identity, relay, 'lost', 't-lost', NOW)).toBe(false)
  expect(await takeExpiredLine(f.host)).toBe('Phone lost was removed after 30 days without use.')
})

test('nothing is sent or pushed to a phone unused for 30 days, even before a sweep removes it', async () => {
  const f = fixture()
  const now = Date.now()
  await f.identity.addDevice(phone('lost', now - 60 * DAY, now - 31 * DAY) as DeviceRecord)
  await f.identity.addDevice(phone('daily', now - 60 * DAY, now - DAY) as DeviceRecord)
  const peers = mirrorPeers(f.host, f.identity, deviceKeyCache())
  expect((await peers.recipients()).map(d => d.deviceId)).toEqual(['daily'])
  // Still paired, so its next message reaches the check that removes it.
  expect((await peers.devices()).map(d => d.deviceId)).toEqual(['lost', 'daily'])
})
