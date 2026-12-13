import type { EngineInterface, EventName, Hook, On, TurnStepChunk, TurnStepInput, TurnStepResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { history, installStream, type StreamContext } from '../src/mirror/stream'
import type { Message } from '../src/vendor/deps.js'
import { dropSender, rememberSender } from '../src/mirror/notices'
import { findStepDetail } from '../src/views/step-detail'
import { toolStep } from '../src/views/tool'
import { historyPage } from '../src/views/history'

function capture() {
  const sent: Message[] = []
  const ended: string[] = []
  const turns: (string | undefined)[] = []
  const turnRows: string[] = []
  const states: string[] = []
  const efforts: (string | undefined)[] = []
  const context: StreamContext = {
    sessionId: 'session',
    setTurn(id) { turns.push(id) },
    turnRow(id) { turnRows.push(id) },
    setStatus(state) { states.push(state) },
    setEffort(level) { efforts.push(level) },
    link: {
      now(message) { sent.push(message) },
      paced(delta) { sent.push(delta) },
      endBlock(id) { ended.push(id) },
      endTurn(id) { ended.push(id) },
      present() { return true },
    },
  }
  const hooks = new Map<string, unknown>()
  let current = context
  installStream(((name: string, handler: unknown) => hooks.set(name, handler)) as unknown as On, () => current)
  function hook<N extends EventName>(name: N) {
    return hooks.get(name) as Hook<N>
  }
  function fire(name: EventName, event: object, result: object, host: object = {}) {
    const handler = hooks.get(name) as (host: object, event: object, next: (e: object) => Promise<object>) => Promise<object>
    return handler(host, event, async e => { expect(e).toBe(event); return result })
  }
  return { hook, fire, sent, ended, turns, turnRows, states, efforts, switchSession(sessionId: string) { current = { ...context, sessionId } } }
}

test('the mirror returns every native chunk and the native step result across tool steps', async () => {
  const { hook, sent, ended } = capture()
  const usage = { input_tokens: 7, output_tokens: 4, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: 'test' }
  const chunks: TurnStepChunk[] = [
    { kind: 'engine', ref: 1 }, { kind: 'thinking', index: 0, text: 'think' },
    { kind: 'text', index: 1, text: 'a' }, { kind: 'text', index: 1, text: 'b' },
    { kind: 'tool', index: 2, id: 'call', name: 'Read' }, { kind: 'input', index: 2, json: '{"file_path":"f"}' },
    { kind: 'stop', stopReason: 'tool_use', usage },
  ]
  for (const index of [0, 1]) {
    const e = { turnId: 'turn', index, model: 'test', messageCount: 1 }
    const result = { turnId: e.turnId, index, answer: 'ab', toolUses: [{ name: 'Read', input: { file_path: 'f' } }],
      stopReason: 'tool_use', usage } satisfies TurnStepResult
    async function* source() { for (const chunk of chunks) yield chunk; return result }
    const next = () => Object.assign(source(), { result: Promise.resolve(result) })
    const stream = hook('turn.step')({} as EngineInterface, e, next as unknown as Parameters<Hook<'turn.step'>>[2])
    const received: TurnStepChunk[] = []
    let entry = await stream.next()
    while (!entry.done) { received.push(entry.value); entry = await stream.next() }
    expect(received).toEqual(chunks)
    expect(entry.value).toBe(result)
  }
  expect(sent.filter(m => m.type === 'turn.delta').map(m => [m.rowId, m.kind, m.text])).toEqual([
    ['turn:0', 'thinking', 'think'], ['turn:1', undefined, 'a'], ['turn:1', undefined, 'b'],
    ['turn:1:0', 'thinking', 'think'], ['turn:1:1', undefined, 'a'], ['turn:1:1', undefined, 'b'],
  ])
  expect(ended).toEqual(['turn:0', 'turn:1', 'turn:1:0', 'turn:1:1'])
  expect(sent.filter(m => m.type === 'usage.update')[0]).toEqual({
    v: 1, type: 'usage.update', sessionId: 'session', inputTokens: 7, outputTokens: 4,
  })
})

test('prompt rows follow accepted submissions, mid-turn deliveries and the current main session', async () => {
  const { fire, sent, states, turns, turnRows, switchSession } = capture()
  const phone = { kind: 'plugin', name: 'afar' }
  await fire('prompt.submit', { origin: phone, text: 'hello' }, { text: 'hello' })
  await fire('turn.start', { turnId: 't1', text: 'hello' }, { turnId: 't1' })
  await fire('turn.start', { turnId: 'sub', text: 'agent', agentId: 'child' }, { turnId: 'sub' })
  await fire('prompt.submit', { origin: { kind: 'composer' }, turnId: 't1', text: 'also this' }, { text: 'also this' })
  const message = { type: 'attachment', name: 'queued_command', content: [{ type: 'text', text: 'also this' }] }
  await fire('session.append', { door: 'attachment', message, uuid: 'mid', origin: { kind: 'engine' } }, { message, uuid: 'mid' })
  await fire('prompt.submit', { origin: phone, turnId: 't1', text: 'new detail' }, { text: 'new detail' })
  await fire('prompt.submit', { origin: { kind: 'composer' }, turnId: 't1', text: 'queued' }, { text: 'queued' })
  await fire('turn.complete', { turnId: 'sub', agentId: 'child' }, {})
  await fire('turn.complete', { turnId: 't1' }, {})
  await fire('turn.start', { turnId: 't2', text: 'queued' }, { turnId: 't2' })
  await fire('prompt.submit', { origin: phone, text: 'held' }, { text: 'held' })
  await fire('prompt.submit', { origin: phone, text: 'drop' }, { drop: 'declined' })
  switchSession('new')
  await fire('turn.start', { turnId: 't3', text: 'held' }, { turnId: 't3' })
  expect(sent.filter(m => m.type === 'turn.start').map(m => [m.turnId, m.text, m.from])).toEqual([
    ['t1', 'hello', 'phone'], ['mid', 'also this', 'computer'], ['t1:prompt:1', 'new detail', 'phone'],
    ['t2', 'queued', 'computer'], ['t3', 'held', 'computer'],
  ])
  expect(states).toEqual(['working', 'idle', 'working', 'working'])
  expect(turns).toEqual(['t1', undefined, 't2', 't3'])
  // What a phone's stop may name for each turn: its prompt and the prompts it took in mid-turn.
  expect(turnRows).toEqual(['t1', 'mid', 't1:prompt:1', 't2', 't3'])
})

test('only model-opened tools get a final step, even when denied', async () => {
  const { hook, fire, sent } = capture()
  const call = { tool_use_id: 'call', tool: 'Bash', command: 'npm test' }
  const denied = { deny: 'private refusal' }
  expect(await fire('tool.call', { ...call, tool_use_id: 'other-mod' }, denied)).toBe(denied)
  const result = { turnId: 't', index: 0, answer: '', toolUses: [], stopReason: 'tool_use', usage: null } as const
  async function* source() {
    yield { kind: 'tool', id: 'call', name: 'Bash', index: 0 } as const
    return result
  }
  const next = () => Object.assign(source(), { result: Promise.resolve(result) })
  const stream = hook('turn.step')({} as EngineInterface, { turnId: 't', index: 0, model: 'test', messageCount: 1 },
    next as unknown as Parameters<Hook<'turn.step'>>[2])
  for await (const _ of stream) { /* consume the model step */ }
  expect(await fire('tool.call', call, denied)).toBe(denied)
  expect(sent.filter(m => m.type === 'step.update').map(m => [m.stepId, m.text, m.status])).toEqual([
    ['call', 'Bash', 'running'], ['call', 'Run npm test', 'running'], ['call', 'Run npm test', 'failed'],
  ])
  expect(JSON.stringify(sent)).not.toContain(denied.deny)
})

test('files Claude sends the person go as a card once delivered, each by its absolute path with its size', async () => {
  const { hook, fire, sent } = capture()
  const result = { turnId: 't', index: 0, answer: '', toolUses: [], stopReason: 'tool_use', usage: null } as const
  async function* source() {
    yield { kind: 'tool', id: 'send', name: 'SendUserFile', index: 0 } as const
    return result
  }
  const next = () => Object.assign(source(), { result: Promise.resolve(result) })
  const stream = hook('turn.step')({} as EngineInterface, { turnId: 't', index: 0, model: 'test', messageCount: 1 },
    next as unknown as Parameters<Hook<'turn.step'>>[2])
  for await (const _ of stream) { /* consume the model step */ }
  const host = {
    session: { cwd: async () => 'C:\\proj' },
    fs: { stat: async (path: string) => ({ kind: 'file', size: path.endsWith('.png') ? 48_213 : 9_120, mtimeMs: 1, isLink: false, realPath: path }) },
  }
  const call = { tool_use_id: 'send', tool: 'SendUserFile', files: ['C:/scratch/checkout.png', 'out/report.zip'], caption: 'The mock-up.',
    status: 'normal', display: 'render' }
  await fire('tool.call', call, { result: '2 files delivered to user.' }, host)
  const steps = sent.filter(m => m.type === 'step.update')
  expect(steps.map(m => [m.text, m.status, m.sent !== undefined])).toEqual([
    ['SendUserFile', 'running', false], ['Send 2 files', 'running', false], ['Sent 2 files', 'done', true],
  ])
  expect(steps[2]!.sent).toEqual({ caption: 'The mock-up.', files: [
    { path: 'C:/scratch/checkout.png', name: 'checkout.png', size: 48_213 },
    { path: 'C:\\proj\\out\\report.zip', name: 'report.zip', size: 9_120 },
  ] })
})

test('history keeps block order and emits tool summaries without returning result bodies', async () => {
  const call = { tool_use_id: 'tool', tool: 'Glob', input: { pattern: '*.ts' },
    text: 'raw tool body', result: { numFiles: 3, filenames: ['private file'] } }
  const native = [
    { role: 'user', uuid: 'prompt', text: 'find files', toolUses: [] },
    { role: 'assistant', uuid: 'reply', text: 'Looking.', toolUses: [call] },
    { role: 'user', uuid: 'result', text: '', toolUses: [], toolResults: [{ tool_use_id: 'tool', text: 'raw tool body' }] },
  ]
  const blocks = [
    { role: 'user', content: [{ type: 'text', text: 'find files' }, { type: 'text', text: 'internal reminder' }] },
    { role: 'assistant', content: [{ type: 'thinking', thinking: 'Check here.', signature: 'private signature' },
      { type: 'tool_use', id: 'tool', name: 'Glob', input: { pattern: '*.ts' } }, { type: 'text', text: 'Looking.' }] },
    { role: 'user', content: [{ type: 'tool_result', content: 'raw tool body' }] },
  ]
  const host = { session: { messages: async (args: { as?: string }) => args.as ? blocks : native } } as unknown as EngineInterface
  const rows = await history(host, 'session')
  expect(rows.map(r => r.type)).toEqual(['turn.start', 'turn.delta', 'step.update', 'turn.delta'])
  expect(rows[2]).toEqual({ v: 1, type: 'step.update', sessionId: 'session', stepId: 'tool',
    status: 'done', tool: 'Glob', text: 'Searched *.ts', detail: '3 files' })
  expect(JSON.stringify(rows)).not.toMatch(/raw tool body|private|internal reminder/)
  expect(toolStep('s', 'call', 'Read', 'failed', { file_path: 'a\nb' }, { text: 'private' }).text).toBe('Read a')
  // One native row can expand to more than 50 wire updates.
  blocks[1]!.content = Array.from({ length: 60 }, (_, i) => ({ type: 'text', text: String(i) }))
  native[1]!.text = Array.from({ length: 60 }, (_, i) => String(i)).join('\n')
  native[1]!.toolUses = []
  const recent = await history(host, 'session')
  expect(recent.length).toBe(61)
  expect(recent[1]).toEqual({ v: 1, type: 'turn.delta', sessionId: 'session', rowId: 'prompt:0', text: '0' })
})

test('history preserves the active turn across mid-turn prompts and excludes older normalized messages', async () => {
  const { fire, hook } = capture()
  const user = (text: string) => ({ type: 'user', content: [{ type: 'text', text }] })
  const origin = { kind: 'plugin', name: 'afar' }
  await fire('prompt.submit', { origin, text: 'start' }, { text: 'start' })
  await fire('turn.start', { turnId: 'actual', text: 'start' }, { turnId: 'actual' })
  await fire('session.append', { door: 'prompt', uuid: 'first', origin, message: user('start') },
    { uuid: 'first', message: user('start') })

  const step = { turnId: 'actual', index: 0, model: 'test', messageCount: 1 }
  const result = { ...step, answer: '', toolUses: [], stopReason: 'tool_use', usage: null } as const
  async function* source() { yield { kind: 'tool', id: 'search', name: 'Glob', index: 0 } as const; return result }
  const next = () => Object.assign(source(), { result: Promise.resolve(result) })
  const stream = hook('turn.step')({} as EngineInterface, step, next as unknown as Parameters<Hook<'turn.step'>>[2])
  for await (const _ of stream) { /* finish the first model step */ }
  await fire('prompt.submit', { origin, text: 'also', turnId: 'actual' }, { text: 'also' })
  await fire('session.append', { door: 'delivery', uuid: 'middle', origin, message: user('also') },
    { uuid: 'middle', message: user('also') })
  const composer = { kind: 'composer' }
  await fire('prompt.submit', { origin: composer, text: 'one more', turnId: 'actual' }, { text: 'one more' })
  await fire('session.append', { door: 'delivery', uuid: 'computer-mid', origin: composer, message: user('one more') },
    { uuid: 'computer-mid', message: user('one more') })
  const call = { tool_use_id: 'search', tool: 'Glob', input: {}, text: 'result' }
  const transcript = [
    { role: 'user', uuid: 'first', text: 'start', toolUses: [] },
    { role: 'assistant', uuid: 'tool-row', text: '', toolUses: [call] },
    { role: 'user', uuid: 'middle', text: 'also', toolUses: [], toolResults: [{ tool_use_id: 'search', text: 'tool output' }] },
    { role: 'user', uuid: 'computer-mid', text: 'one more', toolUses: [] },
    { role: 'assistant', uuid: 'last', text: 'answer', toolUses: [] },
  ]
  const api = [
    { role: 'user', content: [{ type: 'text', text: 'outside the range' }] },
    { role: 'assistant', content: [{ type: 'text', text: 'older answer' }] },
    { role: 'user', content: user('start').content },
    { role: 'assistant', content: [{ type: 'tool_use', id: 'search', name: 'Glob' }] },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'search' }, ...user('also').content,
      ...user('one more').content] },
    { role: 'assistant', content: [{ type: 'text', text: 'answer' }] },
  ]
  const host = { session: { messages: async (args: { as?: string }) => args.as ? api : transcript } } as unknown as EngineInterface
  const rows = await history(host, 'session')
  expect(rows.map(m => m.type)).toEqual(['turn.start', 'step.update', 'turn.start', 'turn.start', 'turn.delta'])
  expect(rows[2]).toEqual({ v: 1, type: 'turn.start', sessionId: 'session', turnId: 'actual:prompt:1', text: 'also', from: 'phone' })
  const answer = { v: 1, type: 'turn.delta', sessionId: 'session', rowId: 'actual:1:0', text: 'answer' }
  expect(rows[3]).toEqual({ v: 1, type: 'turn.start', sessionId: 'session', turnId: 'computer-mid', text: 'one more', from: 'computer' })
  expect(rows[4]).toEqual(answer)
  transcript.splice(0, 2)
  expect(await history(host, 'session')).toEqual([rows[2], rows[3], answer])
})

