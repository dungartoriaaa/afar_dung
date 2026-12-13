import type { EngineInterface, Hook, On } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { installStream, type StreamContext } from '../src/mirror/stream'
import { OUTPUT_MOST, backgroundCall, backgroundList, backgroundOutput, backgroundRestored, backgroundTaskEnded, forgetBackground, plainOutput,
  stopBackground, stopTurn, workingBackground } from '../src/mirror/background'
import { taskNotices } from '../src/views/task-notices'
import type { Message } from '../src/vendor/deps.js'

type Call = (event: object, result: object) => Promise<object>

function harness(sessionId: string) {
  const sent: Message[] = []
  const counts: number[] = []
  const context: StreamContext = {
    sessionId,
    setTurn() {},
    setStatus() {},
    setBackground(count) { counts.push(count) },
    link: { now(m) { sent.push(m) }, paced(m) { sent.push(m) }, endBlock() {}, endTurn() {}, present: () => true },
  }
  const hooks = new Map<string, unknown>()
  installStream(((name: string, handler: unknown) => hooks.set(name, handler)) as unknown as On, () => context)
  const on = (name: string, $: object = {}): Call => (event, result) =>
    (hooks.get(name) as (h: object, e: object, n: () => Promise<object>) => Promise<object>)($, event, async () => result)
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
  /** Each list of background tasks phones got, as `taskId:status`. */
  const lists = () => sent.flatMap(m => (m.type === 'agents.update' ? [(m.background ?? []).map(b => `${b.taskId}:${b.status}`)] : []))
  return { on, opens, sent, counts, lists, context }
}

const notice = (taskId: string, toolUseId: string, status: string, summary: string) =>
  `<task-notification>\n<task-id>${taskId}</task-id>\n<tool-use-id>${toolUseId}</tool-use-id>\n` +
  `<output-file>out</output-file>\n<status>${status}</status>\n<summary>${summary}</summary>\n</task-notification>`

test('a command left running in the background is listed with its label until its notification, past its turn', async () => {
  const { on, opens, sent, counts, lists, context } = harness('bg-cmd')
  await on('turn.start')({ turnId: 't1', text: 'run the tests' }, {})
  await opens('t1', [['b-1', 'Bash'], ['b-2', 'Bash']])
  await on('tool.call')({ tool_use_id: 'b-1', tool: 'Bash', command: 'npm test', description: 'Run the test suite', run_in_background: true },
    { result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'task1' } })
  // A call that ran in the foreground leaves nothing.
  await on('tool.call')({ tool_use_id: 'b-2', tool: 'Bash', command: 'ls' }, { result: { stdout: 'a', stderr: '', interrupted: false } })
  await on('turn.complete')({ turnId: 't1', reason: 'answer', answer: 'Started the tests.', durationMs: 3000 }, {})
  expect([workingBackground('bg-cmd'), counts.at(-1)]).toEqual([1, 1])
  const entry = (sent.find(m => m.type === 'agents.update') as Extract<Message, { type: 'agents.update' }>).background?.[0]
  expect(entry).toMatchObject({ taskId: 'task1', label: 'Run the test suite', kind: 'command', status: 'running' })
  // Its notification ends it; one for a task never listed changes nothing.
  for (const n of taskNotices(notice('other', 'x', 'completed', 'Background command "Other" completed (exit code 0)'))) backgroundTaskEnded(context, n)
  expect(lists().length).toBe(1)
  for (const n of taskNotices(notice('task1', 'b-1', 'completed', 'Background command "Run the test suite" completed (exit code 0)'))) {
    backgroundTaskEnded(context, n)
  }
  expect(lists()).toEqual([['task1:running'], ['task1:done']])
  expect([workingBackground('bg-cmd'), counts.at(-1)]).toEqual([0, 0])
  expect(backgroundList('bg-cmd')[0]?.endedAt).toBeDefined()
  forgetBackground('bg-cmd')
})

