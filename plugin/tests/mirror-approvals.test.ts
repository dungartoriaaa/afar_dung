import type { ClassicHookInputs, EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Identity } from '../src/contracts/identity'
import { agentSpawned, forgetAgents } from '../src/mirror/agents'
import { approvals, permissionDialog, PHONE_DECLINED, planMode } from '../src/mirror/approvals'
import type { PhoneMay } from '../src/mirror/asks'
import { sessionCommands } from '../src/mirror/commands'
import { phoneControls } from '../src/mirror/controls'
import { registry } from '../src/mirror/registry'
import { createIdentity } from '../src/identity/index'
import { deviceKeyCache } from '../src/bridge/device-keys'
import { createTransport, permissionTransport } from '../src/mirror/transport'
import { createTicket, derivePairing, exportPublicKey, generateKeyPair, open,
  type Envelope, type Message } from '../src/vendor/deps.js'
import { decisionView, type Question } from '../src/views/decision'
import { localStore } from './mirror-store'

test('only the two named plan approvals map to a session mode', () => {
  expect([planMode('accept-edits'), planMode('once')]).toEqual(['acceptEdits', 'default'])
  const others = ['deny', 'unknown', ...Object.getOwnPropertyNames(Object.prototype)]
  expect(others.every(choice => planMode(choice) === undefined)).toBe(true)
})

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(r => { resolve = r })
  return { promise, resolve }
}

/** `present`: paths that are there but cannot be read; `suggestions`: the request's `permission_suggestions`. */
type Call = { tool: string; input: unknown; files?: Record<string, string>; agentId?: string; present?: string[]
  suggestions?: unknown[] }
const BASH: Call = { tool: 'Bash', input: { command: 'echo one\necho two' } }

type Dialog = ReturnType<typeof permissionDialog>

/** One of the mod's own questions, Claude Code's dialog for it on the computer, and what a phone may do with it (`answer` unless told). */
type Asked = { question: Question; onComputer: Promise<unknown>; phone?: PhoneMay; mayDecline?: boolean }

/** `missedBy`: the phones whose relay failed each message sent to all (bridge/outbox.ts). */
async function setup(native = true, paired = true, call: Call = BASH, overrides: Partial<Dialog> = {}, asked?: Asked,
  missedBy: (m: Message) => string[] = () => []) {
  const store = localStore()
  const base = 'https://decisions.example'
  const room = { room: '0123456789abcdef0123456789abcdef', token: 'test' }
  await store.set('relay.room.' + base, room)
  const poll = deferred<void>(), began = deferred<void>(), local = deferred<string>()
  const sent: Message[] = [], calls: string[] = [], questions: unknown[] = [], notes: string[] = []
  const bands: { text: string; isClosed: boolean }[] = [], submitted: string[] = []
  let failing = 0
  let reply: object = { messages: [], notices: [] }
  // Polls wait at `gate`, the first one at `poll` (a held long poll) until the test lets it go.
  let gate = poll.promise
  let onFetch = () => began.resolve()
  /** Holds every later poll until `release`; `began` says the next one is out. */
  function hold() {
    const next = deferred<void>(), started = deferred<void>()
    gate = next.promise
    onFetch = () => started.resolve()
    return { began: started.promise, release: () => next.resolve() }
  }
  const host = {
    store,
    session: {
      info: async () => ({ state: { waitingFor: native ? 'permission prompt' : undefined } }),
      append: async (args: { message: { content: { text: string }[] } }) => { notes.push(args.message.content[0]!.text); return {} },
    },
    fs: { read: async (path: string) => {
      const text = call.files?.[path]
      if (text === undefined) throw Error('no such file')
      return text
    }, exists: async (path: string) => call.files?.[path] !== undefined || (call.present ?? []).includes(path) },
    ui: { ask: (question: string, choices: string[]) => { questions.push([question, choices]); return local.promise } },
    // A phone prompt goes in as the engine takes it; the band never holds it back.
    prompt: { submit: async (args: { text: string }) => { submitted.push(args.text); return { text: args.text } } },
    http: { fetch: async (url: string) => {
      calls.push(url)
      onFetch()
      await gate
      if (failing > 0) { failing--; throw Error('offline') }
      return { ok: true, status: 200, text: JSON.stringify(reply) }
    } },
    // No clock API here. Any attempt to sleep or schedule a hook timer fails.
  } as unknown as EngineInterface
  const sessionId = 'terminal', owner = 'instance', deviceId = 'phone', pairing = 'pair'
  const summary = { sessionId, title: '', status: 'waiting' }
  const identity = { devices: async () => paired ? [{ deviceId, ticketId: pairing, label: 'iPhone · Safari' }] : [] } as unknown as Identity
  const commands = sessionCommands(host, identity, owner, { summary: () => summary, turn: () => undefined,
    ended: () => false, active() {}, ping() {}, answer: (m, device) => decisions.answer(m, device), send() {},
    controls: phoneControls(host), mode: () => undefined, setMode() {}, expireIfIdle: async () => false,
    offerDecisions: (id, once) => decisions.offerOpen(id, once) })
  await registry(host).write(owner, summary, Date.now(), true)
  const decisions = approvals(sessionId, {
    changed() {},
    readAnswers: reader => commands.readMail(true, reader),
  })
  const controller = new AbortController()
  const event: ClassicHookInputs['PermissionRequest'] = { hook_event_name: 'PermissionRequest', session_id: sessionId,
    transcript_path: '', cwd: '/project', tool_name: call.tool, tool_input: call.input, ...(call.agentId && { agent_id: call.agentId }),
    ...(call.suggestions && { permission_suggestions: call.suggestions }) } as ClassicHookInputs['PermissionRequest']
  const dialog = permissionDialog(host, base, deviceKeyCache(), identity)
  // The band above the prompt (ui/band.tsx): what it shows, and whether the race took it down.
  const band = (text: string) => {
    questions.push(text)
    const shown = { text, isClosed: false }
    bands.push(shown)
    return { answer: local.promise.then(label => (shown.isClosed ? undefined : label as 'Yes' | 'No')),
      close() { shown.isClosed = true } }
  }
  const watched = { ...dialog, band, send: async (m: Message) => { sent.push(m); return missedBy(m) }, ...overrides }
  const result = asked ? decisions.question(watched, asked.question, asked.onComputer, controller.signal, asked.phone ?? 'answer', false,
    asked.mayDecline)
    : decisions.request(watched, event, controller.signal)
  if (paired) await began.promise
  const req = sent.find(m => m.type === 'decision.request')
  async function enqueue(choiceIds: string[], text?: string, decisionId = req!.decisionId,
    answers?: Extract<Message, { type: 'decision.answer' }>['answers']) {
    await commands.receive(deviceId, { v: 1, type: 'decision.answer', sessionId, decisionId, choiceIds, text,
      ...(answers && { answers }) }, pairing)
  }
  return { req, sent, result, calls, questions, bands, submitted, notes, poll, local, controller, enqueue, hold, decisions, commands,
    offline: () => { failing = Infinity }, fail: (count: number) => { failing = count },
    reply: (page: object) => { reply = page }, pending: () => decisions.pending(), reoffer: (id: string) => decisions.reoffer(id),
    retry: (now?: number) => decisions.retry(now),
    drain: () => commands.readMail(), close: () => decisions.close() }
}

