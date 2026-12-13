import type { EngineInterface, Hook, On } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Identity } from '../src/contracts/identity'
import { installMirror } from '../src/mirror/index'
import { agentAnswer, agentOf, agentSpawned, forgetAgents, launchedRows } from '../src/mirror/agents'
import { backgroundList, forgetBackground, keptBackground } from '../src/mirror/background'
import { recoverWork } from '../src/mirror/recover'
import { registry } from '../src/mirror/registry'
import { mirrorSession } from '../src/mirror/session'
import { installStream, type StreamContext } from '../src/mirror/stream'
import type { Message } from '../src/vendor/deps.js'
import { fakeComputer } from './accounts-fakes'
import { localStore } from './mirror-store'

// A reload of the mod (/reload-plugins) runs register and session.start again with every module variable new, while
// the session's agents and background commands run on. Each test plays the module after the reload: its books
// empty, a fresh stream, an engine that still lists the agents, their transcripts, and what `$.state` kept.

type Rows = { role: string; text: string; toolUses: object[] }[]
type Call = (event: object, result: object) => Promise<object>

/** The engine as the reloaded module meets it. `later` is what its list says when asked again. */
function engine(options: { agents?: object[]; later?: object[]; main?: Rows; transcripts?: Record<string, Rows>; api?: Record<string, object[]> }) {
  const state = new Map<string, unknown>()
  let asked = 0
  const host = {
    // Left out: a build without the call, which the mirror reads as no agents.
    ...(options.agents && { agent: { list: async () => (asked++ && options.later ? options.later : options.agents) } }),
    session: {
      version: async () => ({ version: '2.1.335' }),
      // Busy while background agents run, as 2.1.335 reads it.
      info: async () => ({ state: { status: 'busy' } }),
      messages: async (args: { agentId?: string; as?: string } = {}) => {
        if (args.agentId === undefined) return args.as ? [] : options.main ?? []
        if (args.as === 'api') return options.api?.[args.agentId] ?? { deny: 'not kept' }
        return options.transcripts?.[args.agentId] ?? { deny: 'not kept' }
      },
    },
    state: {
      get: async (ref: { key: string }) => ({ value: state.get(ref.key), version: state.has(ref.key) ? 1 : 0 }),
      set: async (ref: { key: string }, value: unknown) => { state.set(ref.key, value); return { isSet: true, version: 1 } },
    },
  } as unknown as EngineInterface
  return { host, state }
}

/** A fresh stream, as the reloaded module installs it, and what phones get. */
function stream(sessionId: string, host: EngineInterface) {
  const sent: Message[] = []
  const agentCounts: number[] = []
  const backgroundCounts: number[] = []
  const statuses: string[] = []
  const context: StreamContext = {
    sessionId,
    setTurn() {},
    setStatus(status) { statuses.push(status) },
    setAgents(count) { agentCounts.push(count) },
    setBackground(count) { backgroundCounts.push(count) },
    link: { now(m) { sent.push(m) }, paced(m) { sent.push(m) }, endBlock() {}, endTurn() {}, present: () => true },
  }
  const hooks = new Map<string, unknown>()
  installStream(((name: string, handler: unknown) => hooks.set(name, handler)) as unknown as On, () => context)
  const on = (name: string): Call => (event, result) =>
    (hooks.get(name) as (h: EngineInterface, e: object, n: () => Promise<object>) => Promise<object>)(host, event, async () => result)
  async function opens(turnId: string, tools: [string, string][]) {
    const opened = { turnId, index: 0, answer: '', toolUses: [], stopReason: 'tool_use', usage: null } as const
    async function* source() {
      for (const [index, [id, name]] of tools.entries()) yield { kind: 'tool', id, name, index } as const
      return opened
    }
    const next = () => Object.assign(source(), { result: Promise.resolve(opened) })
    const step = hooks.get('turn.step') as Hook<'turn.step'>
    for await (const _ of step(host, { turnId, index: 0, model: 'm', messageCount: 1 }, next as never)) { /* consume */ }
  }
  const lists = () => sent.flatMap(m => (m.type === 'agents.update' ? [m.agents.map(a => `${a.agentId}:${a.status}`)] : []))
  const tasks = () => sent.flatMap(m => (m.type === 'agents.update' ? [(m.background ?? []).map(b => `${b.taskId}:${b.status}`)] : []))
  return { context, on, opens, sent, lists, tasks, agentCounts, backgroundCounts, statuses }
}