test('a command the engine moved to the background, a monitor, and a stop are each heard', async () => {
  const { on, opens, lists, context } = harness('bg-moved')
  await on('turn.start')({ turnId: 't1', text: 'build it' }, {})
  await opens('t1', [['b-1', 'Bash'], ['m-1', 'Monitor'], ['s-1', 'TaskStop']])
  // Past its time limit, the result names the task it became (the result's text where no fields came).
  await on('tool.call')({ tool_use_id: 'b-1', tool: 'Bash', command: 'npm run build\nnpm run pack' },
    { result: 'Command did not complete within its 120s timeout and was moved to the background (ID: moved1). Output is being written to: out' })
  await on('tool.call')({ tool_use_id: 'm-1', tool: 'Monitor', description: 'Watch the build log', timeout_ms: 60_000, command: 'tail -f log' },
    { result: { taskId: 'mon1', timeoutMs: 60_000 } })
  expect(backgroundList('bg-moved').map(b => [b.taskId, b.label, b.kind])).toEqual([
    ['moved1', 'npm run build', 'command'], ['mon1', 'Watch the build log', 'monitor']])
  // A monitor's event is no end; its stop is.
  for (const n of taskNotices(notice('mon1', 'm-1', 'running', 'Monitor event: "Watch the build log"'))) backgroundTaskEnded(context, n)
  await on('tool.call')({ tool_use_id: 's-1', tool: 'TaskStop', task_id: 'mon1' },
    { result: { message: 'Stopped', task_id: 'mon1', task_type: 'local_bash' } })
  expect(lists().at(-1)).toEqual(['moved1:running', 'mon1:stopped'])
  // Its later notification does not end it twice.
  for (const n of taskNotices(notice('mon1', 'm-1', 'killed', 'Monitor "Watch the build log" stopped'))) backgroundTaskEnded(context, n)
  expect(lists().length).toBe(3)
  forgetBackground('bg-moved')
  expect([workingBackground('bg-moved'), backgroundList('bg-moved')]).toEqual([0, []])
})

test('a subagent\'s background command and a refused call are not listed', async () => {
  const { on, opens, sent } = harness('bg-sub')
  await on('turn.start')({ turnId: 't1', text: 'go' }, {})
  await opens('t1', [['b-1', 'Bash']])
  await on('tool.call')({ tool_use_id: 'sub-1', tool: 'Bash', command: 'sleep 9', run_in_background: true, agentId: 'a1' },
    { result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'subtask' } })
  await on('tool.call')({ tool_use_id: 'b-1', tool: 'Bash', command: 'sleep 9', run_in_background: true },
    { deny: 'not allowed', result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'denied' } })
  expect([workingBackground('bg-sub'), sent.some(m => m.type === 'agents.update')]).toEqual([0, false])
})

test('a notice is matched by its call when its task id is not the one the call gave', async () => {
  const { on, opens, lists, context } = harness('bg-call')
  await on('turn.start')({ turnId: 't1', text: 'go' }, {})
  await opens('t1', [['b-1', 'PowerShell']])
  await on('tool.call')({ tool_use_id: 'b-1', tool: 'PowerShell', command: 'Start-Sleep 9', description: 'Wait a while', run_in_background: true },
    { result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'ps1' } })
  for (const n of taskNotices(notice('renamed', 'b-1', 'failed', 'Background command &quot;Wait a while&quot; failed with exit code 1'))) {
    expect(n.summary).toBe('Background command "Wait a while" failed with exit code 1')
    backgroundTaskEnded(context, n)
  }
  expect(lists().at(-1)).toEqual(['ps1:failed'])
  forgetBackground('bg-call')
})

/** A `$` whose files are `files` (path to text) and whose TaskStop check and call answer as given, each call noted. */
function fakeEngine(files: Record<string, string>, verdict: object | Error = { decision: 'allow' }, stop: object = { result: {} }) {
  const calls: object[] = []
  const fileAccess: string[] = []
  const $ = {
    fs: {
      async stat(path: string) {
        fileAccess.push(path)
        if (!(path in files)) throw new Error('ENOENT')
        return { kind: 'file', realPath: path, isLink: false, size: new TextEncoder().encode(files[path]).length }
      },
      async read(path: string, range: { offset: number; length: number }) {
        fileAccess.push(path)
        const bytes = new TextEncoder().encode(files[path]!)
        return new TextDecoder().decode(bytes.slice(range.offset, range.offset + range.length))
      },
    },
    tool: {
      async check(input: object) {
        calls.push({ check: input })
        if (verdict instanceof Error) throw verdict
        return verdict
      },
      async call(input: object) { calls.push({ call: input }); return stop },
    },
  } as unknown as EngineInterface
  return { $, calls, fileAccess }
}

const started = (sessionId: string, tool: string, id: string, result: unknown, input: object = {}) =>
  backgroundCall(sessionId, { tool_use_id: id, tool, input: { command: 'npm test', ...input }, result }, 1_000)

test('a truncated single-line task log still shows its tail when it ends in a newline', async () => {
  const file = '/logs/line.output'
  const { $ } = fakeEngine({ [file]: 'x'.repeat(OUTPUT_MOST) + 'done\n' })
  started('bg-line', 'Bash', 'call', { backgroundTaskId: 'line', backgroundOutputPath: file })
  const output = await backgroundOutput($, 'bg-line', 'line')
  expect(output.isCut).toBe(true)
  expect(output.text.endsWith('done\n')).toBe(true)
  forgetBackground('bg-line')
})