test('an exact single phone choice resolves once after a read-only relay wake', async () => {
  for (const choice of ['once', 'deny']) {
    const f = await setup()
    expect(f.req?.choices).toEqual([{ choiceId: 'once', label: 'Yes' },
      { choiceId: 'deny', label: 'No', asksForText: true }])
    expect([f.req?.kind, f.req?.text, f.req?.detail]).toEqual(['command', 'echo one\necho two', '/project'])
    expect(Math.abs((f.req?.type === 'decision.request' ? f.req.askedAt ?? 0 : 0) - Date.now()) < 5_000).toBe(true)
    expect(f.questions.length).toBe(0)
    await f.enqueue(['always'])
    await f.enqueue(['once', 'deny'])
    await f.enqueue(['once'], undefined, 'another-call')
    await f.enqueue([choice], 'use the other folder')
    f.poll.resolve()
    expect(await f.result).toEqual(choice === 'once' ? { behavior: 'allow' }
      : { behavior: 'deny', message: 'use the other folder' })
    expect(f.calls.length).toBe(1)
    expect(f.calls[0]!.endsWith('/poll?after=0&wait=25')).toBe(true)
    expect(f.sent.slice(1)).toEqual([{ v: 1, type: 'decision.resolved', sessionId: 'terminal',
      decisionId: f.req!.decisionId, answeredBy: 'phone' }])
    // The computer's transcript names the phone that answered.
    for (let i = 0; i < 10; i++) await Promise.resolve()
    expect(f.notes).toEqual([choice === 'once' ? 'afar: allowed on iPhone' : 'afar: denied on iPhone'])
    await f.close()
  }
})

test('computer answer or native abort wins while a poll is held and ignores a late phone allow', async () => {
  for (const native of [false, true]) {
    const f = await setup(native)
    if (native) f.controller.abort()
    else {
      expect(f.questions).toEqual(['Bash in /project: echo one echo two. Allow this call?'])
      f.local.resolve('No')
    }
    expect(await f.result).toEqual(native ? undefined : { behavior: 'deny' })
    await f.enqueue(['once'])
    await f.drain()
    f.poll.resolve()
    expect(f.sent.slice(1)).toEqual([{ v: 1, type: 'decision.resolved', sessionId: 'terminal',
      decisionId: f.req!.decisionId, answeredBy: 'computer' }])
    await f.close()
  }
})

test('no paired device, and a relay error the hook cannot afford to wait out, leave the decision to the host', async () => {
  const empty = await setup(true, false)
  expect(await empty.result).toBe(undefined)
  expect([empty.sent, empty.calls, empty.questions]).toEqual([[], [], []])
  await empty.close()
  const f = await setup()
  f.offline()
  f.poll.resolve()
  expect(await f.result).toBe(undefined)
  expect(f.sent.at(-1)?.type).toBe('decision.resolved')
  await f.close()
})

test('a busy relay keeps the decision open and its next read is again a held poll, with no pause', async () => {
  const pauses: number[] = []
  const f = await setup(true, true, BASH, { pause: async (ms: number) => { pauses.push(ms); return true } })
  const next = f.hold()
  f.reply({ messages: [], notices: [], retryAfter: 60 })
  f.poll.resolve()
  await next.began
  expect([f.pending(), pauses, f.sent.length]).toEqual([true, [], 1])
  expect(f.calls.map(url => url.slice(url.indexOf('/poll')))).toEqual(['/poll?after=0&wait=25', '/poll?after=0&wait=25'])
  await f.enqueue(['once'])
  next.release()
  expect(await f.result).toEqual({ behavior: 'allow' })
  expect(f.sent.at(-1)).toEqual({ v: 1, type: 'decision.resolved', sessionId: 'terminal',
    decisionId: f.req!.decisionId, answeredBy: 'phone' })
  await f.close()
})

test('a quick relay failure pauses longer each time, tries again and keeps the decision open for the phone', async () => {
  const pauses: number[] = []
  let recover = () => {}
  const f = await setup(true, true, BASH, { pause: async (ms: number) => {
    pauses.push(ms)
    if (pauses.length === 2) recover()
    return true
  } })
  // The relay answers again from the third read on, which it holds.
  let next!: ReturnType<typeof f.hold>
  const recovered = deferred<void>()
  recover = () => { next = f.hold(); recovered.resolve() }
  f.fail(2)
  f.poll.resolve()
  await recovered.promise
  await next.began
  // Two failed reads, then a held poll: nothing told the phone the computer answered.
  expect([pauses, f.calls.length, f.pending(), f.sent.map(m => m.type)]).toEqual([[500, 1000], 3, true, ['decision.request']])
  await f.enqueue(['deny'], 'not that one')
  next.release()
  expect(await f.result).toEqual({ behavior: 'deny', message: 'not that one' })
  expect(f.sent.at(-1)).toMatchObject({ type: 'decision.resolved', answeredBy: 'phone' })
  await f.close()
})

