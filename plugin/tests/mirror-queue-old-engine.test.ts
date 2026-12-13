import { expect, test } from 'claude-code/testing'
import type { Identity } from '../src/contracts/identity'
import { sessionCommands } from '../src/mirror/commands'
import { phoneControls } from '../src/mirror/controls'
import type { Message } from '../src/vendor/deps.js'
import { fakeComputer } from './accounts-fakes'
import { queueShell } from './queue-shell'

test('the older engine holds queued prompts in order, cancels one and sends only the picked one now', async () => {
  const pc = fakeComputer({ version: '2.1.287', live: ['s'] })
  const events: string[] = []
  Object.assign(pc.$, {
    prompt: { submit: async ({ text }: { text: string }) => { events.push(text); return { text } } },
    turn: { abort: async ({ turnId }: { turnId: string }) => { events.push('abort ' + turnId) } },
  })
  const identity = { devices: async () => [{ deviceId: 'phone', label: 'Phone' }] } as unknown as Identity
  const receipts: Message[] = []
  let turn: string | undefined = 't1'
  const session = sessionCommands(pc.$, identity, 'o-s', {
    summary: () => ({ sessionId: 's', status: 'working', title: '' }), turn: () => turn, ended: () => false,
    active() {}, ping() {}, answer() {}, send: message => { receipts.push(message) },
    controls: phoneControls(pc.$), mode: () => undefined, setMode() {}, expireIfIdle: async () => false,
  })
  for (const id of ['a', 'b', 'c', 'd']) {
    await session.receive('phone', { v: 1, type: 'prompt.send', sessionId: 's', promptId: id, text: id, isQueued: true }, 'pair')
  }
  expect(events).toEqual([])
  expect(receipts.flatMap(m => m.type === 'prompt.queued' ? [[m.promptId, m.reason, m.position]] : [])).toEqual([
    ['a', 'held', 0], ['b', 'held', 1], ['c', 'held', 2], ['d', 'held', 3],
  ])
  await session.receive('phone', { v: 1, type: 'prompt.cancel', sessionId: 's', promptId: 'b' }, 'pair')
  // Held here still: taken back, and the phone hears so before it says "Message removed".
  expect(receipts.at(-1)).toMatchObject({ type: 'prompt.queued', promptId: 'b', reason: 'cancelled' })
  queueShell(pc.$, 's', 't1', events)
  await session.receive('phone', { v: 1, type: 'prompt.now', sessionId: 's', promptId: 'd' }, 'pair')
  expect(events).toEqual(['abort t1', 'stop sleep', 'd'])
  // Another turn started before the idle notification drained the remaining prompts.
  turn = 't2'
  await session.receive('phone', { v: 1, type: 'prompt.now', sessionId: 's', promptId: 'c' }, 'pair')
  expect(events).toEqual(['abort t1', 'stop sleep', 'd', 'c'])
  turn = undefined
  session.idle()
  session.idle()
  expect(events).toEqual(['abort t1', 'stop sleep', 'd', 'c', 'a'])
  // A Remove that came once a was Claude Code's takes nothing back, and the phone hears it went.
  await session.receive('phone', { v: 1, type: 'prompt.cancel', sessionId: 's', promptId: 'a' }, 'pair')
  const last = receipts.at(-1) as Extract<Message, { type: 'prompt.queued' }>
  expect([last.type, last.promptId, last.reason]).toEqual(['prompt.queued', 'a', undefined])
})