/** Lets the writes to `$.state` that follow a change land. */
async function settled() {
  for (let i = 0; i < 200; i++) await Promise.resolve()
}

const notice = (taskId: string, toolUseId: string, status: string, summary: string) =>
  `<task-notification>\n<task-id>${taskId}</task-id>\n<tool-use-id>${toolUseId}</tool-use-id>\n` +
  `<output-file>out</output-file>\n<status>${status}</status>\n<summary>${summary}</summary>\n</task-notification>`

const launch = (id: string, agentId: string, description: string, prompt: string) => ({
  tool_use_id: id, tool: 'Agent', input: { description, subagent_type: 'Explore', prompt, run_in_background: true },
  result: { status: 'async_launched', agentId, description, prompt, outputFile: 'out' }, text: 'Async agent launched.',
})

/** The session the owner reloaded in: two background agents (one with a nested one), a teammate, a plugin's own agent. */
function reloaded() {
  return engine({
    agents: [
      { id: 'b1', description: 'Review the cart', type: 'Explore', status: 'running', kind: 'local_agent', startTime: 1000, model: 'claude-sonnet' },
      // As 2.1.287 lists it: no kind, start time or model.
      { id: 'b2', description: 'Check the docs', type: 'Explore', status: 'running' },
      { id: 'n1', description: 'Dig', type: 'Explore', status: 'running', parentId: 'b1', kind: 'local_agent', startTime: 1500 },
      { id: 'mate', description: 'Pair', type: 'teammate', status: 'running', kind: 'in_process_teammate', startTime: 900 },
      { id: 'own', description: 'Another mod\'s', type: 'general-purpose', status: 'running', kind: 'local_agent', spawnedBy: 'other' },
    ],
    // Asked again after the transcripts were read: b2 answered meanwhile.
    later: [
      { id: 'b1', description: 'Review the cart', type: 'Explore', status: 'running', kind: 'local_agent', startTime: 1000, model: 'claude-sonnet' },
      { id: 'b2', description: 'Check the docs', type: 'Explore', status: 'completed' },
      { id: 'n1', description: 'Dig', type: 'Explore', status: 'running', parentId: 'b1', kind: 'local_agent', startTime: 1500 },
    ],
    main: [
      { role: 'user', text: 'Review everything in the background.', toolUses: [] },
      // 2.1.335 names the agent on the call; on 2.1.287 only its answer does.
      { role: 'assistant', text: '', toolUses: [{ ...launch('call-b1', 'b1', 'Review the cart', 'Look closely.'), agentId: 'b1' },
        launch('call-b2', 'b2', 'Check the docs', 'Read the docs.')] },
      { role: 'assistant', text: 'Started two reviews.', toolUses: [] },
    ],
    transcripts: {
      b1: [
        { role: 'user', text: 'Look closely.', toolUses: [] },
        { role: 'assistant', text: '', toolUses: [{ tool_use_id: 'b1-read', tool: 'Read', input: { file_path: 'src/cart.ts' }, text: 'export …' }] },
        // Still open, its agent named by the engine.
        { role: 'assistant', text: '', toolUses: [{ tool_use_id: 'b1-dig', tool: 'Agent', input: { description: 'Dig', subagent_type: 'Explore',
          prompt: 'Dig in.' }, agentId: 'n1' }] },
      ],
      b2: [
        { role: 'user', text: 'Read the docs.', toolUses: [] },
        { role: 'assistant', text: '', toolUses: [{ tool_use_id: 'b2-glob', tool: 'Glob', input: { pattern: '*.md' }, result: { numFiles: 1 },
          text: 'a.md' }] },
        { role: 'assistant', text: 'The docs are fine.', toolUses: [] },
      ],
      n1: [
        { role: 'user', text: 'Dig in.', toolUses: [] },
        { role: 'assistant', text: '', toolUses: [{ tool_use_id: 'n1-grep', tool: 'Grep', input: { pattern: 'round' } }] },
      ],
    },
    api: {
      b1: [
        { role: 'user', content: [{ type: 'text', text: 'Look closely.' }] },
        { role: 'assistant', content: [{ type: 'thinking', thinking: 'The cart first.' },
          { type: 'tool_use', id: 'b1-read', name: 'Read', input: { file_path: 'src/cart.ts' } }] },
        { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'b1-read', content: 'export …' }] },
        { role: 'assistant', content: [{ type: 'tool_use', id: 'b1-dig', name: 'Agent', input: { description: 'Dig', subagent_type: 'Explore' } }] },
      ],
    },
  })
}