test('a failure that took its time is tried again at once, without a pause', async () => {
  const pauses: number[] = []
  let skew = 0
  const f = await setup(true, true, BASH, { pause: async (ms: number) => { pauses.push(ms); return true },
    now: () => Date.now() + skew })
  const next = f.hold()
  // The held poll timed out half a minute after it went out.
  skew = 30_000
  f.fail(1)
  f.poll.resolve()
  await next.began
  expect([pauses, f.calls.length, f.pending()]).toEqual([[], 2, true])
  await f.enqueue(['once'])
  next.release()
  expect(await f.result).toEqual({ behavior: 'allow' })
  await f.close()
})

test('the computer\'s answer or the mirror closing ends a decision while it waits out a failure', async () => {
  for (const end of ['abort', 'close'] as const) {
    const waiting = deferred<void>()
    const f = await setup(true, true, BASH, { pause: (_ms: number, signal: AbortSignal) => new Promise<boolean>(resolve => {
      waiting.resolve()
      signal.addEventListener('abort', () => resolve(true), { once: true })
    }) })
    f.offline()
    f.poll.resolve()
    await waiting.promise
    if (end === 'abort') f.controller.abort()
    else await f.close()
    expect(await f.result).toBe(undefined)
    expect(f.calls.length).toBe(1)
    expect(f.sent.at(-1)).toEqual({ v: 1, type: 'decision.resolved', sessionId: 'terminal',
      decisionId: f.req!.decisionId, answeredBy: 'computer' })
    await f.close()
  }
})

test('a pause spends only the hook budget it can spare and ends when the decision does', async () => {
  const slept: number[] = []
  let broken = false
  const host = { clock: { sleep: async (ms: number, options?: { signal?: AbortSignal }) => {
    slept.push(ms)
    if (options?.signal?.aborted) throw Error('aborted')
    if (broken) throw Error('no clock')
  } } } as unknown as EngineInterface
  const identity = { devices: async () => [] } as unknown as Identity
  const pause = (remainingMs?: number) => permissionDialog(host, 'https://relay.example', deviceKeyCache(), identity,
    remainingMs === undefined ? undefined : { remainingMs }).pause
  const live = new AbortController().signal
  expect(await pause(5_000)(8_000, live)).toBe(true)
  expect(await pause(Infinity)(500, live)).toBe(true)
  // Two seconds stay for the hook's own code; an unknown budget is not spent at all.
  expect(await pause(2_000)(500, live)).toBe(false)
  expect(await pause()(500, live)).toBe(false)
  expect(slept).toEqual([3_000, 500])
  const settled = new AbortController()
  settled.abort()
  expect(await pause(Infinity)(500, settled.signal)).toBe(true)
  broken = true
  await expect(pause(Infinity)(500, live)).rejects.toThrow('no clock')
})

test('decision subjects use command text, edit paths and summaries', async () => {
  const none = async () => undefined
  expect(await decisionView('NotebookEdit', { notebook_path: 'example.ipynb', new_source: 'x = 1' }, none)).toEqual({
    kind: 'edit', text: 'example.ipynb', diff: { file: 'example.ipynb', added: 1, removed: 0, truncated: false,
      lines: [{ kind: 'add', text: 'x = 1' }] } })
  expect(await decisionView('PowerShell', { command: 'Get-Date' }, none)).toEqual({ kind: 'command', text: 'Get-Date' })
  expect(await decisionView('Read', { file_path: 'notes' }, none)).toEqual({ kind: 'tool', text: 'Read notes' })
  expect(await decisionView('AskUserQuestion', { questions: 'nope' }, none)).toEqual({ kind: 'tool', text: 'AskUserQuestion\nquestions: nope' })
  // Any other tool shows its input under its name, as Claude Code's prompt lists it: text as it is, the rest as JSON, cut short.
  expect(await decisionView('mcp__db__query', { sql: 'select 1', limit: 5, note: 'a\nb', long: 'x'.repeat(400) }, none)).toEqual({
    kind: 'tool', text: `db · Query\nsql: select 1\nlimit: 5\nnote: "a\\nb"\nlong: ${'x'.repeat(299)}…` })
  expect(await decisionView('ExitPlanMode', {}, none)).toEqual({ kind: 'plan', text: '' })
  // A file past 2 MB is not read whole: the two strings are compared without line numbers.
  const limits: number[] = []
  const big = async (_path: string, limit: number) => { limits.push(limit); return 'é'.repeat(1_000_001) }
  const edit = await decisionView('Edit', { file_path: '/f', old_string: 'é', new_string: 'e' }, big)
  expect([limits, edit.diff?.lines]).toEqual([[2_000_001], [{ kind: 'del', text: 'é' }, { kind: 'add', text: 'e' }]])
})

const QUESTIONS = { questions: [
  { question: 'Which database?', header: 'Database', multiSelect: false,
    options: [{ label: 'Postgres', description: 'Relational', preview: 'host: db' },
      { label: 'SQLite', description: 'One file', preview: 'file:\n  app.db' }] },
  { question: 'Which checks?', header: 'Checks', multiSelect: true,
    options: [{ label: 'Lint', description: '' }, { label: 'Tests', description: 'Unit only' }] },
] }

