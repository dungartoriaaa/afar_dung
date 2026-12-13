import type { EngineInterface, On, SessionMessage } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { forgetTasks, installTasks, taskBoard, withTaskCards } from '../src/mirror/tasks'
import { installStream } from '../src/mirror/stream'
import type { StreamContext } from '../src/mirror/stream'
import { applyTaskCall, isPlanTool, replayTasks, settleTasks, tasksFromHistory, type Task } from '../src/views/tasks'
import type { Message } from '../src/vendor/deps.js'

const create = (id: string, subject: string) => ({ tool: 'TaskCreate', input: { subject, description: '' }, result: { task: { id, subject } } })
const update = (taskId: string, change: object) => ({ tool: 'TaskUpdate', input: { taskId, ...change }, result: { success: true, taskId } })

test('task tools build the list in order, update it in place, and delete from it', () => {
  let list: readonly Task[] = []
  for (const call of [create('1', 'Read the cart code'), create('2', 'Round once'), update('1', { status: 'in_progress' }),
    update('1', { status: 'completed' }), update('2', { status: 'in_progress', subject: 'Round once in orderTotal' }),
    create('3', 'Drop me'), update('3', { status: 'deleted' }), update('9', { status: 'completed' })]) {
    list = applyTaskCall(list, call)
  }
  expect(list).toEqual([
    { taskId: '1', text: 'Read the cart code', status: 'completed' },
    { taskId: '2', text: 'Round once in orderTotal', status: 'in_progress' },
  ])
  // A failed update changes nothing; a new task after all were done starts a fresh list.
  expect(applyTaskCall(list, { ...update('2', { status: 'completed' }), result: { success: false } })).toBe(list)
  const done = applyTaskCall(list, update('2', { status: 'completed' }))
  expect(applyTaskCall(done, create('4', 'Next job'))).toEqual([{ taskId: '4', text: 'Next job', status: 'pending' }])
})

test('the older todo list replaces the whole list, and empty items are skipped', () => {
  const list = applyTaskCall([], { tool: 'TodoWrite', input: { todos: [
    { content: 'Write the test', status: 'completed', activeForm: 'Writing the test' },
    { content: ' ', status: 'pending', activeForm: '' },
    { content: 'Run it', status: 'in_progress', activeForm: 'Running it' },
  ] }, result: {} })
  expect(list).toEqual([
    { taskId: 'todo-1', text: 'Write the test', status: 'completed' },
    { taskId: 'todo-3', text: 'Run it', status: 'in_progress' },
  ])
})

test('the transcript rebuilds the list, a subagent\'s calls included, and skips calls not answered yet', () => {
  const row = (toolUses: SessionMessage['toolUses']) => ({ type: 'assistant', text: '', toolUses }) as unknown as SessionMessage
  const rows = [
    row([{ tool_use_id: 'a', tool: 'TaskCreate', input: { subject: 'Plan' }, result: { task: { id: '1', subject: 'Plan' } } }]),
    row([{ tool_use_id: 'b', tool: 'Agent', input: {}, result: { status: 'completed', taskCalls: [
      { name: 'TaskCreate', input: { subject: 'Search' }, result: 'Task #2 created successfully: Search' },
      { name: 'TaskUpdate', input: { taskId: '2', status: 'completed' }, result: 'Updated task #2 status' },
    ] } }]),
    row([{ tool_use_id: 'c', tool: 'TaskUpdate', input: { taskId: '1', status: 'in_progress' } }]),
  ]
  expect(tasksFromHistory(rows)).toEqual([
    { taskId: '1', text: 'Plan', status: 'pending' },
    { taskId: '2', text: 'Search', status: 'completed' },
  ])
})