test('after a reload the agents still at work come back in the list, the counts and their detail, and live events carry them on', async () => {
  const { host } = reloaded()
  const phones = stream('reload-agents', host)
  await recoverWork(host, phones.context, () => true)
  // The list and the summary's count at once: b2 ended while the transcripts were read; a teammate and another mod's agent are not listed.
  expect(phones.lists()).toEqual([['b1:running', 'b2:done']])
  expect(phones.agentCounts.at(-1)).toBe(1)
  // The engine's busy is read again with the agents counted: the session's summary takes it as their work (setStatus).
  expect(phones.statuses).toEqual(['working'])
  const listed = (phones.sent.find(m => m.type === 'agents.update') as Extract<Message, { type: 'agents.update' }>).agents
  expect(listed[0]).toMatchObject({ agentId: 'b1', stepId: 'call-b1', description: 'Review the cart', subagentType: 'Explore', startedAt: 1000,
    uses: 2, line: 'Explore: Dig · 2 tool uses', isBackground: true })
  expect(listed[1]).toMatchObject({ agentId: 'b2', stepId: 'call-b2', status: 'done', totals: '1 tool use' })
  expect([agentOf('reload-agents', 'mate'), agentOf('reload-agents', 'own')]).toEqual([undefined, undefined])
  // Each opens from what its transcript holds: what it said and did in order to a phone that opens it anew; its steps,
  // above any revision a phone kept from before the reload, to one that held it, which keeps the words it had.
  expect(agentAnswer(agentOf('reload-agents', 'b1')!)).toMatchObject({ status: 'running', model: 'claude-sonnet', prompt: 'Look closely.',
    blocks: [{ blockId: 'h:1:0', kind: 'thinking', text: 'The cart first.', seq: 0 }], steps: [
      { stepId: 'b1-read', status: 'done', text: 'Read src/cart.ts', tool: 'Read', seq: 1 },
      { stepId: 'b1-dig', status: 'running', text: 'Explore: Dig', tool: 'Agent', agentId: 'n1', seq: 2 }] })
  const held = agentAnswer(agentOf('reload-agents', 'b1')!, 500)
  expect([held.rev > 500, held.steps.map(step => step.stepId), held.blocks]).toEqual([true, ['b1-read', 'b1-dig'], undefined])
  expect(agentAnswer(agentOf('reload-agents', 'b2')!)).toMatchObject({ status: 'done', prompt: 'Read the docs.', report: 'The docs are fine.' })
  expect(agentOf('reload-agents', 'n1')).toMatchObject({ parentAgentId: 'b1', rowId: 'call-b1', stepId: 'b1-dig', status: 'running' })
  // A history page gets their rows as live ones had them.
  expect(launchedRows('reload-agents').map(row => [row.stepId, row.status, row.detail, row.agentId])).toEqual([
    ['call-b1', 'done', 'Explore: Dig · 2 tool uses', 'b1'], ['call-b2', 'done', '1 tool use', 'b2']])

  // The nested agent works on: its row is b1's, which reads what it does.
  await phones.on('tool.call')({ tool_use_id: 'n1-read', tool: 'Read', file_path: 'a.md', agentId: 'n1' }, { result: {} })
  // b1 answers: its row closes with its totals, one quiet line says so, and the list and the count follow.
  await phones.on('turn.complete')({ turnId: 'bt', agentId: 'b1', reason: 'answer', answer: 'It rounds twice.', durationMs: 5000 }, {})
  const rows = phones.sent.flatMap(m => (m.type === 'step.update' ? [[m.stepId, m.status, m.detail ?? '']] : []))
  expect(rows).toEqual([['call-b1', 'done', 'Read a.md · 3 tool uses'], ['call-b1', 'done', '3 tool uses · 5s']])
  expect(phones.sent.flatMap(m => (m.type === 'turn.note' ? [[m.kind, m.text, m.status, m.agentId]] : []))).toEqual([
    ['agent', 'Review the cart', 'done', 'b1']])
  expect(phones.lists().at(-1)).toEqual(['b1:done', 'b2:done'])
  expect(phones.agentCounts.at(-1)).toBe(0)
  expect(agentAnswer(agentOf('reload-agents', 'n1')!).steps.map(step => step.stepId)).toEqual(['n1-grep', 'n1-read'])

  // Found again (a second start), nothing comes twice: no new list, no new row.
  const before = phones.sent.length
  await recoverWork(host, phones.context, () => true)
  expect(phones.sent.length).toBe(before)
  forgetAgents('reload-agents')
})