test('reading task output respects a Read restriction on the computer', async () => {
  const file = '/logs/job.output'
  started('bg-read', 'Bash', 'call', { backgroundTaskId: 'job', backgroundOutputPath: file })
  for (const verdict of [{ decision: 'deny' }, { decision: 'ask' }, { decision: 'allow', ceiling: 'deny' }]) {
    const { $, calls } = fakeEngine({ [file]: 'build finished' }, verdict)
    expect(await backgroundOutput($, 'bg-read', 'job')).toEqual({ text: '', reason: 'unreadable' })
    expect(calls).toEqual([{ check: { tool: 'Read', input: { file_path: file } } }])
  }
  forgetBackground('bg-read')
})

test('an opened command shows the output file named by its structured tool result', async () => {
  const { $ } = fakeEngine({
    '/tmp/t/run.output': 'first\n\u001b[32mPASS\u001b[0m cart\r\nloading 10%\rloading 100%\n',
  })
  started('bg-out', 'Bash', 'b-1', { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'run', backgroundOutputPath: '/tmp/t/run.output' })
  started('bg-out', 'Bash', 'b-3', { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'lost' })
  expect(await backgroundOutput($, 'bg-out', 'run')).toEqual({ text: 'first\nPASS cart\nloading 100%\n' })
  expect(await backgroundOutput($, 'bg-out', 'lost')).toEqual({ text: '', reason: 'no-file' })
  expect(await backgroundOutput($, 'bg-out', 'never')).toEqual({ text: '', reason: 'unknown' })
  started('bg-out', 'Bash', 'b-4', { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'gone', backgroundOutputPath: '/tmp/t/gone.output' })
  expect(await backgroundOutput($, 'bg-out', 'gone')).toEqual({ text: '', reason: 'unreadable' })
  expect(await backgroundOutput($, 'other-session', 'run')).toEqual({ text: '', reason: 'unknown' })
  expect(plainOutput('\u001b]0;title\u0007a\u001b[2Kb')).toBe('ab')
  forgetBackground('bg-out')
})

test('text results, notifications and records from older builds cannot authorize a task log read', async () => {
  const sessionId = 'bg-ownership'
  const file = '/other-session/job.output'
  const { $, calls, fileAccess } = fakeEngine({ [file]: 'other session log' })
  const output = () => backgroundOutput($, sessionId, 'job')
  started(sessionId, 'Bash', 'b-1', `Command was moved to the background (ID: job). Output is being written to: ${file}`)
  const fromText = await output()

  started(sessionId, 'Monitor', 'm-1', { taskId: 'job' })
  const message = taskNotices(notice('job', 'm-1', 'running', 'Monitor event: "Watch"').replace('>out<', `>${file}<`))[0]!
  backgroundTaskEnded(harness(sessionId).context, message)
  const fromNotice = await output()
  forgetBackground(sessionId)

  const legacy = { taskId: 'job', toolUseId: 'b-1', label: 'Build', kind: 'command', startedAt: 1, status: 'running', outputFile: file } as const
  backgroundRestored(sessionId, [legacy], [], 2)
  const fromLegacy = await output()
  const noFile = { text: '', reason: 'no-file' }
  expect([fromText, fromNotice, fromLegacy]).toEqual([noFile, noFile, noFile])
  expect(calls).toEqual([])
  expect(fileAccess).toEqual([])
  forgetBackground(sessionId)
})

test('an engine-issued path that resolves to a different task directory is refused', async () => {
  const file = '/this-session/job.output'
  const other = '/other-session/job.output'
  const { $, fileAccess } = fakeEngine({ [other]: 'other session log' })
  const redirected = { ...$, fs: { ...$.fs, stat: async () => ({ kind: 'file', realPath: other, isLink: false, size: 17 }) } } as unknown as EngineInterface
  started('bg-resolved', 'Bash', 'call', { backgroundTaskId: 'job', backgroundOutputPath: file })
  expect(await backgroundOutput(redirected, 'bg-resolved', 'job')).toEqual({ text: '', reason: 'unreadable' })
  expect(fileAccess).toEqual([])
  forgetBackground('bg-resolved')
})