test('a question offers its options and takes only answers drawn from them', async () => {
  const f = await setup(false, true, { tool: 'AskUserQuestion', input: QUESTIONS })
  expect([f.req?.kind, f.req?.text]).toEqual(['question', 'Which database?'])
  expect(f.req?.questions).toEqual([
    { header: 'Database', question: 'Which database?', multiSelect: false, acceptsNotes: true,
      options: QUESTIONS.questions[0]!.options },
    { header: 'Checks', question: 'Which checks?', multiSelect: true, acceptsNotes: true,
      options: [{ label: 'Lint' }, { label: 'Tests', description: 'Unit only' }] },
  ])
  expect(f.req?.choices.map(c => c.choiceId)).toEqual(['answer', 'deny'])
  // Claude Code's own dialog answers a question; the computer never offers Yes or No for it.
  expect(f.questions).toEqual([])
  for (const answers of [
    [{ labels: ['Postgres'] }],
    [{ labels: ['MySQL'] }, { labels: ['Lint'] }],
    [{ labels: ['Postgres', 'SQLite'] }, { labels: ['Lint'] }],
    [{ labels: ['Postgres'], text: 'or both' }, { labels: ['Lint'] }],
    [{ labels: [] }, { labels: ['Lint'] }],
  ]) await f.enqueue(['answer'], undefined, f.req!.decisionId, answers)
  await f.enqueue(['once'], undefined, f.req!.decisionId, [{ labels: ['Postgres'] }, { labels: ['Lint'] }])
  await f.enqueue(['answer'], undefined, f.req!.decisionId,
    [{ labels: ['SQLite'], notes: ' Keep it local ' }, { labels: ['Tests', 'Lint', 'Tests'], text: ' and a smoke run ', notes: 'Before release' }])
  f.poll.resolve()
  expect(await f.result).toEqual({ behavior: 'allow', updatedInput: { ...QUESTIONS,
    answers: { 'Which database?': 'SQLite', 'Which checks?': 'Tests, Lint, and a smoke run' },
    annotations: { 'Which database?': { preview: 'file:\n  app.db', notes: 'Keep it local' }, 'Which checks?': { notes: 'Before release' } } } })
  await f.close()
})

test('a plan can be approved manually or returned with feedback when the request supplies no mode choices', async () => {
  for (const choice of ['once', 'deny']) {
    const input = { plan: '# Fix rounding\n\n1. Keep cents', planFilePath: '/home/user/.claude/plans/fix-rounding.md' }
    const f = await setup(false, true, { tool: 'ExitPlanMode', input })
    expect([f.req?.kind, f.req?.text]).toEqual(['plan', '# Fix rounding\n\n1. Keep cents'])
    expect(f.req?.choices).toEqual([{ choiceId: 'once', label: 'Yes, manually approve edits' },
      { choiceId: 'deny', label: 'Tell Claude what to change', asksForText: true }])
    expect(f.questions).toEqual([])
    // A stale client can still send an earlier version's mode choice.
    await f.enqueue(['accept-edits'])
    await f.enqueue(['auto'])
    await f.enqueue([choice], choice === 'deny' ? ' split step 2 ' : undefined)
    f.poll.resolve()
    // The plan goes back as asked: Claude Code ignores a hook's allow for ExitPlanMode
    // without `updatedInput`, and its "Ready to code?" dialog stays open.
    expect(await f.result).toEqual(choice === 'deny' ? { behavior: 'deny', message: 'split step 2' }
      : { behavior: 'allow', updatedInput: input, updatedPermissions: [{ type: 'setMode', mode: 'default', destination: 'session' }] })
    await f.close()
  }
})

test('an edit carries its diff, numbered from the file on disk', async () => {
  const file = '/project/src/cart.ts'
  const text = ['import { round } from "./money"', '', 'export function total(items) {', '  let sum = 0',
    '  for (const item of items) sum += round(item.price)', '  return sum', '}', ''].join('\n')
  const f = await setup(true, true, { tool: 'Edit', files: { [file]: text },
    input: { file_path: file, old_string: 'sum += round(item.price)', new_string: 'sum += item.price' } })
  expect([f.req?.kind, f.req?.text]).toEqual(['edit', file])
  expect(f.req?.diff).toEqual({ file, added: 1, removed: 1, truncated: false, lines: [
    { kind: 'ctx', text: '', line: 2 },
    { kind: 'ctx', text: 'export function total(items) {', line: 3 },
    { kind: 'ctx', text: '  let sum = 0', line: 4 },
    { kind: 'del', text: '  for (const item of items) sum += round(item.price)', line: 5 },
    { kind: 'add', text: '  for (const item of items) sum += item.price', line: 5 },
    { kind: 'ctx', text: '  return sum', line: 6 },
    { kind: 'ctx', text: '}', line: 7 },
  ] })
  f.controller.abort()
  expect(await f.result).toBe(undefined)
  await f.close()
})

test('a stalled stream does not delay a marked decision, and missing recipients leave approval native', async () => {
  const room = { room: '0123456789abcdef0123456789abcdef', token: 'test' }
  const base = 'https://decisions.example', deviceId = 'phone'
  const store = localStore(), frames: (Envelope & { k?: string })[] = []
  const blocked = deferred<void>(), release = deferred<void>()
  let missing = false
  const host = { store, http: { fetch: async (_url: string, init: { body: string }) => {
    if (missing) return { status: 404, ok: false, text: JSON.stringify({ error: 'unknown-recipient' }) }
    const batch = JSON.parse(init.body) as (Envelope & { k?: string })[]
    frames.push(...batch)
    if (!batch[0]?.k) { blocked.resolve(); await release.promise }
    return { ok: true, text: JSON.stringify(batch.map((e, i) => ({ t: 'stored', rseq: i + 1, from: e.from, seq: e.seq }))) }
  } } } as unknown as EngineInterface
  await store.set('relay.room.' + base, room)
  const identity = createIdentity(host)
  const machine = await identity.machineKeys()
  const keys = await generateKeyPair(), publicKey = await exportPublicKey(keys.publicKey)
  const ticket = await createTicket({ relay: base, room: room.room, machinePublicKey: machine.publicKey })
  await identity.addDevice({ deviceId, publicKey, addedAt: Date.now(), label: 'Phone',
    ticketId: ticket.ticketId, ticketSecret: ticket.secret })
  const { key } = await derivePairing({ role: 'device', ownPrivateKey: keys.privateKey, ownPublicKey: publicKey,
    peerPublicKey: machine.publicKey, ticketId: ticket.ticketId, ticketSecret: ticket.secret })
  const stream = createTransport(host, identity, base)
  const pending = stream.send([{ message: { v: 1, type: 'ping' } }])
  await blocked.promise
  const transport = permissionTransport(host, base, identity, stream.keys)
  const message: Message = { v: 1, type: 'decision.request', sessionId: 's', decisionId: 'd',
    kind: 'command', tool: 'Bash', text: 'pwd', detail: '/project', choices: [{ choiceId: 'once', label: 'Yes' }] }
  await transport.send(message)
  expect(frames.map(f => f.k)).toEqual([undefined, 'd'])
  expect(Math.floor(frames[0]!.seq / 2 ** 20) === Math.floor(frames[1]!.seq / 2 ** 20)).toBe(false)
  expect(await open({ key, envelope: frames[1]!, expectedFrom: 'computer', self: deviceId })).toEqual(message)
  release.resolve()
  await pending
  await stream.close()
  missing = true
  await expect(transport.send(message)).rejects.toThrow('decision did not reach a recipient')
})