test('an agent heard live while the mirror looked stays as heard, and a mirror that closed meanwhile keeps nothing', async () => {
  const { host } = reloaded()
  const phones = stream('reload-live', host)
  agentSpawned('reload-live', { agentId: 'b1', stepId: 'live', rowId: 'live', description: 'Heard live', prompt: 'p', isBackground: true,
    startedAt: 7 })
  await recoverWork(host, phones.context, () => true)
  expect(agentOf('reload-live', 'b1')).toMatchObject({ description: 'Heard live', stepId: 'live' })
  expect(agentOf('reload-live', 'b2')?.status).toBe('done')
  forgetAgents('reload-live')

  const closed = stream('reload-closed', host)
  await recoverWork(host, closed.context, () => false)
  expect([agentOf('reload-closed', 'b1'), closed.sent.length, backgroundList('reload-closed')]).toEqual([undefined, 0, []])
})

test('a session that starts with nothing at work reads no transcript and tells the phones nothing', async () => {
  let reads = 0
  const host = { agent: { list: async () => [] }, session: { messages: async () => { reads++; return [] } },
    state: { get: async () => ({ value: undefined, version: 0 }), set: async () => ({ isSet: true, version: 1 }) } } as unknown as EngineInterface
  const phones = stream('reload-fresh', host)
  await recoverWork(host, phones.context, () => true)
  expect([reads, phones.sent.length, phones.statuses]).toEqual([0, 0, []])
})

test('background commands come back from the copy kept for the process, less those the transcript says ended meanwhile', async () => {
  // A build without `$.agent.list()`: the commands come back all the same.
  const main: Rows = []
  const { host } = engine({ main })
  const before = stream('reload-bg', host)
  await before.on('turn.start')({ turnId: 't1', text: 'run it all' }, {})
  await before.opens('t1', [['c1', 'Bash'], ['c2', 'Bash'], ['m1', 'Monitor']])
  await before.on('tool.call')({ tool_use_id: 'c1', tool: 'Bash', command: 'npm test', description: 'Run the tests', run_in_background: true },
    { result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'task1' } })
  await before.on('tool.call')({ tool_use_id: 'c2', tool: 'Bash', command: 'npm run build', run_in_background: true },
    { result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'task2' } })
  await before.on('tool.call')({ tool_use_id: 'm1', tool: 'Monitor', description: 'Watch the log', command: 'tail -f log' },
    { result: { taskId: 'mon1', timeoutMs: 60_000 } })
  await settled()
  expect((await keptBackground(host, 'reload-bg')).map(task => task.taskId)).toEqual(['task1', 'task2', 'mon1'])
  // Another session's copy is not this one's.
  expect(await keptBackground(host, 'another')).toEqual([])

  // The reload: the module's memory goes, the copy stays. Meanwhile the build ended and the monitor was stopped, heard by no mirror.
  forgetBackground('reload-bg')
  main.push({ role: 'user', text: notice('task2', 'c2', 'completed', 'Background command "npm run build" completed (exit code 0)'), toolUses: [] },
    { role: 'assistant', text: '', toolUses: [{ tool_use_id: 's1', tool: 'TaskStop', input: { task_id: 'mon1' },
      result: { message: 'Stopped', task_id: 'mon1', task_type: 'local_bash' }, text: 'Stopped' }] })
  const after = stream('reload-bg', host)
  await recoverWork(host, after.context, () => true)
  expect(after.tasks().map(list => [...list].sort())).toEqual([['mon1:stopped', 'task1:running', 'task2:done']])
  expect(after.backgroundCounts.at(-1)).toBe(1)
  expect(backgroundList('reload-bg').find(task => task.taskId === 'task1')).toMatchObject({ label: 'Run the tests', kind: 'command' })
  // Found again, nothing changes and nothing is sent.
  const sent = after.sent.length
  await recoverWork(host, after.context, () => true)
  expect(after.sent.length).toBe(sent)
  forgetBackground('reload-bg')
})