test('each change reaches the phones whole, built on the transcript, and a failed call changes nothing', async () => {
  const sent: Message[] = []
  const context = { sessionId: 'tasks-s1', link: { now: (m: Message) => { sent.push(m) } } } as unknown as StreamContext
  let hook: ((h: EngineInterface, e: object, next: (e: object) => Promise<object>) => Promise<object>) | undefined
  installTasks(((name: string, ...rest: unknown[]) => { if (name === 'tool.call') hook = rest.at(-1) as typeof hook }) as unknown as On, () => context)
  const host = { session: { messages: async () => [{ type: 'assistant', text: '', toolUses: [
    { tool_use_id: 'old', tool: 'TaskCreate', input: { subject: 'Earlier' }, result: { task: { id: '1', subject: 'Earlier' } } },
  ] }] } } as unknown as EngineInterface
  await hook!(host, { tool: 'TaskCreate', tool_use_id: 'n', subject: 'Now' }, async () => ({ result: { task: { id: '2', subject: 'Now' } } }))
  await hook!(host, { tool: 'TaskUpdate', tool_use_id: 'u', taskId: '2', status: 'in_progress' }, async () => ({ isError: true, result: 'no' }))
  expect(sent).toEqual([{ v: 1, type: 'tasks.update', sessionId: 'tasks-s1', tasks: [
    { taskId: '1', text: 'Earlier', status: 'pending' }, { taskId: '2', text: 'Now', status: 'pending' },
  ] }])
  expect(await taskBoard(host, 'tasks-s1')).toEqual((sent[0] as Extract<Message, { type: 'tasks.update' }>).tasks)
})

const PLAN = 'mcp__ccd_turn__update_plan'
const plan = (input: object) => ({ tool: PLAN, input, result: [{ type: 'text', text: 'Plan updated.' }] })
const states = (list: readonly { status: string }[]) => list.map(t => t.status[0]).join('')

test('Desktop\'s plan tool is known by its server and suffix, under a renamed prefix too', () => {
  expect([PLAN, 'mcp__claude_ccd_turn__update_plan', 'mcp__planner__update_plan', 'mcp__ccd_turn__update_plan_v2', 'TaskCreate'].map(isPlanTool))
    .toEqual([true, true, false, false, false])
  // The mirror hears it by a matcher of its own, a RegExp beside the task tools' names.
  let matcher: unknown
  installTasks(((name: string, ...rest: unknown[]) => { if (name === 'tool.call') matcher = rest[0] }) as unknown as On, () => undefined)
  const tools = (matcher as { tool: (string | RegExp)[] }).tool
  expect(['mcp__claude_ccd_turn__update_plan', 'TodoWrite', 'Read'].map(name => tools.some(m => (typeof m === 'string' ? m === name : m.test(name)))))
    .toEqual([true, true, false])
})

test('a plan is set whole, advanced, and marked by place', () => {
  let list = applyTaskCall([], plan({ scope: 'first_task', items: [
    { content: 'Read the cart code', status: 'in_progress' }, { content: 'Round once', status: 'pending' },
    { content: 'Migrate totals', status: 'pending' }, { content: 'Run the tests', status: 'pending' },
  ] }))
  expect(list[0]).toEqual({ taskId: 'plan-1', text: 'Read the cart code', status: 'in_progress' })
  const seen = [states(list)]
  for (const input of [{ advance: true }, { done: [2, 3], start: 4 }, { advance: true }]) {
    list = applyTaskCall(list, plan(input))
    seen.push(states(list))
  }
  // `i` in progress, `p` pending, `c` completed.
  expect(seen).toEqual(['ippp', 'cipp', 'ccci', 'cccc'])
  // Starting a step keeps the one in progress; advancing a finished plan, or an empty call, changes nothing.
  const two = applyTaskCall(applyTaskCall([], plan({ items: [{ content: 'A', status: 'in_progress' }, { content: 'B', status: 'pending' }] })), plan({ start: 2 }))
  expect(states(two)).toBe('ii')
  expect(applyTaskCall(list, plan({ advance: true }))).toBe(list)
  expect(applyTaskCall(list, plan({}))).toBe(list)
  // A new plan replaces the finished one whole.
  expect(applyTaskCall(list, plan({ scope: 'new_task', items: [{ content: 'Next job', status: 'pending' }] })))
    .toEqual([{ taskId: 'plan-1', text: 'Next job', status: 'pending' }])
})