test('a session info without state (2.1.328 to 2.1.334) counts as Claude Code\'s own prompt being up', async () => {
  const host = { session: { info: async () => ({ transcriptPath: '', isHosted: false }) } } as unknown as EngineInterface
  const identity = { devices: async () => [] } as unknown as Identity
  expect(await permissionDialog(host, 'https://relay.example', deviceKeyCache(), identity).native()).toBe(true)
  // A state that says no prompt is up still has Afar ask on the computer.
  const said = { session: { info: async () => ({ state: { status: 'busy' } }) } } as unknown as EngineInterface
  expect(await permissionDialog(said, 'https://relay.example', deviceKeyCache(), identity).native()).toBe(false)
})

const SITE: Question = { header: 'Site', question: 'Claude wants to open example.com in Work. Allow example.com for this session?',
  multiSelect: false, options: [{ label: 'Allow example.com' }, { label: 'Not now' }] }

test("the mod's own question goes to the phone with its options alone, and a phone's answer is the dialog's answer", async () => {
  const cases: [{ labels: string[]; text?: string }[], string][] = [
    [[{ labels: ['Allow example.com'] }], 'Allow example.com'],
    [[{ labels: [], text: ' only the docs ' }], 'only the docs'],
  ]
  for (const [answers, expected] of cases) {
    const dialog = deferred<unknown>()
    const f = await setup(false, true, BASH, {}, { question: SITE, onComputer: dialog.promise })
    expect([f.req?.kind, f.req?.text, f.req?.type === 'decision.request' && f.req.tool]).toEqual(['question', SITE.question, 'AskUserQuestion'])
    expect(f.req?.questions).toEqual([SITE])
    // The dialog's own way to answer and nothing more: no deny with a message, nothing kept as a rule.
    expect(f.req?.choices).toEqual([{ choiceId: 'answer', label: 'Submit answers' }])
    expect(f.req && 'detail' in f.req).toBe(false)
    // Claude Code's dialog is already up on the computer: the mod asks no Yes or No of its own.
    expect(f.questions).toEqual([])
    await f.enqueue(['deny'], 'never')
    await f.enqueue(['answer'], undefined, f.req!.decisionId, [{ labels: ['Allow everything'] }])
    await f.enqueue(['answer'], undefined, f.req!.decisionId, [{ labels: ['Not now'], text: 'and more' }])
    await f.enqueue(['answer'], undefined, f.req!.decisionId, answers)
    f.poll.resolve()
    expect(await f.result).toEqual({ [SITE.question]: expected })
    expect(f.sent.at(-1)).toEqual({ v: 1, type: 'decision.resolved', sessionId: 'terminal', decisionId: f.req!.decisionId, answeredBy: 'phone' })
    for (let i = 0; i < 10; i++) await Promise.resolve()
    expect(f.notes).toEqual(['afar: answered on iPhone'])
    await f.close()
  }
})

test("a mod question answered or dismissed in Claude Code's dialog closes the phone's card and takes no late answer", async () => {
  for (const end of ['answered', 'dismissed'] as const) {
    let settle!: () => void
    const dialog = new Promise<unknown>((resolve, reject) => {
      settle = () => (end === 'answered' ? resolve({ result: { answers: {} } }) : reject(new Error('dismissed')))
    })
    dialog.catch(() => {})
    const f = await setup(false, true, BASH, {}, { question: SITE, onComputer: dialog })
    settle()
    expect(await f.result).toBe(undefined)
    await f.enqueue(['answer'], undefined, f.req!.decisionId, [{ labels: ['Allow example.com'] }])
    await f.drain()
    f.poll.resolve()
    expect(f.sent.slice(1)).toEqual([{ v: 1, type: 'decision.resolved', sessionId: 'terminal',
      decisionId: f.req!.decisionId, answeredBy: 'computer' }])
    expect(f.notes).toEqual([])
    await f.close()
  }
  // With no phone paired the question is not offered at all.
  const alone = await setup(false, false, BASH, {}, { question: SITE, onComputer: new Promise(() => {}) })
  expect(await alone.result).toBe(undefined)
  expect([alone.sent, alone.calls]).toEqual([[], []])
})

const RELAY: Question = { header: 'Relay', question: 'AFAR_RELAY_URL names the relay at https://own.example. Move this computer and your paired phones there?',
  multiSelect: false, options: [{ label: 'No' }, { label: 'Yes, move' }] }

