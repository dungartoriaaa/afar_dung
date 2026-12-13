import type { CommandInfo, ConfigRow, EngineInterface, On } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Identity } from '../src/contracts/identity'
import { sessionCommands } from '../src/mirror/commands'
import { phoneControls, phoneMayRun } from '../src/mirror/controls'
import { mirrorSession } from '../src/mirror/session'
import { modelChoices } from '../src/mirror/models'
import { ownCommandOf } from '../src/mirror/own-commands'
import { effortIn } from '../src/mirror/effort'
import { widens } from '../src/mirror/modes'
import { registry } from '../src/mirror/registry'
import { installStream } from '../src/mirror/stream'
import type { Message } from '../src/vendor/deps.js'
import { promptText } from '../src/views/prompt'
import { localStore } from './mirror-store'

const engine = { plugin: 'engine', tier: 'core' } as const
const listed: CommandInfo[] = [
  { name: 'compact', description: 'Free up context by summarizing the conversation so far', source: 'builtin' },
  { name: 'context', description: 'Show current context\nusage. '.repeat(20), source: 'builtin' },
  { name: 'fewer-permission-prompts', description: 'Add an allowlist', source: 'builtin' },
  { name: 'config', description: 'Set a setting by key', source: 'builtin' },
  { name: 'deploy-notes', description: 'Write release notes', source: 'user' },
  { name: 'afar', description: 'Pair a phone', source: 'plugin', plugin: 'afar' },
  { name: 'server:prompt', description: 'An MCP prompt', source: 'mcp' },
  { name: '__remote-workflow', description: 'Internal', source: 'user' },
]
function model(change: Partial<ConfigRow> = {}): ConfigRow {
  return { key: 'model', label: 'Model', kind: 'choice', value: 'opus', options: ['default', 'sonnet', 'opus', 'haiku'],
    provider: engine, isLocked: false, ...change }
}

/**
 * Built-ins this engine lists beside the others, and what each prints when run;
 * the mode the engine holds (`$.state`, unset: it serves none) and whether the
 * settings turn bypass permissions off; `planRefused`: /plan leaves the engine's
 * mode as it was; `others`: commands listed beside these; `midTurn`: a turn runs
 * until `endTurn()`, and the engine holds every command until then, as it queues
 * one until the session is idle. This file's host says no version, so it counts
 * as the newest build. `desktop`: Claude Desktop hosts the session and serves its
 * session tool, which switches at once to a mode that does less and waits for
 * `atComputer()` before one that does more; `lateReads`: the engine reports the
 * old mode that many reads after a switch; `fails`: the call throws. Desktop's
 * `effort` is the level `get_session` reads; its effort tool waits for
 * `atComputer()` but in bypass permissions, and `capped` lowers max to xhigh.
 */
type Extra = {
  builtins?: string[]; answers?: Record<string, string>; engineMode?: string; bypassOff?: boolean; planRefused?: boolean
  others?: CommandInfo[]; midTurn?: boolean; desktop?: { lateReads?: number; fails?: boolean; effort?: string; capped?: boolean }
  /** The merged settings the engine reads. */
  settings?: Record<string, unknown>
  /** The computer's folders take as long as you like to read (the environment never answers). */
  foldersHang?: boolean
  /**
   * The engine's transcript reads and usage answer only when `release()` is called, as a busy session's main thread
   * reading a transcript of hundreds of MB answers seconds later.
   */
  slowReads?: boolean
  component?: { name: string; order: 'early' | 'split' | 'late'; text?: string; transcript?: string }
}

/** Lets the detached work a receive started (a built-in the engine ran) finish. */
async function settle() {
  for (let i = 0; i < 200; i++) await Promise.resolve()
}