test('an Agent row shows what its subagents are doing, then the totals Claude Code closes it with', async () => {
  const { hook, fire, sent } = capture()
  const opened = { turnId: 't', index: 0, answer: '', toolUses: [], stopReason: 'tool_use', usage: null } as const
  async function* source() {
    yield { kind: 'tool', id: 'task', name: 'Agent', index: 0 } as const
    return opened
  }
  const next = () => Object.assign(source(), { result: Promise.resolve(opened) })
  const stream = hook('turn.step')({} as EngineInterface, { turnId: 't', index: 0, model: 'test', messageCount: 1 },
    next as unknown as Parameters<Hook<'turn.step'>>[2])
  for await (const _ of stream) { /* consume the model step */ }
  const call = { tool_use_id: 'task', tool: 'Agent', description: 'Find rounding code', subagent_type: 'Explore', prompt: 'p' }
  const done = { result: { agentId: 'a1', totalToolUseCount: 2, totalTokens: 34_200, totalDurationMs: 65_000 } }
  const run = hook('tool.call') as unknown as (h: object, e: object, n: () => Promise<object>) => Promise<object>
  const result = await run({}, call, async () => {
    await fire('agent.spawn', { tool_use_id: 'task', description: 'Find rounding code', subagentType: 'Explore' }, { model: 'm', agentId: 'a1' })
    await fire('tool.call', { tool_use_id: 's1', tool: 'Read', file_path: 'src/cart.ts', agentId: 'a1' }, { result: {} })
    // A subagent's own subagent reports under the same row.
    await fire('agent.spawn', { tool_use_id: 's2', parentAgentId: 'a1', description: 'Look', subagentType: 'Explore' }, { model: 'm', agentId: 'a2' })
    await fire('tool.call', { tool_use_id: 's3', tool: 'Grep', pattern: 'roundCents', agentId: 'a2' }, { result: {} })
    return done
  })
  expect(result).toBe(done)
  const steps = () => sent.flatMap(m => (m.type === 'step.update' ? [[m.stepId, m.text, m.status, m.detail]] : []))
  expect(steps()).toEqual([
    ['task', 'Agent', 'running', undefined],
    ['task', 'Explore: Find rounding code', 'running', undefined],
    ['task', 'Explore: Find rounding code', 'running', 'Read src/cart.ts'],
    ['task', 'Explore: Find rounding code', 'running', 'Search roundCents · 2 tool uses'],
    ['task', 'Explore: Find rounding code', 'done', '2 tool uses · 34.2k tokens · 1m 5s'],
  ])
  // Once the row is closed, a late call from its agent adds nothing.
  await fire('tool.call', { tool_use_id: 's4', tool: 'Read', file_path: 'x', agentId: 'a1' }, { result: {} })
  expect(steps().length).toBe(5)
})