test("a question the computer alone answers shows on the phone with no choice, and no phone's answer settles it", async () => {
  let settle!: () => void
  const dialog = new Promise<unknown>(resolve => { settle = () => resolve({ result: { answers: { [RELAY.question]: 'No' } } }) })
  const f = await setup(false, true, BASH, {}, { question: RELAY, onComputer: dialog, phone: 'show' })
  expect(f.req).toEqual({ v: 1, type: 'decision.request', sessionId: 'terminal', decisionId: f.req!.decisionId, kind: 'question',
    text: RELAY.question, questions: [RELAY], tool: 'AskUserQuestion', choices: [], askedAt: expect.any(Number), isComputerOnly: true })
  expect(f.questions).toEqual([])
  // An older app, which does not know the mark, shows the options with Send and sends what any answer sends;
  // a modified one may send anything at all.
  await f.enqueue(['answer'], undefined, f.req!.decisionId, [{ labels: ['Yes, move'] }])
  await f.enqueue(['answer'], undefined, f.req!.decisionId, [{ labels: [], text: 'Yes, move' }])
  await f.enqueue(['once'])
  await f.enqueue(['deny'], 'move anyway')
  const next = f.hold()
  f.poll.resolve()
  await next.began
  // All of them read, and none taken: the card stays open on every phone.
  expect(f.pending()).toBe(true)
  expect(f.sent.map(m => m.type)).toEqual(['decision.request'])
  settle()
  expect(await f.result).toBe(undefined)
  next.release()
  expect(f.sent.at(-1)).toEqual({ v: 1, type: 'decision.resolved', sessionId: 'terminal', decisionId: f.req!.decisionId, answeredBy: 'computer' })
  for (let i = 0; i < 10; i++) await Promise.resolve()
  expect(f.notes).toEqual([])
  await f.close()
})

test('a question the computer alone answers may offer the phones Cancel, the one choice a phone can take there', async () => {
  const f = await setup(false, true, BASH, {}, { question: RELAY, onComputer: new Promise(() => {}), phone: 'show', mayDecline: true })
  expect(f.req).toMatchObject({ kind: 'question', isComputerOnly: true, choices: [{ choiceId: 'decline', label: 'Cancel' }] })
  // An answer is still refused; Cancel is taken.
  await f.enqueue(['answer'], undefined, f.req!.decisionId, [{ labels: ['Yes, move'] }])
  await f.enqueue(['decline'])
  f.poll.resolve()
  expect(await f.result).toBe(PHONE_DECLINED)
  await f.close()
})

const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve() }

test('a phone heard on another relay gets each waiting decision again, on the same outbox, then its resolution once settled', async () => {
  const resent: [Message, string][] = []
  const f = await setup(true, true, BASH, { sendTo: async (m: Message, id: string) => { resent.push([m, id]); return [] } })
  f.reoffer('phone')
  expect(resent).toEqual([[f.req!, 'phone']])
  await f.enqueue(['once'])
  f.poll.resolve()
  expect(await f.result).toEqual({ behavior: 'allow' })
  await flush()
  // Its card may still show where the resolution went: the resolution follows it, the request does not.
  f.reoffer('phone')
  expect(resent.slice(1)).toEqual([[{ v: 1, type: 'decision.resolved', sessionId: 'terminal', decisionId: f.req!.decisionId,
    answeredBy: 'phone' }, 'phone']])
  await f.close()
})

test('a phone its relay failed gets the decision again at a tick and when it moves, then its resolution; nobody is told', async () => {
  const resent: string[] = []
  let isDown = true
  let shift = 0
  const f = await setup(true, true, BASH, { sendTo: async (m: Message, id: string) => {
    resent.push(m.type + ' ' + id)
    if (isDown) throw Error('relay-unreachable')
    return []
  } }, undefined, () => ['far'])
  try {
    f.retry(Date.now() + shift)
    await flush()
    // Tried again only after a pause; at once when its route changes.
    f.retry(Date.now() + shift)
    await flush()
    f.reoffer('far')
    await flush()
    expect(resent).toEqual(['decision.request far', 'decision.request far'])
    isDown = false
    shift += 10_000
    f.retry(Date.now() + shift)
    await flush()
    shift += 10_000
    f.retry(Date.now() + shift)
    await flush()
    expect(resent).toEqual(['decision.request far', 'decision.request far', 'decision.request far'])
    // Still the phones' to answer: the computer was not handed it, nor told anything.
    expect([f.pending(), f.questions, f.notes]).toEqual([true, [], []])
    await f.enqueue(['once'])
    f.poll.resolve()
    expect(await f.result).toEqual({ behavior: 'allow' })
    await flush()
    // Its relay failed the resolution too: it follows at the next tick.
    shift += 10_000
    f.retry(Date.now() + shift)
    await flush()
    expect(resent.at(-1)).toBe('decision.resolved far')
  } finally { await f.close() }
})

test('no prompt of its own on the computer: the band above the prompt, which a phone answer takes down', async () => {
  const f = await setup(false)
  try {
    expect(f.questions).toEqual(['Bash in /project: echo one echo two. Allow this call?'])
    await f.enqueue(['once'])
    f.poll.resolve()
    expect(await f.result).toEqual({ behavior: 'allow' })
    // The race is one: the computer's Yes and No leave with the phone's answer.
    expect(f.bands.map(b => b.isClosed)).toEqual([true])
    expect(f.sent.at(-1)).toEqual({ v: 1, type: 'decision.resolved', sessionId: 'terminal', decisionId: f.req!.decisionId,
      answeredBy: 'phone' })
  } finally { await f.close() }
})

test("Yes in the band answers for the computer and closes the phones' card", async () => {
  const f = await setup(false)
  try {
    f.local.resolve('Yes')
    expect(await f.result).toEqual({ behavior: 'allow' })
    f.poll.resolve()
    await flush()
    expect(f.sent.at(-1)).toEqual({ v: 1, type: 'decision.resolved', sessionId: 'terminal', decisionId: f.req!.decisionId,
      answeredBy: 'computer' })
  } finally { await f.close() }
})