test('a phone\'s Stop runs TaskStop where the session\'s rules let it, and says why where they deny it', async () => {
  const run = (id: string) => started('bg-stop', 'Bash', `call-${id}`, { stdout: '', stderr: '', interrupted: false, backgroundTaskId: id })
  run('a'); run('b'); run('c'); run('d')
  const allowed = fakeEngine({})
  expect(await stopBackground(allowed.$, 'bg-stop', 'a')).toEqual({ result: 'stopped' })
  expect(allowed.calls).toEqual([{ check: { tool: 'TaskStop', input: { task_id: 'a' } } }, { call: { tool: 'TaskStop', task_id: 'a' } }])
  expect(backgroundList('bg-stop').find(t => t.taskId === 'a')?.status).toBe('stopped')
  // Ended already: nothing is called.
  expect(await stopBackground(allowed.$, 'bg-stop', 'a')).toEqual({ result: 'ended' })
  expect(allowed.calls.length).toBe(2)
  // An ask is the person's, whose tap answers it.
  const asked = fakeEngine({}, { decision: 'ask' })
  expect(await stopBackground(asked.$, 'bg-stop', 'b')).toEqual({ result: 'stopped' })
  // A rule that denies TaskStop here denies the phone, with the engine's words; the command runs on.
  const denied = fakeEngine({}, { decision: 'deny', reason: 'Denied by TaskStop rule' })
  expect(await stopBackground(denied.$, 'bg-stop', 'c')).toEqual({ result: 'refused', reason: 'Denied by TaskStop rule' })
  expect(denied.calls.length).toBe(1)
  const managed = fakeEngine({}, { decision: 'allow', ceiling: 'deny', reason: 'Managed restriction' })
  expect(await stopBackground(managed.$, 'bg-stop', 'c')).toEqual({ result: 'refused', reason: 'Managed restriction' })
  expect(managed.calls.length).toBe(1)
  const hooked = fakeEngine({}, { decision: 'allow' }, { deny: 'A hook said no' })
  expect(await stopBackground(hooked.$, 'bg-stop', 'c')).toEqual({ result: 'refused', reason: 'A hook said no' })
  const broken = fakeEngine({}, new Error('no tool'))
  expect(await stopBackground(broken.$, 'bg-stop', 'd')).toEqual({ result: 'failed' })
  const unsuccessful = fakeEngine({}, { decision: 'allow' }, { isError: true, result: 'Task could not be stopped' })
  expect(await stopBackground(unsuccessful.$, 'bg-stop', 'd')).toEqual({ result: 'failed' })
  expect(backgroundList('bg-stop').filter(t => t.status === 'running').map(t => t.taskId)).toEqual(['c', 'd'])
  forgetBackground('bg-stop')
})

test('the list keeps the twenty latest ended commands', () => {
  const context = { sessionId: 'bg-many', link: { now() {} } } as unknown as StreamContext
  for (let i = 0; i < 25; i++) {
    started('bg-many', 'Bash', `c-${i}`, { stdout: '', stderr: '', interrupted: false, backgroundTaskId: `t${i}` })
    for (const n of taskNotices(notice(`t${i}`, `c-${i}`, 'completed', 'Background command "x" completed'))) backgroundTaskEnded(context, n)
  }
  expect(backgroundList('bg-many').length).toBe(20)
  forgetBackground('bg-many')
})

test('a phone\'s Stop ends the command its turn\'s abort moved to the background, as Esc does, and no later turn\'s', async () => {
  const { on, opens } = harness('bg-abort')
  const { $, calls } = fakeEngine({})
  const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve() }
  const moved = (taskId: string) => ({ result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: taskId, backgroundedByTurnAbort: true } })
  await on('turn.start')({ turnId: 't1', text: 'sleep a while' }, {})
  await opens('t1', [['b-1', 'Bash'], ['b-2', 'Bash']])
  await on('tool.call', $)({ tool_use_id: 'b-2', tool: 'Bash', command: 'npm run watch', run_in_background: true },
    { result: { backgroundTaskId: 'own' } })
  // The Bash hook can return the ID but 2.1.341 rejects tool checks issued on its aborted context.
  const interrupted = fakeEngine({}, new Error('turn aborted'))
  let finish!: () => void
  const wait = new Promise<void>(resolve => { finish = resolve })
  const pending = on('tool.call', interrupted.$)({ tool_use_id: 'b-1', tool: 'Bash', command: 'sleep 20' },
    wait.then(() => moved('stopped-1')))
  const engine = Object.assign($, { turn: { async abort() { finish() } } })
  await stopTurn(engine, 'bg-abort', 't1', () => {})
  await pending
  expect(interrupted.calls).toEqual([])
  expect(calls.filter(c => 'call' in c)).toEqual([
    { call: { tool: 'TaskStop', task_id: 'own' } }, { call: { tool: 'TaskStop', task_id: 'stopped-1' } },
  ])
  expect(backgroundList('bg-abort').map(t => t.status)).toEqual(['stopped', 'stopped'])
  // No phone stop targeted the next turn, so its background command keeps running.
  await on('turn.start')({ turnId: 't2', text: 'next' }, {})
  await opens('t2', [['b-3', 'Bash']])
  await on('tool.call', $)({ tool_use_id: 'b-3', tool: 'Bash', command: 'sleep 30' }, moved('kept'))
  await settle()
  expect(calls.length).toBe(4)
  expect(backgroundList('bg-abort').filter(t => t.status === 'running').map(t => t.taskId)).toEqual(['kept'])
  forgetBackground('bg-abort')
})