test('a prompt from a phone is followed on the computer by a note naming the phone, once', async () => {
  const { hook } = capture()
  const notes: unknown[] = []
  const host = { session: { append: async (args: unknown) => { notes.push(args); return {} } } }
  const call = (name: EventName, event: object, result: object) =>
    (hook(name) as unknown as (h: object, e: object, n: () => Promise<object>) => Promise<object>)(host, event, async () => result)
  const phone = { kind: 'plugin', name: 'afar' }
  const row = (text: string) => ({ type: 'user', content: [{ type: 'text', text }] })
  rememberSender('fix the total', 'iPhone')
  await call('prompt.submit', { origin: phone, text: 'fix the total' }, { text: 'fix the total' })
  await call('turn.start', { turnId: 't1', text: 'fix the total' }, { turnId: 't1' })
  await call('session.append', { door: 'prompt', uuid: 'u1', origin: phone, message: row('fix the total') },
    { message: row('fix the total'), uuid: 'u1' })
  await call('turn.complete', { turnId: 't1' }, {})
  // The same words typed later on the computer carry no note.
  await call('prompt.submit', { origin: { kind: 'composer' }, text: 'fix the total' }, { text: 'fix the total' })
  await call('turn.start', { turnId: 't2', text: 'fix the total' }, { turnId: 't2' })
  await call('session.append', { door: 'prompt', uuid: 'u2', origin: { kind: 'composer' }, message: row('fix the total') },
    { message: row('fix the total'), uuid: 'u2' })
  await Promise.resolve()
  expect(notes).toEqual([{ message: { type: 'system', content: [{ type: 'text', text: 'afar: sent from iPhone' }] } }])
})