function fixture(rows: ConfigRow[] = [model()], usage?: unknown, isIdle = false, extra: Extra = {}) {
  const ran: { command: string; args?: string }[] = [], written: unknown[] = [], out: [Message, string | undefined][] = []
  const notes: string[] = [], answered: string[] = [], aborted: string[] = []
  const engine = { mode: extra.engineMode, effort: extra.desktop?.effort }
  const builtins = (extra.builtins ?? []).map(name => ({ name, description: name, source: 'builtin' as const }))
  let isTurnRunning = extra.midTurn === true
  const turnEnds: (() => void)[] = []
  const tools: [string, string, unknown][] = [], approvals: ((isApproved: boolean) => void)[] = []
  let lateReads = 0
  /** The slow reads under way, answered by release(). */
  const reads: (() => void)[] = []
  const slow = () => new Promise<void>(resolve => reads.push(resolve))
  const host = {
    store: localStore(),
    command: {
      list: async () => [...listed, ...builtins, ...(extra.others ?? [])],
      run: async (input: { command: string; args?: string }) => {
        ran.push(input)
        if (isTurnRunning) await new Promise<void>(resolve => turnEnds.push(resolve))
        await commandStarted(input.command, input.args, { kind: 'plugin', name: 'afar' })
        if (extra.component?.name === input.command) {
          if (extra.component.order !== 'late') await commandLine(input.command, input.args)
          if (extra.component.order === 'early') await commandOutput(extra.component.transcript ?? 'Transcript output')
          return { text: extra.component.text }
        }
        if (input.command === 'context') {
          const text = '## Context Usage\n\n**Tokens:** 45k / 1m'
          await commandLine(input.command)
          await commandOutput(text)
          return { text }
        }
        // /plan turns plan mode on, as the engine reports it after.
        if (input.command === 'plan' && engine.mode !== undefined && !extra.planRefused) engine.mode = 'plan'
        const text = extra.answers?.[input.command]
        return text === undefined ? {} : { text }
      },
    },
    session: {
      // The id the session runs on, which the choice it is on carries.
      model: async () => 'claude-opus-5-5',
      ...(usage !== undefined && { usage: async () => usage }),
      append: async (input: { message: { content: { text: string }[] } }) => { notes.push(input.message.content[0]!.text); return {} },
      ...(extra.slowReads && {
        messages: async () => { await slow(); return [] },
        usage: async () => { await slow(); return { context: {}, rateLimits: [] } },
      }),
    },
    state: {
      get: async (ref: { plugin: string; key: string }) => {
        if (ref.plugin !== 'engine') return { value: undefined, version: 1 }
        if (ref.key === 'servers') {
          return { value: extra.desktop && [{ name: 'ccd_session_mgmt', scope: 'dynamic', state: 'connected' }], version: 1 }
        }
        if (ref.key === 'mode' && lateReads > 0) { lateReads--; return { value: undefined, version: 1 } }
        return { value: ref.key === 'mode' ? engine.mode : undefined, version: 1 }
      },
    },
    mcp: {
      call: async (server: string, tool: string, args: { mode: string; effort: string }) => {
        if (extra.desktop?.fails) {
          if (tool !== 'get_session') tools.push([server, tool, args])
          throw new Error('not connected')
        }
        if (tool === 'get_session') {
          const read = { sessionId: 'local_one', model: 'claude-opus-5-5', permissionMode: engine.mode, ...(engine.effort && { effort: engine.effort }) }
          return { content: [{ type: 'text', text: JSON.stringify(read) }], isError: false }
        }
        tools.push([server, tool, args])
        if (tool === 'set_session_effort') {
          const isApproved = engine.mode === 'bypassPermissions' || await new Promise<boolean>(resolve => approvals.push(resolve))
          if (!isApproved) return { content: [{ type: 'text', text: 'The user declined.' }], isError: true }
          engine.effort = extra.desktop?.capped && args.effort === 'max' ? 'xhigh' : args.effort
          return { content: [{ type: 'text', text: `Effort set to ${engine.effort}.` }], isError: false }
        }
        const isApproved = !widens(engine.mode ?? 'default', args.mode) || await new Promise<boolean>(resolve => approvals.push(resolve))
        if (!isApproved) return { content: [{ type: 'text', text: 'The user declined.' }], isError: true }
        engine.mode = args.mode
        lateReads = extra.desktop?.lateReads ?? 0
        return { content: [{ type: 'text', text: 'Switched.' }], isError: false }
      },
    },
    // Desktop answers every read in time here.
    clock: { sleep: async () => {}, after: () => ({ cancel() {} }) },
    settings: {
      read: async () => ({ ...extra.settings,
        permissions: extra.bypassOff ? { disableBypassPermissionsMode: 'disable' } : {} }),
    },
    config: {
      list: async () => rows,
      set: async (input: { key: string; value: unknown }) => { written.push(input); return { value: input.value } },
    },
    turn: { abort: async (input: { turnId: string }) => { aborted.push(input.turnId); return {} } },
    ...(extra.foldersHang && { env: { get: () => new Promise(() => {}) } }),
  } as unknown as EngineInterface
  const identity = { devices: async () => [{ deviceId: 'phone', ticketId: 'pair' }] } as unknown as Identity
  const summary = { sessionId: 'one', title: '', status: 'idle' }
  type FixtureHook = (h: EngineInterface, e: object, next: () => Promise<object>) => Promise<object>
  const hooks = new Map<string, FixtureHook>()
  let publishedMode: string | undefined
  const stream = {
    sessionId: 'one', setTurn() {}, setStatus() {},
    engineMode(value: string) { publishedMode = value },
    link: { now(m: Message) { out.push([m, undefined]) }, paced() {}, endBlock() {}, endTurn() {}, present: () => true },
  }
  installStream(((name: string, match: FixtureHook | { plugin?: string; key?: string }, hook?: FixtureHook) => {
    if (typeof match === 'function') hooks.set(name, match)
    else if (hook && match.plugin === 'engine' && match.key === 'mode') hooks.set(name, hook)
  }) as On, () => stream)
  const commandStarted = (command: string, args = '', origin: { kind: string; name?: string } = { kind: 'composer' }) =>
    hooks.get('command.run')!(host, { command, args, origin }, async () => ({}))
  const commandRow = (uuid: string, type: string, text: string, kind = 'engine') => {
    const message = { type, ...(type === 'system' && { name: 'local_command' }), content: [{ type: 'text', text }] }
    return hooks.get('session.append')!(host, { door: 'command', uuid, origin: { kind }, message }, async () => ({ uuid, message }))
  }
  const commandLine = (name: string, args = '', origin?: string) => commandRow('line', 'user',
    `<command-name>/${name}</command-name><command-args>${args}</command-args>`, origin)
  const commandOutput = (text: string) => commandRow('output', 'system', `<local-command-stdout>${text}</local-command-stdout>`)
  let mode: string | undefined = 'default'
  /** The level the session's last main step asked for, or a phone's change set. */
  let effort: string | undefined
  const commands = sessionCommands(host, identity, 'owner', {
    summary: () => summary, turn: () => (isTurnRunning ? 'turn-1' : undefined), ended: () => false, active() {}, ping() {},
    answer: m => { answered.push(m.decisionId) },
    send: (message, device) => { out.push([message, device]) }, controls: phoneControls(host, () => publishedMode), mode: () => mode,
    setMode: next => { mode = next }, effort: () => effort, setEffort: next => { effort = next },
    modelChanged: () => { effort = undefined }, expireIfIdle: async () => isIdle,
  })
  const receive = async (m: Message) => {
    await registry(host).write('owner', summary, Date.now(), true)
    await commands.receive('phone', m, 'pair')
    // command.run and a setting's built-in answer once the engine ran them, after receive returns.
    await settle()
  }
  function endTurn() {
    isTurnRunning = false
    for (const end of turnEnds.splice(0)) end()
  }
  /** The person at the computer answers Desktop's approval card. */
  async function atComputer(isApproved: boolean) {
    for (const answer of approvals.splice(0)) answer(isApproved)
    await settle()
  }
  return {
    host, ran, written, out, notes, engine, answered, aborted, receive, endTurn, commandStarted, commandLine, commandOutput,
    readMail: () => commands.readMail(true),
    answerPing: () => commands.answerPing('phone'), summary,
    setMode: (next: string | undefined) => { mode = next }, tools, atComputer,
    terminalMode: (value: string) => hooks.get('state.set')?.(host, { plugin: 'engine', key: 'mode', value }, async () => ({})),
    /** A main step asked for this level, as turn.step carries it. */
    hearEffort: (level: string | undefined) => { effort = level }, effort: () => effort,
    /** How many slow reads are under way. */
    slowReads: () => reads.length,
    /** Answers the slow reads under way. */
    async release() {
      for (const read of reads.splice(0)) read()
      await settle()
    },
  }
}

/** The modes as a phone without plan sees them from default: each but the current one greyed, with its reason. */
const FROM_DEFAULT = [
  { value: 'default' }, { value: 'acceptEdits', disabled: 'computer' }, { value: 'plan', disabled: 'computer' },
  { value: 'bypassPermissions', disabled: 'start' },
]

test('Shift+Tab updates an open phone and a fresh config request reads the same mode', async () => {
  const f = fixture([], undefined, false, { engineMode: 'plan' })
  // The dispatch that started the mirror still reads Plan. The newer dispatch carries Auto.
  await f.terminalMode('auto')
  await f.receive({ v: 1, type: 'config.get', sessionId: 'one' })
  const answer = f.out[0]![0]
  expect(answer.type === 'config.state' && answer.rows.find(row => row.key === 'permissionMode')?.value).toBe('auto')
})

test('the first engine mode notification reaches an open phone even if a classic hook had named that mode earlier', async () => {
  const f = fixture([], undefined, false, { engineMode: 'plan' })
  const mirror = mirrorSession(f.host, { devices: async () => [] } as unknown as Identity, 'http://127.0.0.1:8787', f.summary)
  const shown: unknown[] = []
  mirror.link.present = () => true
  mirror.link.now = m => { if (m.type === 'config.state') shown.push(m.rows.find(row => row.key === 'permissionMode')?.value) }
  mirror.setMode('auto')
  await settle()
  mirror.engineMode('auto')
  await settle()
  expect(shown).toEqual(['plan', 'auto'])
})

test('the phone lists safe built-ins and the person\'s own commands, each on one short line', async () => {
  // Plugin and MCP commands, built-ins that change settings, and internal names stay on the computer.
  expect(listed.map(phoneMayRun)).toEqual([true, true, false, false, true, false, false, false])
  const f = fixture()
  await f.receive({ v: 1, type: 'commands.get', sessionId: 'one' })
  const [[reply, device]] = f.out as [[Message, string]]
  expect(device).toBe('phone')
  if (reply.type !== 'commands.list') throw Error('Expected commands.list')
  expect(reply.commands.map(c => c.name)).toEqual(['compact', 'context', 'deploy-notes'])
  const long = reply.commands[1]!
  expect(long.description.length).toBe(160)
  expect(long.description.includes('\n')).toBe(false)
  expect(long.description.endsWith('…')).toBe(true)
})