test('the transcript rebuilds the plan and each turn\'s card, leaving out failed calls and a subagent\'s plan', () => {
  const row = (toolUses: SessionMessage['toolUses']) => ({ type: 'assistant', text: '', toolUses }) as unknown as SessionMessage
  const done = [{ type: 'text', text: 'Plan updated.' }]
  const rows = [
    row([{ tool_use_id: 'p1', tool: PLAN, input: { scope: 'first_task', items: [{ content: 'One', status: 'in_progress' }, { content: 'Two', status: 'pending' }] }, result: done }]),
    row([{ tool_use_id: 'bad', tool: PLAN, input: { items: [{ content: 'Lost', status: 'pending' }] }, text: 'items also needs "scope"', isError: true }]),
    row([{ tool_use_id: 'a', tool: 'Agent', input: {}, result: { status: 'completed', taskCalls: [
      { name: PLAN, input: { items: [{ content: 'Sub plan', status: 'pending' }] }, result: done },
    ] } }]),
    row([{ tool_use_id: 'p2', tool: PLAN, input: { advance: true }, result: done }]),
  ]
  const { tasks, cards } = replayTasks(rows)
  expect(states(tasks)).toBe('ci')
  expect([...cards.keys()]).toEqual(['p1', 'p2'])
  expect(states(cards.get('p1')!)).toBe('ip')
})

type Hook = (h: object, e: object, n: (e: object) => Promise<object>) => Promise<object>

function mirror(sessionId: string, rows: object[] = []) {
  const sent: Message[] = []
  const context = { sessionId, setTurn() {}, setStatus() {}, link: { now: (m: Message) => { sent.push(m) }, paced() {}, endBlock() {}, endTurn() {}, present: () => true } } as unknown as StreamContext
  const hooks = new Map<string, Hook>()
  const on = ((name: string, ...rest: unknown[]) => { if (!hooks.has(name)) hooks.set(name, rest.at(-1) as Hook) }) as unknown as On
  installTasks(on, () => context)
  installStream(on, () => context)
  const host = { session: { messages: async () => rows } }
  const call = (name: string, e: object, result: object = {}) => hooks.get(name)!(host, e, async () => result)
  const lists = () => sent.filter(m => m.type === 'tasks.update').map(m => states((m as Extract<Message, { type: 'tasks.update' }>).tasks))
  return { call, lists, sent }
}

test('each plan and task call reaches the phones in order, a finished list stays into the next turn, and a subagent\'s plan is left alone', async () => {
  const { call, lists } = mirror('tasks-s2')
  const ok = { result: [{ type: 'text', text: 'Plan updated.' }] }
  await call('turn.start', { turnId: 't1', text: 'fix the totals' })
  await call('tool.call', { tool: PLAN, tool_use_id: 'p1', scope: 'first_task', items: [
    { content: 'Read', status: 'in_progress' }, { content: 'Fix', status: 'pending' }, { content: 'Test', status: 'pending' }] }, ok)
  await call('tool.call', { tool: PLAN, tool_use_id: 'sub', agentId: 'agent-1', items: [{ content: 'Sub step', status: 'pending' }] }, ok)
  await call('tool.call', { tool: PLAN, tool_use_id: 'p2', advance: true }, ok)
  await call('tool.call', { tool: PLAN, tool_use_id: 'p3', start: 3 }, { ...ok, isError: true })
  await call('tool.call', { tool: PLAN, tool_use_id: 'p4', done: [2], start: 3 }, ok)
  await call('tool.call', { tool: PLAN, tool_use_id: 'p5', advance: true }, ok)
  await call('turn.start', { turnId: 't2', text: 'now the docs' })
  await call('tool.call', { tool: 'TaskCreate', tool_use_id: 'c1', subject: 'Write the docs' }, { result: { task: { id: '1', subject: 'Write the docs' } } })
  await call('tool.call', { tool: 'TaskUpdate', tool_use_id: 'u1', taskId: '1', status: 'in_progress' }, { result: { success: true } })
  await call('tool.call', { tool: 'TodoWrite', tool_use_id: 'w', agentId: 'agent-2', todos: [{ content: 'Sub todo', status: 'pending', activeForm: '' }] }, { result: {} })
  await call('tool.call', { tool: 'TaskUpdate', tool_use_id: 'u2', taskId: '1', status: 'completed' }, { result: { success: true } })
  // The finished plan is not cleared when t2 starts; t2's first task replaces it.
  expect(lists()).toEqual(['ipp', 'cip', 'cci', 'ccc', 'p', 'i', 'c'])
})

