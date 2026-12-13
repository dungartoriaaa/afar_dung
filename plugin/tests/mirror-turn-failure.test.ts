import type { On } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { installStream, type StreamContext } from '../src/mirror/stream'
import { failureLine, failureOf, plainLine, refusalLine, refusalOf } from '../src/views/turn-failure'
import type { Message } from '../src/vendor/deps.js'

type Note = Extract<Message, { type: 'turn.note' }>

function harness(sessionId: string) {
  const sent: Message[] = []
  const pushes: [string, string][] = []
  const limits: string[] = []
  const context: StreamContext = {
    sessionId,
    setTurn() {},
    setStatus() {},
    notify(kind, text) { pushes.push([kind, text]) },
    async limitStopped() { limits.push(sessionId) },
    link: { now(m) { sent.push(m) }, paced(m) { sent.push(m) }, endBlock() {}, endTurn() {}, present: () => true },
  }
  const hooks = new Map<string, unknown>()
  installStream(((name: string, handler: unknown) => hooks.set(name, handler)) as unknown as On, () => context)
  const on = (name: string) => (event: object) =>
    (hooks.get(name) as (h: object, e: object, n: () => Promise<object>) => Promise<object>)({}, event, async () => ({}))
  const notes = () => sent.filter((m): m is Note => m.type === 'turn.note').map(m => [m.rowId, m.kind, m.text, m.detail ?? ''])
  return { on, notes, pushes, limits }
}

const OVERLOADED = '529 {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}'

test('a turn an API error ended shows the error and its details as Claude Code does, in the thread and the push', async () => {
  const { on, notes, pushes } = harness('s1')
  await on('turn.start')({ turnId: 't1', text: 'fix the cart' })
  await on('classic.StopFailure')({ session_id: 's1', hook_event_name: 'StopFailure', error: 'overloaded', error_details: OVERLOADED })
  await on('turn.complete')({ turnId: 't1', reason: 'error', answer: '', durationMs: 4000 })
  expect(notes()).toEqual([['t1:error', 'error', OVERLOADED, 'overloaded']])
  expect(pushes).toEqual([['error', 'API Error: ' + OVERLOADED]])
})

test('an error StopFailure tells after its turn ended fills in the same line, with one push', async () => {
  const { on, notes, pushes } = harness('s2')
  await on('turn.start')({ turnId: 't1', text: 'go' })
  await on('turn.complete')({ turnId: 't1', reason: 'error', answer: '', durationMs: 900 })
  await on('classic.StopFailure')({ session_id: 's2', hook_event_name: 'StopFailure', error: 'server_error', error_details: 'Internal server error' })
  expect(notes()).toEqual([['t1:error', 'error', '', ''], ['t1:error', 'error', 'Internal server error', 'server_error']])
  expect(pushes).toEqual([['error', '']])
  // The next turn's error is its own, never the last one's.
  await on('turn.start')({ turnId: 't2', text: 'again' })
  await on('turn.complete')({ turnId: 't2', reason: 'error', answer: '', durationMs: 900 })
  expect(notes().at(-1)).toEqual(['t2:error', 'error', '', ''])
})

test('a build that tells nothing of the error keeps the plain error push and a line with no details', async () => {
  const { on, notes, pushes } = harness('s3')
  await on('turn.start')({ turnId: 't1', text: 'go' })
  await on('turn.complete')({ turnId: 't1', reason: 'error', answer: '', durationMs: 900 })
  expect(notes()).toEqual([['t1:error', 'error', '', '']])
  expect(pushes).toEqual([['error', '']])
})

test('a subagent\'s failure and another session\'s are not the main turn\'s', async () => {
  const { on, notes } = harness('s4')
  await on('turn.start')({ turnId: 't1', text: 'go' })
  await on('classic.StopFailure')({ session_id: 's4', agent_id: 'a1', hook_event_name: 'StopFailure', error: 'rate_limit', error_details: 'agent' })
  await on('classic.StopFailure')({ session_id: 'other', hook_event_name: 'StopFailure', error: 'billing_error', error_details: 'other' })
  await on('turn.complete')({ turnId: 't1', reason: 'error', answer: '', durationMs: 900 })
  expect(notes()).toEqual([['t1:error', 'error', '', '']])
})

test('a refused turn shows what the API said of the refusal, and the push says it as Claude Code does', async () => {
  const { on, notes, pushes } = harness('s5')
  await on('turn.start')({ turnId: 't1', text: 'go' })
  await on('turn.complete')({ turnId: 't1', reason: 'refusal', refusal: { category: 'cyber', explanation: 'This request\nmay cause harm.' },
    answer: '', durationMs: 900 })
  expect(notes()).toEqual([['t1:refusal', 'refusal', 'This request may cause harm.', 'cyber']])
  expect(pushes).toEqual([['error', 'Claude Code is unable to respond to this request. This request may cause harm.']])
  await on('turn.start')({ turnId: 't2', text: 'go' })
  await on('turn.complete')({ turnId: 't2', reason: 'refusal', refusal: { category: null, explanation: null }, answer: '', durationMs: 900 })
  expect(notes().at(-1)).toEqual(['t2:refusal', 'refusal', '', ''])
  expect(pushes.at(-1)).toEqual(['error', 'Claude Code is unable to respond to this request.'])
})

test('text from the API reaches a phone as one plain line, cut short, and an odd kind reads as unknown', () => {
  expect(plainLine('a\u0000b\r\n  c\u001b[31m')).toBe('a b c [31m')
  expect(plainLine('x'.repeat(700))).toHaveLength(600)
  expect(plainLine(42)).toBe('')
  expect(failureOf('<b>', 'd')).toEqual({ error: 'unknown', details: 'd' })
  expect(failureLine(failureOf('rate_limit', ''))).toBe('API Error: rate limit')
  expect(failureLine()).toBe('')
  expect(refusalOf(undefined)).toEqual({ category: '', explanation: '' })
  expect(refusalLine(refusalOf({ explanation: 'No.' }))).toBe('Claude Code is unable to respond to this request. No.')
})

test('a rate limit StopFailure also tells the phones the turn stopped on a full plan window, through the one hook', async () => {
  const { on, limits } = harness('s9')
  await on('classic.StopFailure')({ session_id: 's9', hook_event_name: 'StopFailure', error: 'rate_limit', error_details: 'limit' })
  await on('classic.StopFailure')({ session_id: 'other', hook_event_name: 'StopFailure', error: 'rate_limit' })
  await on('classic.StopFailure')({ session_id: 's9', hook_event_name: 'StopFailure', error: 'overloaded' })
  expect(limits).toEqual(['s9'])
})