test('a printed command shows on every phone as the command and its answer; others come back refused', async () => {
  const f = fixture()
  await f.receive({ v: 1, type: 'command.run', sessionId: 'one', name: 'context', args: '  ', promptId: 'p1' })
  expect(f.ran).toEqual([{ command: 'context' }])
  expect(f.out).toEqual([
    [{ v: 1, type: 'turn.start', sessionId: 'one', turnId: 'cmd:p1', text: '/context', from: 'phone' }, undefined],
    [{ v: 1, type: 'turn.note', sessionId: 'one', rowId: 'cmd:p1:out', kind: 'output', text: '## Context Usage\n\n**Tokens:** 45k / 1m' }, undefined],
    [{ v: 1, type: 'session.update', session: { sessionId: 'one', title: '', status: 'idle' } }, undefined],
  ])

  f.out.length = 0
  await f.receive({ v: 1, type: 'command.run', sessionId: 'one', name: 'compact', args: ' keep the plan ', promptId: 'p2' })
  expect(f.ran.at(-1)).toEqual({ command: 'compact', args: 'keep the plan' })
  // Nothing printed: the session update alone; a turn it starts streams as a prompt.
  expect(f.out.map(([m]) => m.type)).toEqual(['session.update'])

  f.out.length = 0
  // The person's own command runs as typed, arguments and all.
  await f.receive({ v: 1, type: 'command.run', sessionId: 'one', name: 'deploy-notes', args: 'main', promptId: 'p3' })
  expect(f.ran.at(-1)).toEqual({ command: 'deploy-notes', args: 'main' })

  f.out.length = 0
  const refused = ['fewer-permission-prompts', 'config', '__remote-workflow', 'afar', 'server:prompt', 'missing']
  for (const name of refused) {
    await f.receive({ v: 1, type: 'command.run', sessionId: 'one', name, promptId: name })
  }
  expect(f.ran.length).toBe(3)
  expect(f.out.map(([m, device]) => [m.type === 'prompt.failed' && m.promptId, m.type === 'prompt.failed' && m.reason, device]))
    .toEqual(refused.map(id => [id, 'refused', 'phone']))
})

test('the phone changes the model to a menu choice and sees every permission mode, greyed where it cannot switch', async () => {
  const f = fixture()
  await f.receive({ v: 1, type: 'config.get', sessionId: 'one' })
  expect(f.out[0]).toEqual([{ v: 1, type: 'config.state', sessionId: 'one', rows: [
    { key: 'model', label: 'Model', kind: 'choice', value: 'opus', options: ['default', 'sonnet', 'opus', 'haiku'], choices: MODELS },
    { key: 'permissionMode', label: 'Permission mode', kind: 'choice', value: 'default', options: ['default'], choices: FROM_DEFAULT },
  ] }, 'phone'])

  for (const [key, value] of [['model', 'sonnet'], ['model', 'opus[9m]'], ['model', 3], ['permissionMode', 'plan'],
    ['permissionMode', 'dontAsk'], ['theme', 'light']] as const) {
    await f.receive({ v: 1, type: 'config.set', sessionId: 'one', key, value })
  }
  expect(f.written).toEqual([{ key: 'model', value: 'sonnet' }])
  // Every set is answered with the current rows, so a refused change goes back.
  expect(f.out.slice(1).map(([m, device]) => [m.type, device])).toEqual(Array(6).fill(['config.state', 'phone']))

  const locked = fixture([model({ isLocked: true })])
  locked.setMode(undefined)
  await locked.receive({ v: 1, type: 'config.set', sessionId: 'one', key: 'model', value: 'haiku' })
  expect(locked.written).toEqual([])
  expect(locked.out[0]?.[0]).toEqual({ v: 1, type: 'config.state', sessionId: 'one', rows: [
    { key: 'model', label: 'Model', kind: 'choice', value: 'opus', options: ['opus'], choices: [{ value: 'opus', model: 'claude-opus-5-5' }] },
  ] })
})

/** The model menu as the fixture's engine offers it, the id the session runs on with the choice it is on. */
const MODELS = [{ value: 'default' }, { value: 'sonnet' }, { value: 'opus', model: 'claude-opus-5-5' }, { value: 'haiku' }]

const settingsOf = (out: [Message, string | undefined][]) => out.flatMap(([m]) => (m.type === 'config.state' ? [m.rows] : []))

test('the sheet offers plan, effort and fast mode only where this engine lists their built-ins', async () => {
  const full = fixture([model()], undefined, false, { builtins: ['plan', 'effort', 'fast'] })
  full.setMode('auto')
  await full.receive({ v: 1, type: 'config.get', sessionId: 'one' })
  expect(settingsOf(full.out)[0]).toEqual([
    { key: 'model', label: 'Model', kind: 'choice', value: 'opus', options: ['default', 'sonnet', 'opus', 'haiku'], choices: MODELS },
    // Auto is listed while the session is in it, the one time a mod can tell the computer offers it.
    { key: 'permissionMode', label: 'Permission mode', kind: 'choice', value: 'auto', options: ['plan', 'auto'], choices: [
      { value: 'default', disabled: 'computer' }, { value: 'acceptEdits', disabled: 'computer' }, { value: 'plan' }, { value: 'auto' },
      { value: 'bypassPermissions', disabled: 'start' },
    ] },
    // No step heard yet and no read of fast mode: no value is marked current.
    { key: 'effort', label: 'Effort', kind: 'choice', value: '', options: ['low', 'medium', 'high', 'xhigh', 'max', 'auto'] },
    { key: 'fast', label: 'Fast mode', kind: 'choice', value: '', options: ['on', 'off'] },
  ])

  // Plan is offered from every mode, as Shift+Tab reaches it; a mode outside the cycle shows while current.
  full.out.length = 0
  for (const mode of ['bypassPermissions', 'default', 'acceptEdits', 'dontAsk', 'plan']) {
    full.setMode(mode)
    await full.receive({ v: 1, type: 'config.get', sessionId: 'one' })
  }
  const modeRows = settingsOf(full.out).map(rows => rows.find(r => r.key === 'permissionMode'))
  expect(modeRows.map(row => row?.options))
    .toEqual([['plan', 'bypassPermissions'], ['default', 'plan'], ['acceptEdits', 'plan'], ['plan', 'dontAsk'], ['plan']])
  expect(modeRows[3]?.choices?.map(c => c.value)).toEqual(['default', 'acceptEdits', 'plan', 'bypassPermissions', 'dontAsk'])

  // Fast mode is hidden where the provider has none; an engine without the built-ins gets neither row.
  const some = fixture([model()], undefined, false, { builtins: ['effort'] })
  await some.receive({ v: 1, type: 'config.get', sessionId: 'one' })
  expect(settingsOf(some.out)[0]?.map(r => r.key)).toEqual(['model', 'permissionMode', 'effort'])
})

