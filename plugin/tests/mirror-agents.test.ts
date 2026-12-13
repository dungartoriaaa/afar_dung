import type { EngineInterface, Hook, On } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { installStream, type StreamContext } from '../src/mirror/stream'
import {
  agentAnswer, agentOf, agentSpawned, agentStep, agentText, answerFromRows, forgetAgents, launchedRows, SHORT, STEPS_KEPT, TEXT_KEPT,
} from '../src/mirror/agents'
import type { Message } from '../src/vendor/deps.js'
import { findStepDetail } from '../src/views/step-detail'

type Call = (event: object, result: object | (() => Promise<object>)) => Promise<object>

function harness(sessionId: string, options: { paced?: boolean } = {}) {
  const sent: Message[] = []
  const counts: number[] = []
  const timers: (() => void)[] = []
  const context: StreamContext = {
    sessionId,
    setTurn() {},
    setStatus() {},
    setAgents(count) { counts.push(count) },
    ...(options.paced && { after: (_ms: number, run: () => void) => { timers.push(run); return { cancel() { timers.splice(timers.indexOf(run), 1) } } } }),
    link: { now(m) { sent.push(m) }, paced(m) { sent.push(m) }, endBlock() {}, endTurn() {}, present: () => true },
  }
  const hooks = new Map<string, unknown>()
  installStream(((name: string, handler: unknown) => hooks.set(name, handler)) as unknown as On, () => context)
  const on = (name: string): Call => (event, result) =>
    (hooks.get(name) as (h: object, e: object, n: () => Promise<object>) => Promise<object>)({}, event, async () =>
      (typeof result === 'function' ? result() : result))
  /** The main model opens tool calls, as its stream does before they run. */
  async function opens(turnId: string, tools: [string, string][]) {
    const opened = { turnId, index: 0, answer: '', toolUses: [], stopReason: 'tool_use', usage: null } as const
    async function* source() {
      for (const [index, [id, name]] of tools.entries()) yield { kind: 'tool', id, name, index } as const
      return opened
    }
    const next = () => Object.assign(source(), { result: Promise.resolve(opened) })
    const step = hooks.get('turn.step') as Hook<'turn.step'>
    for await (const _ of step({} as EngineInterface, { turnId, index: 0, model: 'm', messageCount: 1 }, next as never)) { /* consume */ }
  }
  /** A subagent's step streams its words. */
  async function says(agentId: string, turnId: string, words: string[]) {
    const result = { turnId, index: 0, answer: words.join(''), toolUses: [], stopReason: 'end_turn', usage: null } as const
    async function* source() {
      for (const text of words) yield { kind: 'text', index: 0, text } as const
      return result
    }
    const next = () => Object.assign(source(), { result: Promise.resolve(result) })
    const step = hooks.get('turn.step') as Hook<'turn.step'>
    const seen: unknown[] = []
    for await (const chunk of step({} as EngineInterface, { turnId, index: 0, model: 'm', messageCount: 1, agentId }, next as never)) seen.push(chunk)
    return seen
  }
  const rows = (stepId: string) => sent.flatMap(m => (m.type === 'step.update' && m.stepId === stepId ? [[m.status, m.detail ?? '', m.agentId ?? '']] : []))
  const lists = () => sent.flatMap(m => (m.type === 'agents.update' ? [m.agents.map(a => `${a.agentId}:${a.status}`)] : []))
  return { on, opens, says, sent, counts, timers, rows, lists }
}

