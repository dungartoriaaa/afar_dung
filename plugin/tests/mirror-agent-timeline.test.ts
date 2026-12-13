import type { EngineInterface, Hook, On } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { installStream, type StreamContext } from '../src/mirror/stream'
import { agentAnswer, agentOf, answerFromRows, BLOCK_SHORT, blockFromApi, forgetAgents, sentWords } from '../src/mirror/agents'
import { findBlockDetail } from '../src/views/step-detail'

// A subagent's view as a live mini-conversation: what it thinks and says between its steps, a command read by
// its description, and what the main conversation sends it while it works, each in its place.

function harness(sessionId: string) {
  const context: StreamContext = {
    sessionId, setTurn() {}, setStatus() {},
    link: { now() {}, paced() {}, endBlock() {}, endTurn() {}, present: () => true },
  }
  const hooks = new Map<string, unknown>()
  installStream(((name: string, handler: unknown) => hooks.set(name, handler)) as unknown as On, () => context)
  const on = (name: string) => (event: object, result: object | (() => Promise<object>)) =>
    (hooks.get(name) as (h: object, e: object, n: () => Promise<object>) => Promise<object>)({}, event, async () =>
      (typeof result === 'function' ? result() : result))
  /** The main model opens tool calls, as its stream does before they run. */
  async function opens(turnId: string, id: string) {
    const opened = { turnId, index: 0, answer: '', toolUses: [], stopReason: 'tool_use', usage: null } as const
    async function* source() {
      yield { kind: 'tool', id, name: 'Agent', index: 0 } as const
      return opened
    }
    const next = () => Object.assign(source(), { result: Promise.resolve(opened) })
    for await (const _ of (hooks.get('turn.step') as Hook<'turn.step'>)({} as EngineInterface, { turnId, index: 0, model: 'm', messageCount: 1 },
      next as never)) { /* consume */ }
  }
  /** A subagent's step streams its blocks: thinking, then words. */
  async function streams(agentId: string, turnId: string, index: number, chunks: ['thinking' | 'text', number, string][]) {
    const result = { turnId, index, answer: '', toolUses: [], stopReason: 'tool_use', usage: null } as const
    async function* source() {
      for (const [kind, block, text] of chunks) yield { kind, index: block, text } as const
      return result
    }
    const next = () => Object.assign(source(), { result: Promise.resolve(result) })
    for await (const _ of (hooks.get('turn.step') as Hook<'turn.step'>)({} as EngineInterface,
      { turnId, index, model: 'm', messageCount: 1, agentId }, next as never)) { /* consume */ }
  }
  return { on, opens, streams }
}

const framed = (words: string) => `<system-reminder id="r1">\nThe coordinator sent a message while you were working:\n${words}\n\n` +
  'Address this before completing your current task.\n</system-reminder id="r1">'