test('the phone turns plan mode on through /plan, the computer notes it, and every other change is refused', async () => {
  const f = fixture([model()], undefined, false, { builtins: ['plan'], answers: { plan: 'Enabled plan mode' } })
  for (const value of ['acceptEdits', 'auto', 'dontAsk', 'bypassPermissions', 'Plan', 'default']) {
    await f.receive({ v: 1, type: 'config.set', sessionId: 'one', key: 'permissionMode', value })
  }
  // None ran: the current mode is answered as it stands, the rest refused.
  expect(f.ran).toEqual([])
  expect(f.notes).toEqual([])

  f.out.length = 0
  await f.receive({ v: 1, type: 'config.set', sessionId: 'one', key: 'permissionMode', value: 'plan' })
  expect(f.ran).toEqual([{ command: 'plan' }])
  expect(f.written).toEqual([])
  // The built-in and its answer show on the phones, the computer says which phone did it,
  // and the phone is answered with the mode applied.
  expect(f.out.flatMap(([m]) => (m.type === 'turn.start' || m.type === 'turn.delta' ? [m.text] : []))).toEqual(['/plan', 'Enabled plan mode'])
  expect(f.notes).toEqual(['afar: mode switched to Plan from your phone'])
  expect(settingsOf(f.out).at(-1)?.find(r => r.key === 'permissionMode')?.value).toBe('plan')

  // Already in plan mode: nothing runs again.
  await f.receive({ v: 1, type: 'config.set', sessionId: 'one', key: 'permissionMode', value: 'plan' })
  expect(f.ran.length).toBe(1)

  // A session that does not list /plan (Desktop) greys plan and refuses it.
  const desktop = fixture()
  await desktop.receive({ v: 1, type: 'config.set', sessionId: 'one', key: 'permissionMode', value: 'plan' })
  expect(desktop.ran).toEqual([])
})

test('bypass permissions is refused from the phone, allowed or not, and says why it is greyed', async () => {
  for (const bypassOff of [false, true]) {
    const f = fixture([model()], undefined, false, { builtins: ['plan'], bypassOff, engineMode: 'default' })
    await f.receive({ v: 1, type: 'config.get', sessionId: 'one' })
    const row = settingsOf(f.out)[0]?.find(r => r.key === 'permissionMode')
    expect(row?.options).toEqual(['default', 'plan'])
    expect(row?.choices?.find(c => c.value === 'bypassPermissions')).toEqual({
      value: 'bypassPermissions', disabled: bypassOff ? 'settings' : 'start',
    })
    await f.receive({ v: 1, type: 'config.set', sessionId: 'one', key: 'permissionMode', value: 'bypassPermissions' })
    expect(f.ran).toEqual([])
    expect(f.engine.mode).toBe('default')
  }
})

test('the computer judges a change by the mode the engine holds now, so a stale phone or mirror cannot widen it', async () => {
  // Shift+Tab moved the session from bypass to default: no hook said so, the engine does.
  const f = fixture([model()], undefined, false, { builtins: ['plan'], engineMode: 'default' })
  f.setMode('bypassPermissions')
  await f.receive({ v: 1, type: 'config.get', sessionId: 'one' })
  const row = settingsOf(f.out)[0]?.find(r => r.key === 'permissionMode')
  expect([row?.value, row?.options]).toEqual(['default', ['default', 'plan']])

  // A phone that still shows bypass sends it back, or a mode it never offered: refused.
  for (const value of ['bypassPermissions', 'acceptEdits', 'auto']) {
    await f.receive({ v: 1, type: 'config.set', sessionId: 'one', key: 'permissionMode', value })
  }
  expect(f.ran).toEqual([])
  expect(f.engine.mode).toBe('default')
  // Every answer carries the mode as the engine holds it.
  expect(settingsOf(f.out).map(rows => rows.find(r => r.key === 'permissionMode')?.value)).toEqual(Array(4).fill('default'))

  // Plan, which the computer offers from here, goes through; the engine's own read confirms it.
  f.out.length = 0
  await f.receive({ v: 1, type: 'config.set', sessionId: 'one', key: 'permissionMode', value: 'plan' })
  expect([f.ran, f.engine.mode]).toEqual([[{ command: 'plan' }], 'plan'])
  expect(f.notes).toEqual(['afar: mode switched to Plan from your phone'])
  expect(settingsOf(f.out).at(-1)?.find(r => r.key === 'permissionMode')?.value).toBe('plan')
})

test('where the engine reads the mode, an answer naming plan mode while the engine stays put changes nothing', async () => {
  const f = fixture([model()], undefined, false,
    { builtins: ['plan'], answers: { plan: 'Plan mode is not available here' }, engineMode: 'acceptEdits', planRefused: true })
  await f.receive({ v: 1, type: 'config.set', sessionId: 'one', key: 'permissionMode', value: 'plan' })
  expect(f.ran).toEqual([{ command: 'plan' }])
  expect(f.notes).toEqual([])
  expect(settingsOf(f.out).at(-1)?.find(r => r.key === 'permissionMode')?.value).toBe('acceptEdits')
})

test('effort and fast mode change through their built-ins, and a refusal shows as the engine said it', async () => {
  const f = fixture([model()], undefined, false, {
    builtins: ['effort', 'fast'],
    answers: { effort: 'Set effort level to high', fast: 'Fast mode is not available on this provider' },
  })
  const sets: [string, string | boolean][] = [
    ['effort', 'high'], ['effort', 'turbo'], ['effort', 'high; rm'], ['fast', 'on'], ['fast', true], ['fast', 'toggle'],
  ]
  for (const [key, value] of sets) await f.receive({ v: 1, type: 'config.set', sessionId: 'one', key, value })
  expect(f.ran).toEqual([{ command: 'effort', args: 'high' }, { command: 'fast', args: 'on' }])
  expect(f.out.flatMap(([m]) => (m.type === 'turn.start' || m.type === 'turn.delta' ? [m.text] : []))).toEqual([
    '/effort high', 'Set effort level to high', '/fast on', 'Fast mode is not available on this provider',
  ])
  // Each set is answered at once with the current rows, and an applied one again once its built-in ran.
  expect(settingsOf(f.out).length).toBe(sets.length + 2)

  // Not listed (fast mode hidden on this provider): refused without running.
  const hidden = fixture([model()], undefined, false, { builtins: ['effort'] })
  await hidden.receive({ v: 1, type: 'config.set', sessionId: 'one', key: 'fast', value: 'on' })
  expect(hidden.ran).toEqual([])
})

/** True when the phone's message was handled and the loop is free for the next one, the engine still holding what it queued. */
async function handledNow(f: ReturnType<typeof fixture>, m: Message) {
  let isHandled = false
  void f.receive(m).then(() => { isHandled = true })
  for (let i = 0; i < 3; i++) await settle()
  return isHandled
}