test('a background agent keeps its row after its turn, and its end shows on the row, in a quiet line and in the list', async () => {
  const { on, opens, says, sent, counts, rows, lists } = harness('bg')
  await on('turn.start')({ turnId: 't1', text: 'review and fix' }, {})
  await opens('t1', [['fg', 'Agent'], ['bg', 'Agent'], ['bg2', 'Agent']])
  // Two launched in the background answer at once; one in the foreground runs inside its call.
  for (const [id, agentId, description] of [['bg', 'b1', 'Review the cart'], ['bg2', 'b2', 'Check the docs']] as const) {
    await on('tool.call')({ tool_use_id: id, tool: 'Agent', description, subagent_type: 'Explore', prompt: 'Look closely.', run_in_background: true }, async () => {
      await on('agent.spawn')({ tool_use_id: id, description, subagentType: 'Explore', prompt: 'Look closely.', background: true },
        { model: 'claude-sonnet', agentId })
      return { result: { status: 'async_launched', agentId, description, prompt: 'Look closely.', outputFile: 'out' } }
    })
  }
  await on('tool.call')({ tool_use_id: 'fg', tool: 'Agent', description: 'Fix rounding', prompt: 'Fix it.' }, async () => {
    await on('agent.spawn')({ tool_use_id: 'fg', description: 'Fix rounding', subagentType: 'general-purpose', prompt: 'Fix it.' },
      { model: 'm', agentId: 'f1' })
    await on('tool.call')({ tool_use_id: 'f-read', tool: 'Read', file_path: 'src/cart.ts', agentId: 'f1' }, { result: {} })
    await on('turn.complete')({ turnId: 'ft', agentId: 'f1', reason: 'answer', answer: 'Fixed.', durationMs: 4000 }, {})
    return { result: { agentId: 'f1', totalToolUseCount: 1, totalTokens: 1200, totalDurationMs: 4000 } }
  })
  await on('turn.complete')({ turnId: 't1', reason: 'answer', answer: 'Started two reviews.', durationMs: 9000 }, {})
  // Answered at once, as the transcript has it: no phone reads the session as working while it runs.
  expect(rows('bg')).toEqual([['running', '', ''], ['running', '', ''], ['done', '', 'b1']])
  expect(rows('fg').at(-1)).toEqual(['done', '1 tool use · 1.2k tokens · 4s', 'f1'])

  // A later turn runs; the background agent works on, and its row with it.
  await on('turn.start')({ turnId: 't2', text: 'anything else?' }, {})
  await on('tool.call')({ tool_use_id: 'b-grep', tool: 'Grep', pattern: 'round', agentId: 'b1' }, { result: { numFiles: 2 } })
  expect(await says('b1', 'bt', ['Found ', 'two places.'])).toHaveLength(2)
  expect(rows('bg').at(-1)).toEqual(['done', 'Search round', 'b1'])
  await on('turn.complete')({ turnId: 'bt', agentId: 'b1', reason: 'answer', answer: 'Two places round twice.', durationMs: 180_000 }, {})
  expect(rows('bg').at(-1)).toEqual(['done', '1 tool use · 3m 0s', 'b1'])
  const note = sent.find(m => m.type === 'turn.note')
  expect(note).toMatchObject({ kind: 'agent', text: 'Review the cart', status: 'done', agentId: 'b1', detail: '1 tool use · 3m 0s' })
  expect(lists().at(-1)).toEqual(['b2:running', 'b1:done', 'f1:done'])
  // Working agents for the session's summary: both background ones, then one.
  expect(counts.at(-1)).toBe(1)
  expect(Math.max(...counts)).toBe(3)
  // A stopped one reads so; late calls of an ended agent add nothing to its row.
  await on('turn.complete')({ turnId: 'b2t', agentId: 'b2', reason: 'aborted', answer: '', durationMs: 1000 }, {})
  expect(rows('bg2').at(-1)?.[0]).toBe('failed')
  expect(sent.filter(m => m.type === 'turn.note').map(m => m.type === 'turn.note' && m.status)).toEqual(['done', 'stopped'])
  const before = sent.length
  await on('tool.call')({ tool_use_id: 'late', tool: 'Read', file_path: 'x', agentId: 'b1' }, { result: {} })
  expect(sent.length).toBe(before)
  // Its detail: the prompt, its step, what it said and its report.
  const b1 = agentOf('bg', 'b1')!
  expect(agentAnswer(b1)).toMatchObject({ status: 'done', subagentType: 'Explore', model: 'claude-sonnet', prompt: 'Look closely.',
    text: 'Found two places.', report: 'Two places round twice.', steps: [{ stepId: 'b-grep', status: 'done', text: 'Searched round', detail: '2 files' }] })
  // A history page is followed by the rows the transcript shows answered at once.
  expect(launchedRows('bg').map(row => [row.stepId, row.status])).toEqual([['bg', 'done'], ['bg2', 'failed']])
  forgetAgents('bg')
})