test('edits a subagent makes ride on its Agent row, and each opens from what the mirror kept', async () => {
  const { hook, fire, sent } = capture()
  const opened = { turnId: 't', index: 0, answer: '', toolUses: [], stopReason: 'tool_use', usage: null } as const
  async function* source() {
    yield { kind: 'tool', id: 'task2', name: 'Agent', index: 0 } as const
    return opened
  }
  const next = () => Object.assign(source(), { result: Promise.resolve(opened) })
  for await (const _ of hook('turn.step')({} as EngineInterface, { turnId: 't', index: 0, model: 'test', messageCount: 1 },
    next as unknown as Parameters<Hook<'turn.step'>>[2])) { /* consume */ }
  const patch = [{ oldStart: 3, oldLines: 1, newStart: 3, newLines: 1, lines: ['-a', '+b'] }]
  const run = hook('tool.call') as unknown as (h: object, e: object, n: () => Promise<object>) => Promise<object>
  await run({}, { tool_use_id: 'task2', tool: 'Agent', description: 'Fix it', prompt: 'p' }, async () => {
    await fire('agent.spawn', { tool_use_id: 'task2', description: 'Fix it', subagentType: 'general-purpose' }, { model: 'm', agentId: 'b1' })
    await fire('tool.call', { tool_use_id: 'sub-edit', tool: 'Edit', file_path: 'src/a.ts', old_string: 'a', new_string: 'b', agentId: 'b1' },
      { result: { structuredPatch: patch } })
    await fire('tool.call', { tool_use_id: 'sub-fail', tool: 'Edit', file_path: 'src/b.ts', old_string: 'x', new_string: 'y', agentId: 'b1' },
      { isError: true, result: 'not found' })
    return { result: { totalToolUseCount: 2 } }
  })
  const rows = sent.flatMap(m => (m.type === 'step.update' && m.stepId === 'task2' ? [[m.status, m.edits?.map(e => e.stepId)]] : []))
  expect(rows).toEqual([
    ['running', undefined], ['running', undefined], ['running', undefined], ['running', ['sub-edit']],
    ['running', ['sub-edit']], ['done', ['sub-edit']],
  ])
  const last = sent.findLast(m => m.type === 'step.update')
  expect(last?.type === 'step.update' && last.edits).toEqual([{ stepId: 'sub-edit', file: 'src/a.ts', added: 1, removed: 1 }])
  const detail = await findStepDetail({} as EngineInterface, 'session', 'sub-edit')
  expect(detail?.diff?.lines.map(l => l.kind + (l.line ?? '') + ' ' + l.text)).toEqual(['del3 a', 'add3 b'])
})