test('a setting tapped mid-turn is answered at once, so a decision\'s answer and a stop go through before the turn ends', async () => {
  const f = fixture([model()], undefined, false, {
    builtins: ['plan', 'effort'], answers: { plan: 'Enabled plan mode', effort: 'Set effort level to high' }, midTurn: true,
  })
  expect(await handledNow(f, { v: 1, type: 'config.set', sessionId: 'one', key: 'permissionMode', value: 'plan' })).toBe(true)
  expect(await handledNow(f, { v: 1, type: 'config.set', sessionId: 'one', key: 'effort', value: 'high' })).toBe(true)
  // Both built-ins went to the engine in order, which holds them until the session is idle;
  // meanwhile the phone has the rows as they stand.
  expect(f.ran).toEqual([{ command: 'plan' }, { command: 'effort', args: 'high' }])
  expect(settingsOf(f.out).map(rows => rows.find(r => r.key === 'permissionMode')?.value)).toEqual(['default', 'default'])
  expect(f.out.some(([m]) => m.type === 'turn.start')).toBe(false)

  // The turn waits on a decision answered from the phone, then the phone stops it.
  expect(await handledNow(f, { v: 1, type: 'decision.answer', sessionId: 'one', decisionId: 'd1', choiceIds: ['yes'] })).toBe(true)
  await f.readMail()
  expect(f.answered).toEqual(['d1'])
  expect(await handledNow(f, { v: 1, type: 'turn.stop', sessionId: 'one' })).toBe(true)
  expect(f.aborted).toEqual(['turn-1'])
  expect(f.notes).toEqual([])

  // Once the turn ends the engine runs them: each answer shows, the computer notes the mode, the rows follow.
  f.endTurn()
  await settle()
  expect(f.out.flatMap(([m]) => (m.type === 'turn.start' || m.type === 'turn.delta' ? [m.text] : [])))
    .toEqual(['/plan', 'Enabled plan mode', '/effort high', 'Set effort level to high'])
  expect(f.notes).toEqual(['afar: mode switched to Plan from your phone'])
  expect(settingsOf(f.out).at(-1)?.find(r => r.key === 'permissionMode')?.value).toBe('plan')
})

test('plan, effort and fast mode are refused where a command or skill not built in shares the built-in\'s name', async () => {
  const f = fixture([model()], undefined, false, {
    builtins: ['plan', 'effort', 'fast'], answers: { plan: 'Enabled plan mode' },
    others: [
      { name: 'Plan', description: 'Our planning skill', source: 'user' },
      { name: 'effort', description: 'Estimate the work', source: 'user' },
      { name: 'fast', description: 'Speed things up', source: 'plugin', plugin: 'speed' },
    ],
  })
  await f.receive({ v: 1, type: 'config.get', sessionId: 'one' })
  // The engine might run either, so plan is greyed as one only the computer reaches (Shift+Tab),
  // and effort and fast mode are left off as where the session lists no built-in for them.
  const [rows] = settingsOf(f.out)
  expect(rows?.map(r => r.key)).toEqual(['model', 'permissionMode'])
  const row = rows?.find(r => r.key === 'permissionMode')
  expect([row?.options, row?.choices?.find(c => c.value === 'plan')]).toEqual([['default'], { value: 'plan', disabled: 'computer' }])

  const sets = [['permissionMode', 'plan'], ['effort', 'high'], ['fast', 'on']] as const
  for (const [key, value] of sets) await f.receive({ v: 1, type: 'config.set', sessionId: 'one', key, value })
  expect(f.ran).toEqual([])
  expect(f.notes).toEqual([])
})

test('a slash command\'s recorded prompt reads as the person typed it', () => {
  expect(promptText('<command-message>security-review</command-message>\n<command-name>/security-review</command-name>'))
    .toBe('/security-review')
  expect(promptText('<command-name>/compact</command-name>\n<command-message>compact</command-message>\n' +
    '<command-args> keep the plan </command-args>')).toBe('/compact keep the plan')
  expect(promptText('Explain <command-name>/x</command-name> please')).toBe('Explain <command-name>/x</command-name> please')
  expect(promptText('plain prompt')).toBe('plain prompt')
})

test('every window the engine reports reaches the phone, only the week for an account that has only the week', async () => {
  const read = async (rateLimits: object[]) => {
    const f = fixture([model()], { startedAt: 0, context: {}, rateLimits })
    await f.receive({ v: 1, type: 'config.get', sessionId: 'one' })
    const [state] = f.out.find(([m]) => m.type === 'config.state') ?? []
    return state?.type === 'config.state' ? state.usage?.limits : undefined
  }
  const week = { kind: 'seven_day', percentUsed: 46, resetsAt: '2027-01-06T12:00:00Z' }
  expect(await read([week])).toEqual([{ kind: 'seven_day', percentUsed: 46, resetsAt: Date.parse('2027-01-06T12:00:00Z') }])
  // A gateway's spend limit runs past 100; a kind Afar does not know yet goes as sent.
  expect((await read([{ kind: 'five_hour', percentUsed: 62 }, week, { kind: 'spend_limit', percentUsed: 104.5 }, { kind: 'seven_day_opus', percentUsed: 12 }]))?.map(l => [l.kind, l.percentUsed]))
    .toEqual([['five_hour', 62], ['seven_day', 46], ['spend_limit', 105], ['seven_day_opus', 12]])
  expect(await read([])).toEqual([])
})

test('the session sheet gets the context window and plan limits in whole numbers', async () => {
  const f = fixture([model()], {
    startedAt: 0,
    context: { tokens: 84_321, window: 200_000, percent: 42.2 },
    rateLimits: [
      { kind: 'five_hour', percentUsed: 23.5, resetsAt: '2027-01-01T16:00:00Z' },
      { kind: 'seven_day', percentUsed: 7 },
      { kind: 'Bad Kind', percentUsed: 1 },
    ],
  })
  await f.receive({ v: 1, type: 'config.get', sessionId: 'one' })
  const [state] = f.out.find(([m]) => m.type === 'config.state') ?? []
  expect(state?.type === 'config.state' && state.usage).toEqual({
    contextTokens: 84_321, contextWindow: 200_000, contextPercent: 42,
    limits: [{ kind: 'five_hour', percentUsed: 24, resetsAt: Date.parse('2027-01-01T16:00:00Z') }, { kind: 'seven_day', percentUsed: 7 }],
  })
  // Compaction set below the model's window, as Claude Desktop shows it: the context counts against that.
  const capped = fixture([model()], { startedAt: 0, context: { tokens: 538_800, window: 1_000_000, percent: 53.9 }, rateLimits: [] },
    false, { settings: { autoCompactWindow: 600_000 } })
  await capped.receive({ v: 1, type: 'config.get', sessionId: 'one' })
  const [cut] = capped.out.find(([m]) => m.type === 'config.state') ?? []
  expect(cut?.type === 'config.state' && cut.usage).toEqual({ contextTokens: 538_800, contextWindow: 600_000, contextPercent: 90, limits: [] })
  // A host that cannot say leaves usage out and still answers.
  const bare = fixture()
  await bare.receive({ v: 1, type: 'config.get', sessionId: 'one' })
  const [plain] = bare.out.find(([m]) => m.type === 'config.state') ?? []
  expect(plain?.type === 'config.state' && 'usage' in plain).toBe(false)
})

test("a ping is answered with the session list while the computer still reads its folders for the phone's projects", async () => {
  const f = fixture([model()], undefined, false, { foldersHang: true })
  // The listing goes on apart from the mail: the next message is read at once.
  await f.receive({ v: 1, type: 'projects.get' })
  void f.receive({ v: 1, type: 'ping' })
  await settle()
  const sent = f.out.map(([m]) => m.type)
  expect(sent).toContain('session.list')
  expect(sent).not.toContain('projects.list')
})