test('a history page carries each turn\'s card after that turn\'s rows', async () => {
  const done = [{ type: 'text', text: 'Plan updated.' }]
  const { call } = mirror('tasks-s3', [{ role: 'assistant', text: '', toolUses: [
    { tool_use_id: 'p1', tool: PLAN, input: { scope: 'first_task', items: [{ content: 'One', status: 'in_progress' }] }, result: done },
    { tool_use_id: 'p2', tool: PLAN, input: { advance: true }, result: done },
  ] }])
  await call('tool.call', { tool: 'Read', tool_use_id: 'r' }, { result: {} })
  await call('turn.start', { turnId: 't3', text: 'next' })
  await call('tool.call', { tool: PLAN, tool_use_id: 'p3', scope: 'new_task', items: [{ content: 'Two', status: 'in_progress' }] }, { result: done })
  const step = (stepId: string) => ({ v: 1, type: 'step.update', sessionId: 'tasks-s3', stepId, status: 'done', text: '' }) as Message
  const turn = (turnId: string) => ({ v: 1, type: 'turn.start', sessionId: 'tasks-s3', turnId, text: '', from: 'computer' }) as Message
  const page = withTaskCards('tasks-s3', [turn('t1'), step('p1'), step('p2'), step('x'), turn('t2'), step('y'), turn('t3'), step('p3')])
  expect(page.map(m => (m.type === 'tasks.update' ? 'card:' + states(m.tasks) : m.type === 'turn.start' ? m.turnId : (m as { stepId: string }).stepId)))
    .toEqual(['t1', 'p1', 'p2', 'x', 'card:c', 't2', 'y', 't3', 'p3', 'card:i'])
})

test("a turn's end settles the step it left in progress: done after an answer, stopped after a stop", () => {
  const list = applyTaskCall([], plan({ items: [{ content: 'A', status: 'completed' }, { content: 'B', status: 'in_progress' },
    { content: 'C', status: 'pending' }] }))
  // `s` stopped; a step not started stays pending.
  expect([states(settleTasks(list, 'answer')), states(settleTasks(list, 'stopped'))]).toEqual(['ccp', 'csp'])
  const done = settleTasks(list, 'answer')
  expect(settleTasks(done, 'stopped')).toBe(done)
  // A stopped step holds no new task back: the list is not finished.
  const stopped = settleTasks(applyTaskCall([], plan({ items: [{ content: 'A', status: 'in_progress' }] })), 'stopped')
  expect(applyTaskCall(stopped, create('2', 'B')).map(t => t.status)).toEqual(['stopped', 'pending'])
})

test("the transcript settles each turn's step at the next prompt, and the last turn only once it is over", () => {
  const ok = [{ type: 'text', text: 'Plan updated.' }]
  const prompt = (text: string) => ({ role: 'user', text, toolUses: [] }) as SessionMessage
  const call = (id: string, input: object) => ({ role: 'assistant', text: '', toolUses: [{ tool_use_id: id, tool: PLAN, input, result: ok }] }) as SessionMessage
  const result = (id: string) => ({ role: 'user', text: '', toolUses: [], toolResults: [{ tool_use_id: id, text: 'Plan updated.' }] }) as unknown as SessionMessage
  const answer = (text: string) => ({ role: 'assistant', text, toolUses: [] }) as SessionMessage
  const rows = [
    prompt('plan it'), call('p1', { items: [{ content: 'A', status: 'in_progress' }, { content: 'B', status: 'pending' }] }), result('p1'),
    answer('Read it.'),
    prompt('go on'), call('p2', { advance: true }), result('p2'), { role: 'user', text: '[Request interrupted by user]', toolUses: [] } as SessionMessage,
    prompt('a new plan'), call('p3', { items: [{ content: 'X', status: 'in_progress' }] }), result('p3'),
  ]
  const running = replayTasks(rows)
  expect([states(running.cards.get('p1')!), states(running.cards.get('p2')!), states(running.tasks)]).toEqual(['cp', 'cs', 'i'])
  // Over with no answer after its call: the process ended mid-turn, so the step stopped.
  expect(states(replayTasks(rows, true).tasks)).toBe('s')
  expect(states(replayTasks(rows, true).cards.get('p3')!)).toBe('s')
  expect(states(tasksFromHistory([...rows, answer('Done.')], true))).toBe('c')
})