test("a background agent's request gets the band even while Claude Code reports a prompt of its own up", async () => {
  agentSpawned('terminal', { agentId: 'agent-1', stepId: 'tool-1', rowId: 'tool-1', description: 'Audit', prompt: 'look',
    isBackground: true, startedAt: Date.now() })
  const f = await setup(true, true, { ...BASH, agentId: 'agent-1', suggestions: [NPM_TEST] })
  try {
    expect(f.req?.type).toBe('decision.request')
    expect(f.questions).toEqual(['Bash in /project, for a background agent: echo one echo two. Allow this call?'])
    // The band offers Yes and No alone, and so does the phone: no "don't ask again" the computer does not show.
    expect(f.req?.choices?.map(c => c.choiceId)).toEqual(['once', 'deny'])
    // A foreground agent's call is in Claude Code's own prompt, as the main loop's is.
    agentSpawned('terminal', { agentId: 'agent-2', stepId: 'tool-2', rowId: 'tool-2', description: 'Fix', prompt: 'fix',
      isBackground: false, startedAt: Date.now() })
    const g = await setup(true, true, { ...BASH, agentId: 'agent-2' })
    expect(g.questions).toEqual([])
    await g.close()
  } finally {
    await f.close()
    forgetAgents('terminal')
  }
})

test("a phone's prompt goes in while a background agent's request waits on the band, and the request is answered after", async () => {
  agentSpawned('terminal', { agentId: 'agent-1', stepId: 'tool-1', rowId: 'tool-1', description: 'Audit', prompt: 'look',
    isBackground: true, startedAt: Date.now() })
  for (const by of ['phone', 'computer'] as const) {
    const f = await setup(false, true, { ...BASH, agentId: 'agent-1' })
    try {
      await f.commands.receive('phone', { v: 1, type: 'prompt.send', sessionId: 'terminal', promptId: 'p1', text: 'also fix the docs' },
        'pair')
      await flush()
      expect(f.submitted).toEqual(['also fix the docs'])
      // No dialog took the prompt box: only the band shows the request.
      expect(f.questions).toEqual(['Bash in /project, for a background agent: echo one echo two. Allow this call?'])
      expect(f.pending()).toBe(true)
      if (by === 'phone') await f.enqueue(['once'])
      else f.local.resolve('No')
      f.poll.resolve()
      expect(await f.result).toEqual(by === 'phone' ? { behavior: 'allow' } : { behavior: 'deny' })
      await flush()
      expect(f.sent.at(-1)).toMatchObject({ type: 'decision.resolved', answeredBy: by })
    } finally { await f.close() }
  }
  forgetAgents('terminal')
})

test('a phone opening a thread gets each waiting decision again; a ping offers it once', async () => {
  const offered: string[] = []
  const f = await setup(true, true, BASH, { sendTo: async (m: Message, id: string) => { offered.push(m.type + ' ' + id); return [] } })
  try {
    await f.commands.receive('phone', { v: 1, type: 'history.get', sessionId: 'terminal' }, 'pair').catch(() => {})
    await flush()
    expect(offered).toEqual(['decision.request phone'])
    f.decisions.offerOpen('late', true)
    f.decisions.offerOpen('late', true)
    await flush()
    expect(offered).toEqual(['decision.request phone', 'decision.request late'])
    await f.enqueue(['deny'])
    f.poll.resolve()
    await f.result
    // Nothing waits any more: a later phone is offered nothing.
    f.decisions.offerOpen('later')
    await flush()
    expect(offered.length).toBe(2)
  } finally { await f.close() }
})

const NPM_TEST = { type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'npm test:*' }], behavior: 'allow',
  destination: 'localSettings' }

test('the phone offers only one-call decisions when the computer shows the Yes or No band', async () => {
  const f = await setup(false, true, { ...BASH, suggestions: [NPM_TEST] })
  try {
    expect(f.bands.length).toBe(1)
    expect(f.req?.choices.map(c => c.choiceId)).toEqual(['once', 'deny'])
  } finally {
    f.controller.abort()
    f.poll.resolve()
    await f.result
    await f.close()
  }
})

test('a request\'s suggestion is the computer\'s "don\'t ask again" row, applied as suggested and nothing more', async () => {
  const f = await setup(true, true, { ...BASH, suggestions: [NPM_TEST] })
  expect(f.req?.choices).toEqual([{ choiceId: 'once', label: 'Yes' },
    { choiceId: 'always', label: "Yes, and don't ask again for npm test commands in /project", isLasting: true },
    { choiceId: 'deny', label: 'No', asksForText: true }])
  // The answer names the row; a rule riding with it is never read.
  await f.commands.receive('phone', { v: 1, type: 'decision.answer', sessionId: 'terminal', decisionId: f.req!.decisionId,
    choiceIds: ['always'], text: 'Bash(rm:*)', updatedPermissions: [{ type: 'setMode', mode: 'bypassPermissions' }] } as Message, 'pair')
  f.poll.resolve()
  expect(await f.result).toEqual({ behavior: 'allow', updatedPermissions: [NPM_TEST] })
  for (let i = 0; i < 10; i++) await Promise.resolve()
  expect(f.notes).toEqual(["afar: allowed, and don't ask again, on iPhone"])
  await f.close()
})

test('Bash labels access to its working directory as from this project and applies the suggested session scope', async () => {
  const access = { type: 'addDirectories', directories: ['/project'], destination: 'session' }
  const f = await setup(true, true, { ...BASH, suggestions: [access] })
  expect(f.req?.choices).toEqual([{ choiceId: 'once', label: 'Yes' },
    { choiceId: 'always', label: 'Yes, and always allow access to /project from this project' },
    { choiceId: 'deny', label: 'No', asksForText: true }])
  await f.enqueue(['always'])
  f.poll.resolve()
  expect(await f.result).toEqual({ behavior: 'allow', updatedPermissions: [access] })
  await f.close()
})