test('a ping is answered while the engine still reads a long transcript for the history page, image or step asked before it', async () => {
  const f = fixture([model()], undefined, false, { slowReads: true })
  const types = () => f.out.map(([m]) => m.type)
  // Each read waits on the engine; the mail goes on to the next message at once, and the ping's list goes.
  await f.receive({ v: 1, type: 'history.get', sessionId: 'one' })
  await f.receive({ v: 1, type: 'media.get', sessionId: 'one', mediaId: 'img-1' })
  await f.receive({ v: 1, type: 'step.get', sessionId: 'one', stepId: 'toolu_1' })
  await f.receive({ v: 1, type: 'ping' })
  expect(types()).toContain('session.list')
  expect(types()).not.toContain('history.start')
  // The ping's own extras (the plan meter reads the engine too) follow apart from the mail: the next ping is answered too,
  // and asks the busy engine nothing more while the first one's reads are under way.
  await f.receive({ v: 1, type: 'ping' })
  expect(types().filter(type => type === 'session.list').length).toBe(2)
  expect(types()).not.toContain('push.key')
  expect(f.slowReads()).toBe(4)
  // Once the engine answers, each read's reply goes, in the order asked.
  for (let i = 0; i < 6; i++) await f.release()
  const replies = types().filter(type => type === 'history.start' || type === 'media.refused' || type === 'step.detail')
  expect(replies).toEqual(['history.start', 'media.refused', 'step.detail'])
  expect(types().filter(type => type === 'push.key').length).toBe(1)
})

test("a ping is answered at once from the list last read, and its full answer then sends the list only if it changed", async () => {
  const f = fixture()
  const lists = () => f.out.filter(([m]) => m.type === 'session.list').length
  await f.receive({ v: 1, type: 'ping' })
  expect(lists()).toBe(1)
  f.answerPing()
  expect(lists()).toBe(2)
  // The same list: the ping's full answer adds the rest, not the list again.
  await f.receive({ v: 1, type: 'ping' })
  expect(lists()).toBe(2)
  expect(f.out.at(-1)?.[0].type).not.toBe('session.list')
  // A list that changed between the two goes.
  f.answerPing()
  f.summary.title = 'Renamed'
  await f.receive({ v: 1, type: 'ping' })
  expect(lists()).toBe(4)
  const [last] = f.out.filter(([m]) => m.type === 'session.list').at(-1)!
  expect(last.type === 'session.list' && last.sessions[0]?.title).toBe('Renamed')
})

test('a phone removed for 30 days without use gets no answer and runs nothing', async () => {
  const f = fixture([model()], undefined, true)
  await f.receive({ v: 1, type: 'commands.get', sessionId: 'one' })
  await f.receive({ v: 1, type: 'command.run', sessionId: 'one', name: 'context', promptId: 'p1' })
  await f.receive({ v: 1, type: 'ping' })
  expect(f.ran).toEqual([])
  expect(f.out).toEqual([])
})

test('a refused built-in name that a project command shares is neither listed nor run from the phone', async () => {
  const ran: string[] = []
  const controls = phoneControls({ command: {
    list: async () => [
      { name: 'config', description: 'Open settings', source: 'builtin' },
      { name: 'config', description: 'Our config checker', source: 'user' },
      { name: 'compact', description: 'Summarize', source: 'builtin' },
    ],
    run: async (input: { command: string }) => { ran.push(input.command); return {} },
  } } as unknown as EngineInterface)
  expect((await controls.commands()).map(c => c.name)).toEqual(['compact'])
  expect(await controls.run('config', undefined)).toBe(undefined)
  expect(await controls.run('compact', undefined)).toEqual({})
  expect(ran).toEqual(['compact'])
})

/** The mode row of each settings answer, as the phone reads it. */
const modeRowsOf = (out: [Message, string | undefined][]) => settingsOf(out).map(rows => rows.find(r => r.key === 'permissionMode'))
const SWITCH = ['ccd_session_mgmt', 'set_session_permission_mode'] as const

test('in Desktop the phone lists every mode Desktop offers, marking those that do more as confirmed on the computer', async () => {
  const f = fixture([model()], undefined, false, { engineMode: 'default', desktop: {} })
  await f.receive({ v: 1, type: 'config.get', sessionId: 'one' })
  const [row] = modeRowsOf(f.out)
  // In Claude Desktop's own menu order, with its mark on Auto.
  expect(row?.options).toEqual(['auto', 'default', 'acceptEdits', 'plan', 'bypassPermissions'])
  expect(row?.choices).toEqual([
    { value: 'auto', confirm: 'computer', recommended: true }, { value: 'default' }, { value: 'acceptEdits', confirm: 'computer' },
    { value: 'plan' }, { value: 'bypassPermissions', confirm: 'computer' },
  ])
  expect(row?.pending).toBeUndefined()

  // From bypass every other mode does less; the settings still turn bypass off.
  f.engine.mode = 'bypassPermissions'
  await f.receive({ v: 1, type: 'config.get', sessionId: 'one' })
  expect(modeRowsOf(f.out).at(-1)?.choices?.some(c => c.confirm)).toBe(false)
  const off = fixture([model()], undefined, false, { engineMode: 'plan', desktop: {}, bypassOff: true })
  await off.receive({ v: 1, type: 'config.get', sessionId: 'one' })
  expect(modeRowsOf(off.out)[0]?.choices?.at(-1)).toEqual({ value: 'bypassPermissions', disabled: 'settings' })
  await off.receive({ v: 1, type: 'config.set', sessionId: 'one', key: 'permissionMode', value: 'bypassPermissions' })
  expect(off.tools).toEqual([])
})

test('in Desktop a mode that does less switches at once through its session tool, read back from the engine', async () => {
  const f = fixture([model()], undefined, false, { engineMode: 'bypassPermissions', desktop: { lateReads: 3 } })
  await f.receive({ v: 1, type: 'config.set', sessionId: 'one', key: 'permissionMode', value: 'default' })
  expect(f.tools).toEqual([[...SWITCH, { session_id: 'self', mode: 'default' }]])
  expect([f.ran, f.engine.mode]).toEqual([[], 'default'])
  // No built-in ran, so nothing prints on the phones; the computer says which phone did it.
  expect(f.out.some(([m]) => m.type === 'turn.start')).toBe(false)
  expect(f.notes).toEqual(['afar: mode switched to Default from your phone'])
  // Answered at once with the mode as it stood, then with the mode the engine reports, never pending.
  expect(modeRowsOf(f.out).map(row => [row?.value, row?.pending])).toEqual([['bypassPermissions', undefined], ['default', undefined]])
})

test('in Desktop a mode that does more waits for the computer\'s approval, shown on the phone, and nothing else moves meanwhile', async () => {
  const f = fixture([model()], undefined, false, { engineMode: 'default', desktop: {}, builtins: ['effort'] })
  expect(await handledNow(f, { v: 1, type: 'config.set', sessionId: 'one', key: 'permissionMode', value: 'bypassPermissions' })).toBe(true)
  expect(modeRowsOf(f.out).at(-1)).toMatchObject({ value: 'default', pending: 'bypassPermissions' })
  // Another mode is refused while the card is up; effort (through Desktop's own tool), a stop and an answer still go through.
  await f.receive({ v: 1, type: 'config.set', sessionId: 'one', key: 'permissionMode', value: 'plan' })
  expect(f.tools.length).toBe(1)
  expect(modeRowsOf(f.out).at(-1)).toMatchObject({ value: 'default', pending: 'bypassPermissions' })
  await f.receive({ v: 1, type: 'config.set', sessionId: 'one', key: 'effort', value: 'high' })
  expect([f.ran, f.tools.map(([, tool]) => tool)]).toEqual([[], ['set_session_permission_mode', 'set_session_effort']])
  expect(f.notes).toEqual([])

  f.out.length = 0
  await f.atComputer(true)
  expect([f.engine.mode, f.engine.effort]).toEqual(['bypassPermissions', 'high'])
  expect(f.notes).toEqual(['afar: mode switched to Bypass permissions from your phone'])
  expect(modeRowsOf(f.out).at(-1)).toEqual(expect.objectContaining({ value: 'bypassPermissions' }))
  expect(modeRowsOf(f.out).at(-1)?.pending).toBeUndefined()
})