test('a working agent keeps its thinking, words, steps and the messages sent to it in order, and sends only what changed', async () => {
  const { on, opens, streams } = harness('timeline')
  await on('turn.start')({ turnId: 't', text: 'go' }, {})
  await opens('t', 'call')
  const long = 'Plan the checks first. '.repeat(40)
  await on('tool.call')({ tool_use_id: 'call', tool: 'Agent', description: 'Check', prompt: 'Check the cart.' }, async () => {
    await on('agent.spawn')({ tool_use_id: 'call', description: 'Check', subagentType: 'general-purpose', prompt: 'Check the cart.' },
      { model: 'm', agentId: 'a1' })
    await streams('a1', 'at', 0, [['thinking', 0, long.slice(0, 100)], ['thinking', 0, long.slice(100)], ['text', 1, 'Running the tests.']])
    await on('tool.call')({ tool_use_id: 'b1', tool: 'Bash', command: 'cd /work/app && npm test -- cart', description: 'Run the cart tests',
      agentId: 'a1' }, { result: { stdout: 'ok' } })
    // The main conversation's SendMessage arrives as a queued command; a task's notice is no message.
    await on('session.append')({ door: 'attachment', agentId: 'a1', uuid: 'q1', origin: { kind: 'coordinator' },
      message: { type: 'attachment', name: 'queued_command', content: [{ type: 'text', text: framed('Check the coupons too.') }] } },
    { message: { type: 'attachment', name: 'queued_command', content: [{ type: 'text', text: framed('Check the coupons too.') }] }, uuid: 'q1' })
    await on('session.append')({ door: 'attachment', agentId: 'a1', uuid: 'q2', origin: { kind: 'task-notification' },
      message: { type: 'attachment', name: 'queued_command', content: [{ type: 'text', text: '<task-notification>x</task-notification>' }] } },
    { message: { type: 'attachment', name: 'queued_command', content: [{ type: 'text', text: 'x' }] }, uuid: 'q2' })
    await on('tool.call')({ tool_use_id: 'g1', tool: 'Grep', pattern: 'coupon', agentId: 'a1' }, { result: { numFiles: 2 } })
    return { result: { agentId: 'a1', totalToolUseCount: 2 } }
  })
  const agent = agentOf('timeline', 'a1')!
  const first = agentAnswer(agent)
  // Each in its place: thinking, words, the command by its description, the message, the next step.
  const order = [...first.steps.map(s => [s.seq, s.stepId]), ...(first.blocks ?? []).map(b => [b.seq, b.kind])]
    .sort((a, b) => Number(a[0]) - Number(b[0])).map(entry => entry[1])
  expect(order).toEqual(['thinking', 'text', 'b1', 'message', 'g1'])
  expect(first.steps[0]).toMatchObject({ stepId: 'b1', text: 'Run the cart tests', command: 'cd /work/app && npm test -- cart', tool: 'Bash' })
  const [thinking, words, message] = first.blocks!
  expect([thinking!.text.length, thinking!.isCut]).toEqual([BLOCK_SHORT.thinking, true])
  expect(words).toMatchObject({ kind: 'text', text: 'Running the tests.' })
  expect(message).toMatchObject({ kind: 'message', text: 'Check the coupons too.', from: 'main' })
  expect(typeof message!.at).toBe('number')
  // Its whole thinking opens on a tap, as a step's output does.
  expect(await findBlockDetail({} as EngineInterface, 'timeline', 'a1', thinking!.blockId)).toEqual({ text: long, truncated: false })
  expect(await findBlockDetail({} as EngineInterface, 'timeline', 'a1', 'b1')).toBe(undefined)
  // Live: one more block of words, and only it comes back.
  await streams('a1', 'at', 2, [['text', 0, 'Two coupons ']])
  await streams('a1', 'at', 2, [['text', 0, 'apply twice.']])
  const next = agentAnswer(agent, first.rev)
  expect([next.steps.length, next.blocks?.map(b => b.text)]).toEqual([0, ['Two coupons apply twice.']])
  // Woken again by a message after it ended: the message shows in its place too.
  await on('turn.complete')({ turnId: 'at', agentId: 'a1', reason: 'answer', answer: 'Done.', durationMs: 10 }, {})
  await on('turn.start')({ turnId: 'at2', agentId: 'a1', text: 'Now check refunds.' }, {})
  expect(agentAnswer(agent, next.rev).blocks?.map(b => [b.kind, b.text, b.from])).toEqual([['message', 'Now check refunds.', 'main']])
  forgetAgents('timeline')
})

test('the engine\'s frame of a message to a running agent is taken off; other text reads as it came', () => {
  expect(sentWords(framed('Line one.\nLine two.'))).toEqual({ text: 'Line one.\nLine two.', from: 'main' })
  expect(sentWords('<system-reminder>\nThe user sent a new message while you were working:\nStop.\n</system-reminder>')).toEqual({ text: 'Stop.', from: 'main' })
  expect(sentWords('Plain words.')).toEqual({ text: 'Plain words.' })
})

test('an agent this process did not watch reads its thinking, words and messages in order from its transcript', async () => {
  const rows = [
    { role: 'user', text: 'Find the bug.', toolUses: [] },
    { role: 'assistant', text: '', toolUses: [{ tool_use_id: 'r1', tool: 'Bash', input: { command: 'npm test', description: 'Run the tests' }, text: '3 failed' }] },
    { role: 'assistant', text: 'The total rounds twice.', toolUses: [] },
  ]
  const api = [
    { role: 'user', content: [{ type: 'text', text: 'Find the bug.' }] },
    { role: 'assistant', content: [{ type: 'thinking', thinking: 'Start with the tests.' }, { type: 'text', text: 'Running them.' },
      { type: 'tool_use', id: 'r1', name: 'Bash', input: { command: 'npm test', description: 'Run the tests' } }] },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'r1', content: '3 failed' }, { type: 'text', text: framed('Look at rounding.') },
      { type: 'text', text: '<system-reminder>A file changed.</system-reminder>' }] },
    { role: 'assistant', content: [{ type: 'text', text: 'The total rounds twice.' }] },
  ]
  const answer = answerFromRows('old', rows, false, api)
  expect(answer.steps).toEqual([{ stepId: 'r1', status: 'done', text: 'Run the tests', tool: 'Bash', command: 'npm test', seq: 2 }])
  expect(answer.blocks?.map(b => [b.seq, b.kind, b.text, b.from ?? ''])).toEqual([
    [0, 'thinking', 'Start with the tests.', ''], [1, 'text', 'Running them.', ''], [3, 'message', 'Look at rounding.', 'main'],
    [4, 'text', 'The total rounds twice.', '']])
  expect(blockFromApi(api, answer.blocks![0]!.blockId)).toEqual({ text: 'Start with the tests.', truncated: false })
  const host = { session: { messages: async () => api } } as unknown as EngineInterface
  expect(await findBlockDetail(host, 'gone', 'old', 'h:2:1')).toEqual({ text: 'Look at rounding.', truncated: false })
  expect(await findBlockDetail(host, 'gone', 'old', 'h:2:2')).toBe(undefined)
})