test('nested agents open from their call among their parent\'s steps, and roll up into the row', async () => {
  const { on, opens, rows } = harness('nest')
  await on('turn.start')({ turnId: 't', text: 'go' }, {})
  await opens('t', [['top', 'Agent']])
  await on('tool.call')({ tool_use_id: 'top', tool: 'Agent', description: 'Plan', prompt: 'p' }, async () => {
    await on('agent.spawn')({ tool_use_id: 'top', description: 'Plan', subagentType: 'Plan', prompt: 'p' }, { model: 'm', agentId: 'p1' })
    await on('tool.call')({ tool_use_id: 'inner', tool: 'Agent', description: 'Look', subagent_type: 'Explore', prompt: 'q', agentId: 'p1' }, async () => {
      await on('agent.spawn')({ tool_use_id: 'inner', parentAgentId: 'p1', description: 'Look', subagentType: 'Explore', prompt: 'q' },
        { model: 'm', agentId: 'n1' })
      await on('tool.call')({ tool_use_id: 'n-read', tool: 'Read', file_path: 'a.md', agentId: 'n1' }, { result: {} })
      await on('turn.complete')({ turnId: 'nt', agentId: 'n1', reason: 'answer', answer: 'Seen.', durationMs: 10 }, {})
      return { result: { agentId: 'n1', totalToolUseCount: 1 } }
    })
    return { result: { agentId: 'p1', totalToolUseCount: 2 } }
  })
  expect(rows('top').at(-2)).toEqual(['running', 'Read a.md · 2 tool uses', 'p1'])
  const parent = agentAnswer(agentOf('nest', 'p1')!)
  expect(parent.steps).toEqual([{ stepId: 'inner', status: 'done', text: 'Explore: Look', tool: 'Agent', detail: '1 tool use', agentId: 'n1',
    seq: 0 }])
  expect(agentAnswer(agentOf('nest', 'n1')!)).toMatchObject({ status: 'done', report: 'Seen.', steps: [{ stepId: 'n-read', status: 'done' }] })
  forgetAgents('nest')
})

test('a phone gets the newest steps, short texts unless it asks for the whole, and only what changed since it last asked', () => {
  const agent = agentSpawned('limits', { agentId: 'a', stepId: 's', rowId: 's', description: 'Long', prompt: 'p'.repeat(TEXT_KEPT + 50),
    isBackground: false, startedAt: 1 })
  for (let i = 0; i < STEPS_KEPT + 50; i++) agentStep(agent, { stepId: `s${i}`, status: 'done', text: `Read f${i}` })
  agentText(agent, 'block', 'w'.repeat(TEXT_KEPT + 10))
  const first = agentAnswer(agent)
  expect(first.steps).toHaveLength(STEPS_KEPT)
  expect(first.steps[0]!.stepId).toBe('s50')
  expect(agent.uses).toBe(STEPS_KEPT + 50)
  expect(first.prompt).toHaveLength(SHORT.prompt)
  expect(first.text).toHaveLength(SHORT.text)
  expect(first.cut).toEqual(['prompt', 'text'])
  const whole = agentAnswer(agent, first.rev, true)
  expect([whole.prompt?.length, whole.text?.length, whole.cut]).toEqual([TEXT_KEPT, TEXT_KEPT, ['prompt']])
  // Nothing new: no steps and no text; one step changed: that step alone.
  const quiet = agentAnswer(agent, first.rev)
  expect([quiet.steps.length, quiet.text, quiet.prompt]).toEqual([0, undefined, undefined])
  agentStep(agent, { stepId: 's249', status: 'failed', text: 'Read f249' })
  expect(agentAnswer(agent, first.rev).steps).toEqual([{ stepId: 's249', status: 'failed', text: 'Read f249', seq: 249 }])
  // An answer keeps the step's place: steps stay in the order they started.
  agentStep(agent, { stepId: 's60', status: 'failed', text: 'Read f60' })
  expect(agentAnswer(agent).steps.map(step => step.stepId).slice(9, 12)).toEqual(['s59', 's60', 's61'])
  // A new block of words starts the text over.
  agentText(agent, 'next', 'Done.')
  expect(agentAnswer(agent, first.rev).text).toBe('Done.')
  forgetAgents('limits')
})