test('two phones sending the same words each get their own note, and a refused one takes no other\'s', async () => {
  const { hook } = capture()
  const notes: string[] = []
  const host = { session: { append: async (args: { message: { content: { text: string }[] } }) => { notes.push(args.message.content[0]!.text); return {} } } }
  const call = (name: EventName, event: object, result: object) =>
    (hook(name) as unknown as (h: object, e: object, n: () => Promise<object>) => Promise<object>)(host, event, async () => result)
  const phone = { kind: 'plugin', name: 'afar' }
  const row = (text: string) => ({ type: 'user', content: [{ type: 'text', text }] })
  const refused = rememberSender('run the tests', 'Pixel')
  dropSender(refused)
  rememberSender('run the tests', 'iPhone')
  rememberSender('run the tests', 'iPad')
  for (const [turn, uuid] of [['t1', 'u1'], ['t2', 'u2']]) {
    await call('prompt.submit', { origin: phone, text: 'run the tests' }, { text: 'run the tests' })
    await call('turn.start', { turnId: turn, text: 'run the tests' }, { turnId: turn })
    await call('session.append', { door: 'prompt', uuid, origin: phone, message: row('run the tests') },
      { message: row('run the tests'), uuid })
    await call('turn.complete', { turnId: turn }, {})
  }
  await Promise.resolve()
  expect(notes).toEqual(['afar: sent from iPhone', 'afar: sent from iPad'])
})