test('the summary of a mirror that started on the engine\'s busy counts the agents found and reads idle, as no main turn runs', async () => {
  const { host: engineHost } = reloaded()
  const clock = { after: () => ({ cancel() {} }), every: () => ({ cancel() {} }) }
  const host = { ...engineHost, store: localStore(), clock } as unknown as EngineInterface
  const identity = { devices: async () => [] } as unknown as Identity
  // index.ts starts it on the engine's word: busy, read as working.
  const mirror = mirrorSession(host, identity, 'https://reload.example', { sessionId: 'reload-summary', title: 'Agents', status: 'working' })
  await recoverWork(host, mirror, () => true)
  for (let i = 0; i < 500; i++) await Promise.resolve()
  const member = (await registry(host).read())[0]!
  expect([member.summary.status, member.summary.agents, member.summary.background, member.isTurn]).toEqual(['idle', 1, undefined, false])
  forgetAgents('reload-summary')
})

test('a session idle again before its mirror is up, as after /reload-plugins, shows idle on the phones, not the busy read first', async () => {
  // Claude Code runs /reload-plugins as a command: busy while the module loads, and so as start() reads the session,
  // then idle once the reload is done, raised to a module whose mirror is not up yet.
  for (const heardIdle of [true, false]) {
    const { $ } = fakeComputer({ version: '2.1.335' })
    let open!: () => void
    const reading = new Promise<void>(resolve => { open = resolve })
    Object.assign($.session, { info: async () => ({ state: { status: 'busy' } }),
      surface: async () => { await reading; return 'terminal' }, messages: async () => [] })
    Object.assign($, { store: localStore(), ui: { status() {} }, command: { run: async () => ({}) },
      clock: { every: () => ({ cancel() {} }), after: () => ({ cancel() {} }) } })
    const identity = { devices: async () => [{ deviceId: 'phone', ticketId: 'pair', label: 'Phone' }] } as unknown as Identity
    const hooks = new Map<string, (host: EngineInterface, event: object, next: (e: object) => Promise<object>) => Promise<unknown>>()
    installMirror(((name: string, match: unknown, hook?: unknown) => {
      if (name === 'classic.SessionStart' || name === 'session.*') hooks.set(name, (hook ?? match) as never)
    }) as unknown as On, { identity, relayUrl: 'http://127.0.0.1:8787' })
    const told = (status: string) => hooks.get('session.*')!($, { status },
      Object.assign(async (e: object) => e, { event: 'session.state' }))
    const starting = hooks.get('classic.SessionStart')!($, { session_id: await $.session.id(), source: 'startup' }, async () => ({}))
    await settled()
    // Raised again as the module loads during the reload, then the reload ends.
    await told('busy')
    if (heardIdle) await told('idle')
    open()
    await starting
    const [member] = await registry($).read()
    // Heard nothing more, the mirror starts on what it read: the session is still at work.
    expect([heardIdle, member?.summary.status]).toEqual([heardIdle, heardIdle ? 'idle' : 'working'])
  }
})