test('lines that change while agents work go out gathered; starts and ends at once', async () => {
  const { on, opens, timers, lists } = harness('paced', { paced: true })
  await on('turn.start')({ turnId: 't', text: 'go' }, {})
  await opens('t', [['x', 'Agent']])
  await on('tool.call')({ tool_use_id: 'x', tool: 'Agent', description: 'X', prompt: 'p' }, async () => {
    await on('agent.spawn')({ tool_use_id: 'x', description: 'X', subagentType: 'Explore', prompt: 'p' }, { model: 'm', agentId: 'x1' })
    for (const file of ['a', 'b', 'c']) await on('tool.call')({ tool_use_id: file, tool: 'Read', file_path: file, agentId: 'x1' }, { result: {} })
    expect(lists()).toHaveLength(1)
    expect(timers).toHaveLength(1)
    timers.shift()!()
    expect(lists()).toHaveLength(2)
    await on('turn.complete')({ turnId: 'xt', agentId: 'x1', reason: 'answer', answer: 'ok', durationMs: 5 }, {})
    return { result: { agentId: 'x1', totalToolUseCount: 3 } }
  })
  expect(lists().at(-1)).toEqual(['x1:done'])
  expect(timers).toHaveLength(0)
  forgetAgents('paced')
})

test('an agent this process did not watch is read from its own transcript, and its steps open from it', async () => {
  const rows = [
    { role: 'user', text: 'Find the bug.', toolUses: [] },
    { role: 'assistant', text: '', toolUses: [{ tool_use_id: 'r1', tool: 'Bash', input: { command: 'npm test' }, text: '3 failed' }] },
    { role: 'assistant', text: '', toolUses: [{ tool_use_id: 'r2', tool: 'Agent', input: { description: 'Dig', subagent_type: 'Explore' },
      result: { agentId: 'deep', totalToolUseCount: 4 } }] },
    { role: 'assistant', text: 'The total rounds twice.', toolUses: [] },
  ]
  expect(answerFromRows('old', rows)).toEqual({ agentId: 'old', rev: 4, status: 'done', prompt: 'Find the bug.',
    report: 'The total rounds twice.', totals: '2 tool uses', steps: [
      { stepId: 'r1', status: 'done', text: 'Ran npm test', tool: 'Bash' },
      { stepId: 'r2', status: 'done', text: 'Explore: Dig', tool: 'Agent', detail: '4 tool uses', agentId: 'deep' }] })
  const asked: unknown[] = []
  const host = { session: { messages: async (args: unknown) => { asked.push(args); return rows } } } as unknown as EngineInterface
  expect(await findStepDetail(host, 'gone', 'r1', 'old')).toEqual({ text: '3 failed', truncated: false })
  expect(asked).toEqual([{ agentId: 'old' }])
  const refused = { session: { messages: async () => ({ deny: 'no' }) } } as unknown as EngineInterface
  expect(await findStepDetail(refused, 'gone', 'r1', 'old')).toBe(undefined)
})