test('a phone prompt sent mid-turn that Claude runs as the next turn shows once, with its note', async () => {
  const { hook, sent } = capture()
  const notes: string[] = []
  const host = { session: { append: async (args: { message: { content: { text: string }[] } }) => { notes.push(args.message.content[0]!.text); return {} } } }
  const call = (name: EventName, event: object, result: object) =>
    (hook(name) as unknown as (h: object, e: object, n: () => Promise<object>) => Promise<object>)(host, event, async () => result)
  const phone = { kind: 'plugin', name: 'afar' }
  const row = (text: string) => ({ type: 'user', content: [{ type: 'text', text }] })
  await call('turn.start', { turnId: 't1', text: 'fix it' }, { turnId: 't1' })
  rememberSender('also update the docs', 'iPhone')
  await call('prompt.submit', { origin: phone, text: 'also update the docs', turnId: 't1' }, { text: 'also update the docs' })
  // The turn ends before Claude reads it; the engine runs it as the next turn.
  await call('turn.complete', { turnId: 't1', reason: 'answer', answer: '', durationMs: 10 }, {})
  await call('turn.start', { turnId: 't2', text: 'also update the docs' }, { turnId: 't2' })
  await call('session.append', { door: 'prompt', uuid: 'u2', origin: phone, message: row('also update the docs') },
    { message: row('also update the docs'), uuid: 'u2' })
  await Promise.resolve()
  const starts = sent.filter(m => m.type === 'turn.start').map(m => [m.turnId, m.text, m.from])
  expect(starts).toEqual([['t1', 'fix it', 'computer'], ['t1:prompt:1', 'also update the docs', 'phone']])
  expect(notes).toEqual(['afar: sent from iPhone'])
})

test('a finished answer hands its last line to the session summary; an error hands nothing', async () => {
  const replies: string[] = []
  const hooks = new Map<string, unknown>()
  const context = {
    sessionId: 'session', setTurn() {}, setStatus() {}, setLastReply: (text: string) => { replies.push(text) },
    link: { now() {}, paced() {}, endBlock() {}, endTurn() {}, present: () => true },
  } as unknown as StreamContext
  installStream(((name: string, handler: unknown) => hooks.set(name, handler)) as unknown as On, () => context)
  const complete = hooks.get('turn.complete') as (h: object, e: object, n: () => Promise<object>) => Promise<object>
  await complete({}, { turnId: 't1', reason: 'answer', answer: 'Done.\n\nAll **12** tests pass.', durationMs: 5 }, async () => ({}))
  await complete({}, { turnId: 't2', reason: 'error', answer: '', durationMs: 5 }, async () => ({}))
  expect(replies).toEqual(['All 12 tests pass.'])
})