test('in Desktop a mode the person declines at the computer, or a tool that fails, leaves the mode as it was', async () => {
  const declined = fixture([model()], undefined, false, { engineMode: 'plan', desktop: {} })
  await declined.receive({ v: 1, type: 'config.set', sessionId: 'one', key: 'permissionMode', value: 'auto' })
  declined.out.length = 0
  await declined.atComputer(false)
  expect([declined.engine.mode, declined.notes]).toEqual(['plan', []])
  expect(modeRowsOf(declined.out).map(row => [row?.value, row?.pending])).toEqual([['plan', undefined]])

  const failed = fixture([model()], undefined, false, { engineMode: 'acceptEdits', desktop: { fails: true } })
  await failed.receive({ v: 1, type: 'config.set', sessionId: 'one', key: 'permissionMode', value: 'default' })
  expect([failed.tools.length, failed.engine.mode, failed.notes]).toEqual([1, 'acceptEdits', []])
  expect(modeRowsOf(failed.out).at(-1)?.value).toBe('acceptEdits')
  // The next ask is taken again: nothing waits any more.
  await failed.receive({ v: 1, type: 'config.set', sessionId: 'one', key: 'permissionMode', value: 'plan' })
  expect(failed.tools.length).toBe(2)
})

/** The effort row of each settings answer, as the phone reads it. */
const effortRowsOf = (out: [Message, string | undefined][]) => settingsOf(out).map(rows => rows.find(r => r.key === 'effort'))
const SET_EFFORT = ['ccd_session_mgmt', 'set_session_effort'] as const
const setEffort = (value: string): Message => ({ v: 1, type: 'config.set', sessionId: 'one', key: 'effort', value })

test('in a terminal the level the last step asked for shows as current, then the level a phone\'s /effort confirms', async () => {
  const capped = "Effort 'max' exceeds the cap for Opus 5.5 set by your settings or organization; set to 'xhigh' instead " +
    '(this session only): Deeper reasoning'
  const f = fixture([model()], undefined, false, { builtins: ['effort'], answers: { effort: capped } })
  f.hearEffort('high')
  await f.receive({ v: 1, type: 'config.get', sessionId: 'one' })
  expect(effortRowsOf(f.out)[0]).toEqual({
    key: 'effort', label: 'Effort', kind: 'choice', value: 'high', options: ['low', 'medium', 'high', 'xhigh', 'max', 'auto'],
  })
  // Over the cap: the level the engine says it set, not the one asked for.
  await f.receive(setEffort('max'))
  expect(f.ran).toEqual([{ command: 'effort', args: 'max' }])
  expect([f.effort(), effortRowsOf(f.out).at(-1)?.value]).toEqual(['xhigh', 'xhigh'])

  // Auto leaves no level current until the next step says one; any other answer changes nothing.
  for (const [value, answer, after] of [
    ['low', 'Set effort level to low (saved as your default for new sessions): Quickest answers', 'low'],
    ['auto', 'Effort level set to auto (this session only)', undefined],
    ['low', 'Not applied: CLAUDE_CODE_EFFORT_LEVEL=high overrides effort this session, and low is session-only (nothing saved)', 'medium'],
    ['low', "Couldn't set effort level: not available", 'medium'],
  ] as const) {
    const g = fixture([model()], undefined, false, { builtins: ['effort'], answers: { effort: answer } })
    g.hearEffort('medium')
    await g.receive(setEffort(value))
    expect([g.effort(), effortRowsOf(g.out).at(-1)?.value]).toEqual([after, after ?? ''])
  }
})

test('in Desktop the effort is its session\'s own, set through its tool and read back, auto aside', async () => {
  const f = fixture([model()], undefined, false, { engineMode: 'bypassPermissions', desktop: { effort: 'high' } })
  f.hearEffort('low')
  await f.receive({ v: 1, type: 'config.get', sessionId: 'one' })
  // Desktop's word over the level heard; its tool takes the five levels, with no /effort listed.
  expect(effortRowsOf(f.out)[0]).toEqual({
    key: 'effort', label: 'Effort', kind: 'choice', value: 'high', options: ['low', 'medium', 'high', 'xhigh', 'max'],
  })
  // In bypass permissions Desktop sets it at once; auto, and the level it holds already, move nothing.
  for (const value of ['auto', 'high', 'xhigh']) await f.receive(setEffort(value))
  expect(f.tools).toEqual([[...SET_EFFORT, { session_id: 'self', effort: 'xhigh' }]])
  expect([f.ran, f.engine.effort, f.effort(), f.notes]).toEqual([[], 'xhigh', 'xhigh', []])
  expect(effortRowsOf(f.out).map(row => [row?.value, row?.pending]))
    .toEqual([['high', undefined], ['high', undefined], ['high', undefined], ['high', undefined], ['xhigh', undefined]])

  // Desktop says no level: the one heard from the last step.
  const unsaid = fixture([model()], undefined, false, { engineMode: 'default', desktop: {} })
  unsaid.hearEffort('medium')
  await unsaid.receive({ v: 1, type: 'config.get', sessionId: 'one' })
  expect(effortRowsOf(unsaid.out)[0]?.value).toBe('medium')
})

test('in Desktop a level waits for the computer\'s approval, one at a time, and the phone gets the level Desktop holds after', async () => {
  const f = fixture([model()], undefined, false, { engineMode: 'default', desktop: { effort: 'high', capped: true } })
  expect(await handledNow(f, setEffort('max'))).toBe(true)
  expect(effortRowsOf(f.out).at(-1)).toMatchObject({ value: 'high', pending: 'max' })
  await f.receive(setEffort('low'))
  expect(f.tools).toEqual([[...SET_EFFORT, { session_id: 'self', effort: 'max' }]])
  expect(effortRowsOf(f.out).at(-1)).toMatchObject({ value: 'high', pending: 'max' })
  // Approved, Desktop lowers max to what the model offers: the phone hears that level.
  f.out.length = 0
  await f.atComputer(true)
  expect([f.engine.effort, f.effort()]).toEqual(['xhigh', 'xhigh'])
  expect(effortRowsOf(f.out).map(row => [row?.value, row?.pending])).toEqual([['xhigh', undefined]])

  // Declined, nothing moves, and the next ask is taken again.
  await f.receive(setEffort('low'))
  f.out.length = 0
  await f.atComputer(false)
  expect(f.engine.effort).toBe('xhigh')
  expect(effortRowsOf(f.out).map(row => [row?.value, row?.pending])).toEqual([['xhigh', undefined]])
  await f.receive(setEffort('medium'))
  expect(f.tools.length).toBe(3)

  // A tool that fails leaves the level heard, and nothing waits.
  const failed = fixture([model()], undefined, false, { engineMode: 'default', desktop: { fails: true } })
  failed.hearEffort('medium')
  await failed.receive(setEffort('low'))
  expect([failed.tools.length, effortRowsOf(failed.out).at(-1)?.value, effortRowsOf(failed.out).at(-1)?.pending]).toEqual([1, 'medium', undefined])
})