test("a live turn's end settles the checklist on the phones and in its card, and a list with nothing in hand stays as it is", async () => {
  const { call, lists } = mirror('tasks-s4')
  const ok = { result: [{ type: 'text', text: 'Plan updated.' }] }
  await call('turn.start', { turnId: 't1', text: 'plan it' })
  await call('tool.call', { tool: PLAN, tool_use_id: 'p1', items: [{ content: 'A', status: 'in_progress' }, { content: 'B', status: 'pending' }] }, ok)
  await call('turn.complete', { turnId: 't1', reason: 'answer', answer: 'Read it.', durationMs: 1000 })
  await call('turn.start', { turnId: 't2', text: 'go on' })
  await call('tool.call', { tool: PLAN, tool_use_id: 'p2', start: 2 }, ok)
  await call('turn.complete', { turnId: 't2', reason: 'aborted', answer: '', durationMs: 1000, isAborted: true })
  await call('turn.start', { turnId: 't3', text: 'thanks' })
  await call('turn.complete', { turnId: 't3', reason: 'answer', answer: 'Glad to help.', durationMs: 1000 })
  expect(lists()).toEqual(['ip', 'cp', 'ci', 'cs'])
  const step = (stepId: string) => ({ v: 1, type: 'step.update', sessionId: 'tasks-s4', stepId, status: 'done', text: '' }) as Message
  const turn = (turnId: string) => ({ v: 1, type: 'turn.start', sessionId: 'tasks-s4', turnId, text: '', from: 'computer' }) as Message
  const page = withTaskCards('tasks-s4', [turn('t1'), step('p1'), turn('t2'), step('p2')])
  expect(page.flatMap(m => (m.type === 'tasks.update' ? [states(m.tasks)] : []))).toEqual(['cp', 'cs'])
  forgetTasks('tasks-s4')
})

test('a CLI task stays in progress across turns until a successful TaskUpdate completes it', async () => {
  const { call, lists } = mirror('tasks-cli')
  await call('turn.start', { turnId: 't1', text: 'start work' })
  await call('tool.call', { tool: 'TaskCreate', tool_use_id: 'c', subject: 'Check totals' }, { result: { task: { id: '1' } } })
  await call('tool.call', { tool: 'TaskUpdate', tool_use_id: 'u1', taskId: '1', status: 'in_progress' }, { result: { success: true } })
  await call('turn.complete', { turnId: 't1', reason: 'answer', answer: 'Waiting for totals.', durationMs: 1000 })
  await call('turn.start', { turnId: 't2', text: 'continue' })
  await call('tool.call', { tool: 'TaskUpdate', tool_use_id: 'u2', taskId: '1', status: 'completed' }, { result: { success: true } })
  expect(lists()).toEqual(['p', 'i', 'c'])
  forgetTasks('tasks-cli')
})

test('replaying a CLI transcript keeps the first card in progress after a later explicit completion', () => {
  const row = (id: string, call: ReturnType<typeof create> | ReturnType<typeof update>) =>
    ({ role: 'assistant', text: '', toolUses: [{ tool_use_id: id, ...call }] }) as SessionMessage
  const rows = [
    row('c', create('1', 'Check totals')), row('u1', update('1', { status: 'in_progress' })),
    { role: 'assistant', text: 'Waiting for totals.', toolUses: [] } as SessionMessage,
  ]
  expect(states(replayTasks(rows, true).tasks)).toBe('i')
  const replay = replayTasks([...rows, { role: 'user', text: 'continue', toolUses: [] } as SessionMessage,
    row('u2', update('1', { status: 'completed' }))], true)
  expect([states(replay.cards.get('u1')!), states(replay.tasks)]).toEqual(['i', 'c'])
})

test('a history page read once the turn is over shows its step settled, and one read mid-turn leaves it in hand', async () => {
  const rows = [{ role: 'user', text: 'plan it', toolUses: [] }, { role: 'assistant', text: '', toolUses: [{ tool_use_id: 'p1', tool: PLAN,
    input: { items: [{ content: 'A', status: 'in_progress' }] }, result: [{ type: 'text', text: 'Plan updated.' }] }] },
  { role: 'assistant', text: 'Done.', toolUses: [] }]
  const host = { session: { messages: async () => rows } } as unknown as EngineInterface
  let isOver = false
  const context = { sessionId: 'tasks-s5', isTurnOver: () => isOver, link: { now() {} } } as unknown as StreamContext
  installTasks((() => {}) as unknown as On, () => context)
  expect(states(await taskBoard(host, 'tasks-s5'))).toBe('i')
  forgetTasks('tasks-s5')
  isOver = true
  expect(states(await taskBoard(host, 'tasks-s5'))).toBe('c')
  forgetTasks('tasks-s5')
})