test('a turn hands what its edits changed in all to the summary, and a turn without edits clears it', async () => {
  const totals: unknown[] = []
  const hooks = new Map<string, unknown>()
  const context = {
    sessionId: 'session', setTurn() {}, setStatus() {}, setLastChanges: (c: unknown) => { totals.push(c) },
    link: { now() {}, paced() {}, endBlock() {}, endTurn() {}, present: () => true },
  } as unknown as StreamContext
  installStream(((name: string, handler: unknown) => hooks.set(name, handler)) as unknown as On, () => context)
  const call = (name: string, event: object, result: object) =>
    (hooks.get(name) as (h: object, e: object, n: () => Promise<object>) => Promise<object>)({}, event, async () => result)
  async function openTool(turnId: string, id: string, name: string) {
    const opened = { turnId, index: 0, answer: '', toolUses: [], stopReason: 'tool_use', usage: null } as const
    async function* source() { yield { kind: 'tool', id, name, index: 0 } as const; return opened }
    const next = () => Object.assign(source(), { result: Promise.resolve(opened) })
    const step = hooks.get('turn.step') as Hook<'turn.step'>
    for await (const _ of step({} as EngineInterface, { turnId, index: 0, model: 'm', messageCount: 1 }, next as never)) { /* consume */ }
  }
  const patch = (lines: string[]) => ({ structuredPatch: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 2, lines }] })
  await call('turn.start', { turnId: 't1', text: 'fix it' }, {})
  await openTool('t1', 'e1', 'Edit')
  await call('tool.call', { tool_use_id: 'e1', tool: 'Edit', file_path: 'src/a.ts', old_string: 'a', new_string: 'b' }, { result: patch(['-a', '+b', '+c']) })
  await openTool('t1', 'ag', 'Agent')
  await call('tool.call', { tool_use_id: 'ag', tool: 'Agent', description: 'Tidy', prompt: 'p' }, { result: {} })
  await call('turn.complete', { turnId: 't1', reason: 'answer', answer: 'Done.', durationMs: 5 }, {})
  await call('turn.start', { turnId: 't2', text: 'why?' }, {})
  await call('turn.complete', { turnId: 't2', reason: 'answer', answer: 'Because.', durationMs: 5 }, {})
  expect(totals).toEqual([{ files: 1, added: 2, removed: 1 }, undefined])
})

test('a carried phone prompt waits through a turn that runs first, and is still announced once', async () => {
  const { hook, sent, turnRows } = capture()
  const call = (name: EventName, event: object, result: object) =>
    (hook(name) as unknown as (h: object, e: object, n: () => Promise<object>) => Promise<object>)({ session: { append: async () => ({}) } }, event, async () => result)
  const phone = { kind: 'plugin', name: 'afar' }
  await call('turn.start', { turnId: 't1', text: 'fix it' }, {})
  await call('prompt.submit', { origin: phone, text: 'and the docs', turnId: 't1' }, { text: 'and the docs' })
  await call('turn.complete', { turnId: 't1', reason: 'answer', answer: '', durationMs: 1 }, {})
  // A queued notification runs before it.
  await call('turn.start', { turnId: 't2', text: 'Background task finished' }, {})
  await call('turn.complete', { turnId: 't2', reason: 'answer', answer: '', durationMs: 1 }, {})
  await call('turn.start', { turnId: 't3', text: 'and the docs' }, {})
  const starts = sent.filter(m => m.type === 'turn.start').map(m => [m.turnId, m.text])
  expect(starts).toEqual([['t1', 'fix it'], ['t1:prompt:1', 'and the docs'], ['t2', 'Background task finished']])
  // The turn that runs it is stopped by the row the phones show for it.
  expect(turnRows).toEqual(['t1', 't1:prompt:1', 't2', 't1:prompt:1'])
})