test('Desktop\'s session read gives a level only from its JSON text, and anything else reads as unknown', () => {
  const text = (value: string) => ({ content: [{ type: 'text', text: value }], isError: false })
  expect(effortIn(text('{"sessionId":"local_one","effort":"xhigh","permissionMode":"default"}'))).toBe('xhigh')
  for (const result of [
    text('{"effort":"auto"}'), text('{"effort":12000}'), text('{"sessionId":"local_one"}'), text('null'), text('Session not found'),
    { content: [{ type: 'text', text: '{"effort":"high"}' }], isError: true }, { content: [{ type: 'image', data: '' }], isError: false },
    { content: [], isError: false }, {},
  ]) expect(effortIn(result)).toBeUndefined()
})

test('the model menu groups variants as Claude Code does and names the model only where the session runs it', () => {
  const options = ['default', 'opus', 'opus[1m]', 'fable', 'sonnet', 'opusplan', 'claude-opus-4-8', 'haiku']
  expect(modelChoices(options, 'default', 'claude-opus-5-5')).toEqual([
    { value: 'default', model: 'claude-opus-5-5' }, { value: 'opus' }, { value: 'fable' }, { value: 'sonnet' }, { value: 'haiku' },
    { value: 'opus[1m]', group: 'more' }, { value: 'opusplan', group: 'more' },
    { value: 'claude-opus-4-8', model: 'claude-opus-4-8', group: 'more' },
  ])
  expect(modelChoices(options, 'opus[1m]', 'claude-opus-5-5[1m]')[5]).toEqual({ value: 'opus[1m]', model: 'claude-opus-5-5[1m]', group: 'more' })
  // A fallback to another family, a non-1M id for the 1M alias, or no id: nothing is named for the alias.
  for (const [value, runs] of [['opus', 'claude-sonnet-5-5'], ['opus[1m]', 'claude-opus-5-5'], ['opus', undefined], ['opusplan', 'claude-opus-5-5']]) {
    expect(modelChoices(options, value!, runs).find(c => c.value === value)?.model).toBe(undefined)
  }
})

test('a command whose run prints nothing but whose rows said it ran settles as one row with what they printed', async () => {
  const f = fixture(undefined, undefined, false, { builtins: ['rename', 'init'],
    component: { name: 'rename', order: 'early', transcript: 'Session renamed to: Plans' } })
  await f.receive({ v: 1, type: 'command.run', sessionId: 'one', name: 'rename', args: ' Plans ', promptId: 'p1' })
  expect(f.out.map(([m]) => m)).toEqual([
    { v: 1, type: 'turn.start', sessionId: 'one', turnId: 'cmd:p1', text: '/rename Plans', from: 'phone' },
    { v: 1, type: 'turn.note', sessionId: 'one', rowId: 'cmd:p1:out', kind: 'output', text: 'Session renamed to: Plans' },
    { v: 1, type: 'session.update', session: { sessionId: 'one', title: '', status: 'idle' } },
  ])
  // Its answer is in: the same line at the computer later is no longer the phone's.
  expect(ownCommandOf('one', '/rename Plans')).toBeUndefined()
  f.out.length = 0
  // One that expands into a prompt writes no command row: its turn's start shows it, so nothing more goes here.
  await f.receive({ v: 1, type: 'command.run', sessionId: 'one', name: 'init', promptId: 'p2' })
  expect(f.out.map(([m]) => m.type)).toEqual(['session.update'])
})

test('component commands settle once with their output before, across, or after the run result', async () => {
  for (const name of ['context', 'rename']) {
    for (const order of ['early', 'split', 'late'] as const) {
      for (const text of [undefined, 'Run output']) {
        const f = fixture(undefined, undefined, false, { builtins: ['rename'], component: { name, order, text } })
        const args = name === 'rename' ? 'Plans' : undefined
        const line = args ? '/' + name + ' ' + args : '/' + name
        await f.receive({ v: 1, type: 'command.run', sessionId: 'one', name, args, promptId: 'p1' })
        const rows = () => f.out.map(([m]) => m).filter(m => m.type === 'turn.start' || m.type === 'turn.delta' || m.type === 'turn.note')
        const start = { v: 1, type: 'turn.start', sessionId: 'one', turnId: 'cmd:p1', text: line, from: 'phone' }
        expect(rows()[0]).toEqual(start)
        if (order === 'late') await f.commandLine(name, args)
        if (order !== 'early') await f.commandOutput('Transcript output')
        expect(rows()).toEqual([start,
          { v: 1, type: 'turn.note', sessionId: 'one', rowId: 'cmd:p1:out', kind: 'output', text: text ?? 'Transcript output' },
        ])
        expect(ownCommandOf('one', line)).toBeUndefined()
        await f.commandLine(name, args, 'composer')
        await f.commandOutput('Computer output')
        expect(rows().slice(2).map(m => m.type === 'turn.note' && [m.kind, m.text])).toEqual([
          ['command', line], ['output', 'Computer output'],
        ])
      }
    }
  }
})

test('an identical native command before or after the result keeps its own output', async () => {
  for (const midTurn of [false, true]) {
    const f = fixture(undefined, undefined, false, { midTurn, component: { name: 'context', order: 'late' } })
    await f.receive({ v: 1, type: 'command.run', sessionId: 'one', name: 'context', promptId: 'p1' })
    await f.commandStarted('context')
    if (midTurn) {
      await f.commandLine('context')
      await f.commandOutput('Native output')
    }
    f.endTurn()
    await settle()
    await f.commandLine('context')
    await f.commandOutput('Phone output')
    if (!midTurn) {
      await f.commandLine('context')
      await f.commandOutput('Native output')
    }
    expect(f.out.flatMap(([m]) => m.type === 'turn.note' || m.type === 'turn.delta' ? [m.text] : [])).toEqual([
      ...(midTurn ? ['/context', 'Native output', 'Phone output'] : ['Phone output', '/context', 'Native output']),
    ])
    expect(ownCommandOf('one', '/context')).toBeUndefined()
  }
})

test('a model switch from the phone forgets the level the old model thought at, until a step says the new one', async () => {
  const f = fixture(undefined, undefined, false, { builtins: ['effort'] })
  f.hearEffort('medium')
  await f.receive({ v: 1, type: 'config.set', sessionId: 'one', key: 'model', value: 'haiku' })
  expect(f.written).toEqual([{ key: 'model', value: 'haiku' }])
  expect(f.effort()).toBeUndefined()
  const [reply] = f.out.at(-1)!
  if (reply.type !== 'config.state') throw Error('Expected config.state')
  expect(reply.rows.find(r => r.key === 'effort')?.value).toBe('')
  // A refused switch leaves the level as heard.
  f.hearEffort('high')
  await f.receive({ v: 1, type: 'config.set', sessionId: 'one', key: 'model', value: 'opus[9m]' })
  expect(f.effort()).toBe('high')
})

