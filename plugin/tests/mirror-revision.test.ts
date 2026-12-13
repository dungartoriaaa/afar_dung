import { expect, test } from 'claude-code/testing'
import { relayLink } from '../src/mirror/link'
import { resyncCheck } from '../src/setup/doctor'
import { transcriptMessages } from '../src/views/transcript'
import type { Message } from '../src/vendor/deps.js'

// The thread's revision phones check (protocol `rev`), the rows a page gives
// again, and parallel tool calls a transcript keeps beside its chain.

const step = (stepId: string) => ({ v: 1, type: 'step.update', sessionId: 's', stepId, status: 'running', text: 'Run' } as Message)
const summary = { v: 1, type: 'session.update', session: { sessionId: 's', title: 'T', status: 'working' } } as Message

test('each thread message counts on from the start time, also one no phone gets, and a summary carries the count', async () => {
  let open = true
  const sent: Message[] = []
  const timers: (() => void)[] = []
  const clock = { now: () => 1000, after: (_ms: number, run: () => void) => { timers.push(run); return { cancel() {} } } }
  const writer = relayLink(clock, () => open, async batch => { for (const d of batch) sent.push(d.message) })
  writer.link.now(step('a'))
  open = false
  writer.link.now(step('b'))
  open = true
  writer.link.now(step('c'))
  writer.link.now(summary)
  writer.link.now(step('d'), 'phone')
  while (timers.length) timers.shift()!()
  await writer.flush()
  expect(sent.map(m => [m.type, 'rev' in m ? m.rev : m.type === 'session.update' ? m.session.rev : undefined])).toEqual([
    ['step.update', 1001], ['step.update', 1003], ['session.update', 1003], ['step.update', undefined]])
  expect(writer.rev()).toBe(1003)
})

test('what goes to every phone while a page is read is kept to give again after it, and forgotten once it is sent', async () => {
  const clock = { now: () => 0, after: (_ms: number, run: () => void) => { run(); return { cancel() {} } } }
  const writer = relayLink(clock, () => true, async () => {})
  await writer.hold(async () => {
    writer.link.now(step('a'))
    writer.link.now(step('b'), 'phone')
    expect(writer.sentDuringPage().map(m => (m as { stepId: string }).stepId)).toEqual(['a'])
  })
  expect(writer.sentDuringPage()).toEqual([])
})

const user = (uuid: string, parentUuid: string | null, content: unknown) => ({ type: 'user', uuid, parentUuid, message: { role: 'user', content } })
const call = (uuid: string, parentUuid: string, id: string) =>
  ({ type: 'assistant', uuid, parentUuid, message: { role: 'assistant', id: 'm1', content: [{ type: 'tool_use', id, name: 'Read', input: {} }] } })
const result = (uuid: string, parentUuid: string, id: string) => user(uuid, parentUuid, [{ type: 'tool_result', tool_use_id: id, content: 'ok' }])

test('parallel tool calls keep every call and result, though the chain from the newest entry holds one branch of them', () => {
  const lines = [user('u1', null, 'Read both'), call('a1', 'u1', 't1'), call('a2', 'a1', 't2'), result('r1', 'a1', 't1'), result('r2', 'a2', 't2'),
    { type: 'assistant', uuid: 'a3', parentUuid: 'r2', message: { role: 'assistant', id: 'm2', content: [{ type: 'text', text: 'Both read.' }] } }]
  const read = transcriptMessages(lines.map(line => JSON.stringify(line)).join('\n'))
  expect(read.rows.map(r => r.uuid)).toEqual(['u1', 'a1', 'a2', 'r1', 'r2', 'a3'])
  expect(read.rows.flatMap(r => r.toolUses.map(use => [use.tool_use_id, use.text]))).toEqual([['t1', 'ok'], ['t2', 'ok']])
  expect(read.messages.map(m => [m.role, m.content.map(b => b.type).join('+')])).toEqual([
    ['user', 'text'], ['assistant', 'tool_use+tool_use'], ['user', 'tool_result+tool_result'], ['assistant', 'text']])
})

test('the doctor says how often a phone read a thread again by itself', () => {
  const now = 10_000_000
  expect(resyncCheck({ count: 1, lastAt: now - 1000 }, now)).toEqual({ name: 'Sync', level: 'note',
    text: 'a phone found a thread out of step and read it again once, last just now.',
    fix: 'Nothing to do; if it keeps happening, the link to the phones drops messages.' })
  expect(resyncCheck({ count: 3, lastAt: now - 600_000 }, now).text).toBe('a phone found a thread out of step and read it again 3 times, last 10 min ago.')
})