test('a longer page is read on request, and says whether older messages are left', async () => {
  const asked: (number | undefined)[] = []
  const transcript = (count: number) => Array.from({ length: count }, (_, i) => ({ role: 'user', text: 'p' + i, toolUses: [], uuid: 'u' + i }))
  let held = 120
  const host = { session: { messages: async (args: { as?: string; last?: number }) => {
    if (!args.as) asked.push(args.last)
    const rows = transcript(Math.min(held, args.last ?? held))
    return args.as ? rows.map(r => ({ role: 'user', content: [{ type: 'text', text: r.text }] })) : rows
  } } } as unknown as EngineInterface
  const first = await historyPage(host, 'session', 50)
  expect(first.hasMore).toBe(true)
  expect(first.rows.length).toBe(50)
  const longer = await historyPage(host, 'session', 150)
  expect(longer.hasMore).toBe(false)
  expect(longer.rows.length).toBe(120)
  held = 50
  expect((await historyPage(host, 'session', 50)).hasMore).toBe(true)
  expect(asked).toEqual([50, 150, 50])
})

// How Claude Code starts the turn of a prompt this plugin submitted (checked on 2.1.287 and 2.1.335).
const framed = (text: string) => 'The afar plugin sent a message:\n' + text +
  '\n\nThis is how Claude Code surfaces a prompt a plugin submits between turns \u2014 it starts this turn in the user\'s place. Address the message above.'

test('a phone prompt framed by the engine shows as the phone\'s own words, from the phone', async () => {
  const { fire, sent } = capture()
  await fire('prompt.submit', { origin: { kind: 'plugin', name: 'afar' }, text: 'Say hi\n\nthen stop' }, { text: 'Say hi\n\nthen stop' })
  await fire('turn.start', { turnId: 't1', text: framed('Say hi\n\nthen stop') }, { turnId: 't1' })
  expect(sent.filter(m => m.type === 'turn.start')).toEqual([
    { v: 1, type: 'turn.start', sessionId: 'session', turnId: 't1', text: 'Say hi\n\nthen stop', from: 'phone' },
  ])
  // On 2.1.287 the prompt.submit of a prompt this plugin sent goes unseen: the frame alone says it is the phone's.
  await fire('turn.start', { turnId: 't3', text: framed('Unseen submit') }, { turnId: 't3' })
  expect(sent.filter(m => m.type === 'turn.start').at(-1)).toMatchObject({ turnId: 't3', text: 'Unseen submit', from: 'phone' })
  // Another plugin's frame is that plugin's business and stays as the engine wrote it.
  const other = framed('x').replace('afar', 'other')
  await fire('turn.start', { turnId: 't2', text: other }, { turnId: 't2' })
  expect(sent.filter(m => m.type === 'turn.start').at(-1)).toMatchObject({ text: other, from: 'computer' })
})

test('a bare phone prompt whose submit this plugin did not hear is still the phone\'s, once', async () => {
  const { fire, sent } = capture()
  // Seen on 2.1.339: an `asUser` prompt starts its turn with the words alone and no prompt.submit here.
  rememberSender('List the open TODOs', 'iPhone')
  await fire('turn.start', { turnId: 't1', text: 'List the open TODOs' }, { turnId: 't1' })
  expect(sent.filter(m => m.type === 'turn.start').at(-1)).toMatchObject({ turnId: 't1', text: 'List the open TODOs', from: 'phone' })
  // Taken once: the same words typed on the computer later are the computer's.
  await fire('turn.start', { turnId: 't2', text: 'List the open TODOs' }, { turnId: 't2' })
  expect(sent.filter(m => m.type === 'turn.start').at(-1)).toMatchObject({ turnId: 't2', from: 'computer' })
})

test('each main step says the effort level its request asks for; a subagent\'s step says nothing of the session\'s', async () => {
  const { hook, efforts } = capture()
  const result = { turnId: 't', index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: null } as const
  async function* source() { return result }
  const next = () => Object.assign(source(), { result: Promise.resolve(result) })
  const steps: Partial<TurnStepInput>[] = [{ effort: 'high' }, { effort: 'xhigh', agentId: 'child' }, { effort: 12000 }, {}, { effort: 'max' }]
  for (const step of steps) {
    const e = { turnId: 't', index: 0, model: 'test', messageCount: 1, ...step }
    for await (const _ of hook('turn.step')({} as EngineInterface, e, next as unknown as Parameters<Hook<'turn.step'>>[2])) { /* the model step */ }
  }
  // A thinking budget, or a model without effort, leaves no level current.
  expect(efforts).toEqual(['high', undefined, undefined, 'max'])
})
