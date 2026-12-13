import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Identity } from '../src/contracts/identity'
import { sessionCommands } from '../src/mirror/commands'
import type { PhoneControls } from '../src/mirror/controls'
import { registry } from '../src/mirror/registry'
import type { Message } from '../src/vendor/deps.js'
import { localStore } from './mirror-store'

const controls = { rows: async () => [], usage: async () => undefined, set: async () => false } as unknown as PhoneControls

async function session(withHide: boolean) {
  const host = { store: localStore() } as unknown as EngineInterface
  const identity = { devices: async () => [{ deviceId: 'phone', label: 'iPhone · Safari', ticketId: 'pair' }] } as unknown as Identity
  const out: Message[] = []
  const hidden: string[] = []
  const commands = sessionCommands(host, identity, 'two', {
    summary: () => ({ sessionId: 'two', status: 'idle', title: '' }), turn: () => undefined, ended: () => false,
    active() {}, ping() {}, answer() {}, send: message => { out.push(message) },
    controls, mode: () => undefined, setMode() {}, expireIfIdle: async () => false,
    ...(withHide && { hide: async (by: string) => { hidden.push(by) } }),
  })
  await registry(host).write('two', { sessionId: 'two', title: '', status: 'idle' }, Date.now(), true)
  return { commands, out, hidden }
}

test('a phone hides a session from the phones as /afar hide does, offered where the session can', async () => {
  const s = await session(true)
  await s.commands.receive('phone', { v: 1, type: 'config.get', sessionId: 'two' }, 'pair')
  expect(s.out).toEqual([{ v: 1, type: 'config.state', sessionId: 'two', rows: [], canHide: true }])
  await s.commands.receive('phone', { v: 1, type: 'config.set', sessionId: 'two', key: 'hidden', value: false }, 'pair')
  expect(s.hidden).toEqual([])
  await s.commands.receive('phone', { v: 1, type: 'config.set', sessionId: 'two', key: 'hidden', value: true }, 'pair')
  expect(s.hidden).toEqual(['iPhone'])
})

test('a session that cannot hide from there offers nothing and takes no hide', async () => {
  const s = await session(false)
  await s.commands.receive('phone', { v: 1, type: 'config.get', sessionId: 'two' }, 'pair')
  await s.commands.receive('phone', { v: 1, type: 'config.set', sessionId: 'two', key: 'hidden', value: true }, 'pair')
  expect(s.out).toEqual([{ v: 1, type: 'config.state', sessionId: 'two', rows: [] }])
})
