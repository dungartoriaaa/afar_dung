import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { RelayClient } from '../src/contracts/relay'
import { createIdentity } from '../src/identity/index'
import { revokePhones } from '../src/devices/revoke'
import { sessionCommands } from '../src/mirror/commands'
import { phoneControls } from '../src/mirror/controls'
import type { Message } from '../src/vendor/deps.js'
import { localStore } from './mirror-store'

const phone = (deviceId: string, label: string, addedAt: number, lastPing?: number) =>
  ({ deviceId, label, addedAt, publicKey: 'k', ticketId: 'pair-' + deviceId, ticketSecret: 's', ...(lastPing && { lastPing }) })

async function computer(withRevoke = true) {
  const host = { store: localStore() } as unknown as EngineInterface
  const identity = createIdentity(host)
  await identity.addDevice(phone('mine', 'iPhone · Safari', 1, 50))
  await identity.addDevice(phone('lost', 'Pixel · Chrome', 2))
  const out: [Message, string | undefined][] = []
  const revoked: string[] = []
  const relay = { async revokeDevice(id: string) { revoked.push(id) } } as RelayClient
  const commands = sessionCommands(host, identity, 'hub', {
    summary: () => ({ sessionId: 'hub', status: 'idle', title: '' }), turn: () => undefined, ended: () => false,
    active() {}, ping() {}, answer() {}, send: (message, device) => { out.push([message, device]) },
    controls: phoneControls(host), mode: () => undefined, setMode() {}, expireIfIdle: async () => false,
    ...(withRevoke && {
      async revokePhone(deviceId: string) {
        await revokePhones(host, identity, relay, [deviceId])
      },
    }),
  })
  return { commands, out, revoked, host }
}

test('a phone lists the phones paired here, with when each last opened Afar', async () => {
  const pc = await computer()
  await pc.commands.receive('mine', { v: 1, type: 'devices.get' }, 'pair-mine')
  expect(pc.out).toEqual([[{ v: 1, type: 'devices.list', devices: [
    { deviceId: 'mine', label: 'iPhone · Safari', addedAt: 1, lastSeen: 50 },
    { deviceId: 'lost', label: 'Pixel · Chrome', addedAt: 2 }] }, 'mine']])
})

test('a phone removes another phone of this computer as its Revoke does, and only one paired here', async () => {
  const pc = await computer()
  await pc.commands.receive('mine', { v: 1, type: 'device.revoke', deviceId: 'elsewhere' }, 'pair-mine')
  expect(pc.revoked).toEqual([])
  await pc.commands.receive('mine', { v: 1, type: 'device.revoke', deviceId: 'lost' }, 'pair-mine')
  expect(pc.revoked).toEqual(['lost'])
  // Each ask is answered with the list as it is now.
  expect(pc.out.map(([m]) => (m.type === 'devices.list' ? m.devices.map(d => d.deviceId) : m.type))).toEqual([['mine', 'lost'], ['mine']])
})

test('a computer that cannot remove a phone from there answers neither ask', async () => {
  const pc = await computer(false)
  await pc.commands.receive('mine', { v: 1, type: 'devices.get' }, 'pair-mine')
  await pc.commands.receive('mine', { v: 1, type: 'device.revoke', deviceId: 'lost' }, 'pair-mine')
  expect([pc.out, pc.revoked]).toEqual([[], []])
})

test('a delayed self-revocation removes only the pairing that sent it', async () => {
  const pc = await computer()
  const request = { v: 1, type: 'device.revoke', deviceId: 'mine' } as const
  await pc.commands.receive('mine', request, 'previous-pairing')
  expect(pc.revoked).toEqual([])
  await pc.commands.receive('mine', request, 'pair-mine')
  await pc.commands.receive('mine', request, 'pair-mine')
  await pc.commands.receive('lost', { v: 1, type: 'devices.get' }, 'pair-lost')
  expect(pc.revoked).toEqual(['mine'])
  expect((await createIdentity(pc.host).devices()).map(d => d.deviceId)).toEqual(['lost'])
  expect(pc.out.at(-1)?.[0]).toMatchObject({ type: 'devices.list', devices: [{ deviceId: 'lost' }] })
})