test('an edit\'s row switches to accepting edits for the session only, as the computer\'s file dialog does', async () => {
  const f = await setup(true, true, { tool: 'Write', input: { file_path: '/project/a.txt', content: 'a' }, suggestions: [
    { type: 'setMode', mode: 'acceptEdits', destination: 'localSettings' },
    { type: 'addDirectories', directories: ['/elsewhere'], destination: 'localSettings' }] })
  expect(f.req?.choices?.[1]).toEqual({ choiceId: 'always', label: 'Yes, and switch to accept edits (auto-approve file edits ' +
    'and common file commands) for this session; Yes, and always allow access to /elsewhere for this session' })
  await f.enqueue(['always'])
  f.poll.resolve()
  expect(await f.result).toEqual({ behavior: 'allow', updatedPermissions: [
    { type: 'setMode', mode: 'acceptEdits', destination: 'session' },
    { type: 'addDirectories', directories: ['/elsewhere'], destination: 'session' }] })
  await f.close()
})

test('suggestions the computer\'s prompt does not draw add no row, and a phone cannot answer one that was not offered', async () => {
  const hidden = [
    { type: 'setMode', mode: 'bypassPermissions', destination: 'session' },
    { type: 'removeRules', rules: [{ toolName: 'Bash' }], behavior: 'deny', destination: 'localSettings' },
    { type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'rm:*' }], behavior: 'deny', destination: 'localSettings' },
    { type: 'addRules', rules: [{ toolName: 'Edit' }], behavior: 'allow', destination: 'userSettings' },
    { type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'ls:*' }], behavior: 'allow', destination: 'elsewhere' },
    'not an update',
  ]
  for (const suggestions of [hidden, [], undefined]) {
    const f = await setup(true, true, { ...BASH, ...(suggestions && { suggestions }) })
    expect(f.req?.choices?.map(c => c.choiceId)).toEqual(['once', 'deny'])
    await f.enqueue(['always'])
    // A plain No needs no sentence, as on the computer.
    await f.enqueue(['deny'])
    f.poll.resolve()
    expect(await f.result).toEqual({ behavior: 'deny' })
    await f.close()
  }
})

test('a file written over one too large or unreadable says its old contents are unknown, never that it is new', async () => {
  const big = async () => 'x'.repeat(2_000_001)
  const fails = async (): Promise<string> => { throw Error('denied') }
  const there = async () => true, gone = async () => false
  const write = { file_path: '/project/data.json', content: '{}\n[]' }
  const lines = [{ kind: 'add', text: '{}', line: 1 }, { kind: 'add', text: '[]', line: 2 }]
  expect((await decisionView('Write', write, big, gone)).diff).toEqual({ file: '/project/data.json', added: 2, removed: 0,
    truncated: false, lines, unknownBefore: 'too-large' })
  expect((await decisionView('Write', write, fails, there)).diff?.unknownBefore).toBe('unreadable')
  expect((await decisionView('Write', write, fails, gone)).diff?.isNew).toBe(true)
  // An engine without `exists` reads a failed read as a new file, as before.
  expect((await decisionView('Write', write, fails)).diff?.isNew).toBe(true)
  // Through the hook: the file is there, its read fails.
  const f = await setup(true, true, { tool: 'Write', input: write, present: ['/project/data.json'] })
  expect(f.req?.diff).toEqual({ file: '/project/data.json', added: 2, removed: 0, truncated: false, lines, unknownBefore: 'unreadable' })
  f.controller.abort()
  await f.result
  await f.close()
})

test('a decision goes to the phones once the session said it waits, so no older word that it works comes after the card', async () => {
  const asking = deferred<void>()
  const sent: Message[] = []
  const decisions = approvals('s', { changed() {}, readAnswers: async () => {}, asking: () => asking.promise })
  const dialog = {
    paired: async () => true, phones: async () => ['phone'], send: async (m: Message) => { sent.push(m); return [] },
    sendTo: async (m: Message) => { sent.push(m) }, wake: () => new Promise<number>(() => {}), now: Date.now, pause: async () => false,
    native: async () => true, band: () => ({ answer: new Promise(() => {}), close() {} }),
    read: async () => { throw Error('none') }, exists: async () => false, note: async () => {},
  } as unknown as Dialog
  const event = { hook_event_name: 'PermissionRequest', session_id: 's', transcript_path: '', cwd: '/project',
    tool_name: 'Bash', tool_input: { command: 'ls' } } as ClassicHookInputs['PermissionRequest']
  const result = decisions.request(dialog, event, new AbortController().signal)
  for (let i = 0; i < 20; i++) await Promise.resolve()
  expect(decisions.pending()).toBe(true)
  decisions.offerOpen('phone', true)
  decisions.reoffer('phone')
  await Promise.resolve()
  expect(sent).toEqual([])
  asking.resolve()
  for (let i = 0; i < 20; i++) await Promise.resolve()
  expect(sent.map(m => m.type)).toEqual(['decision.request'])
  decisions.close()
  expect(await result).toBeUndefined()
})

test('closing a native prompt retires the decision even while its request is being sent', async () => {
  const sending = deferred<void>(), release = deferred<void>()
  const decisions = approvals('s', { changed() {}, readAnswers: async () => {} })
  const dialog = {
    paired: async () => true, native: async () => true,
    send: async (m: Message) => {
      if (m.type === 'decision.request') { sending.resolve(); await release.promise }
      return []
    },
    wake: () => new Promise<number>(() => {}), now: Date.now,
  } as unknown as Dialog
  const event = { hook_event_name: 'PermissionRequest', session_id: 's', transcript_path: '', cwd: '/project',
    tool_name: 'Bash', tool_input: { command: 'ls' } } as ClassicHookInputs['PermissionRequest']
  const result = decisions.request(dialog, event, new AbortController().signal)
  try {
    await sending.promise
    decisions.promptClosed()
    expect(decisions.pending()).toBe(false)
  } finally {
    decisions.close()
    release.resolve()
    expect(await result).toBeUndefined()
  }
})
