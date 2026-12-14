import type { EngineInterface, On } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { openSession, resumeSession } from '../src/launch'
import { DESKTOP_BACKGROUND, desktopIdIn, desktopTakes, desktopTitle, linkDesktopStart, openInDesktop, startArguments,
  textOf } from '../src/launch/desktop'
import { lastStart, LAST_START_KEY } from '../src/launch/last-start'
import { startCheck } from '../src/setup/doctor'
import { openHeadless, POSIX_HEADLESS_RUNNER, startProblem, WINDOWS_HEADLESS_RUNNER } from '../src/launch/headless'
import { hostKind } from '../src/launch/route'
import { unframed } from '../src/views/prompt'
import { launchEngine } from '../src/launch/terminal'
import { installMirror } from '../src/mirror/index'
import { fakeComputer, HOME, PROFILES } from './accounts-fakes'
import { receiveFilePart } from '../src/files/uploads'
import { b64urlEncode } from '../src/vendor/deps.js'

// Where a new session from a device starts is decided by the host kind
// (launch/route.ts): in Claude Desktop through its session tools when Desktop
// runs this process, never the CLI on PATH there; and a CLI start with no
// window tells the device why it could not go on.

const SHOP = HOME + '/code/shop'
const DESKTOP_ID = 'local_22222222-2222-4222-8222-222222222222'
const HUB_ID = 'local_33333333-3333-4333-8333-333333333333'
const NEW_SESSION = '44444444-4444-4444-8444-444444444444'
const S = '11111111-1111-4111-8111-111111111111'

type Call = { server: string; tool: string; args?: Record<string, unknown> }

/**
 * A computer whose session Claude Desktop runs: Desktop's tools answer as
 * `answer` says, and a started session's own Afar links itself unless `isLinked` is false.
 */
function desktop(answer: (call: Call) => { text: string; isError?: boolean } | 'throw' = () => ({ text: JSON.stringify({ sessionId: DESKTOP_ID }) }),
  isLinked = true, startedTools: 'on' | 'off' = 'on') {
  const pc = fakeComputer({ version: '2.1.335', env: { CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' }, files: { [HOME + '/.claude.json']: '{}' } })
  const calls: Call[] = []
  // The new session: another process on the same store, standing in the folder Desktop opened. Claude started it,
  // so with its tools off its question to Desktop goes unanswered.
  const started = { ...pc.$, session: { ...pc.$.session, cwd: async () => SHOP, id: async () => NEW_SESSION },
    mcp: { call: async () => {
      if (startedTools === 'off') throw Error('tools are off until the person answers')
      return { content: [{ type: 'text', text: JSON.stringify({ sessionId: DESKTOP_ID, parentSessionId: HUB_ID }) }] }
    } },
  } as unknown as EngineInterface
  Object.assign(pc.$, {
    mcp: {
      call: async (server: string, tool: string, args?: Record<string, unknown>) => {
        calls.push({ server, tool, ...(args && { args }) })
        const said = answer({ server, tool, ...(args && { args }) })
        if (said === 'throw') throw Error('no such server')
        if (tool === 'start_session' && !said.isError && isLinked) await linkDesktopStart(started)
        return { content: [{ type: 'text', text: said.text }], ...(said.isError && { isError: true }) }
      },
    },
    config: { list: async () => [{ key: 'model', label: 'Model', kind: 'choice', value: 'opus', options: ['opus', 'sonnet'] }] },
    command: { list: async () => [] },
    settings: { read: async () => ({}) },
  })
  // Short waits (the link's polls) pass at once; a call's time limit never runs out.
  Object.assign(pc.$.clock, { sleep: (ms: number) => (ms >= 5000 ? new Promise<void>(() => {}) : Promise.resolve()) })
  return { ...pc, calls }
}

const ask = (requestId: string, fields: { prompt?: string; model?: string; account?: string } = {}) =>
  ({ v: 1 as const, type: 'session.new' as const, requestId, path: SHOP, trust: true, ...fields })

/** A command that would start Claude Code itself: none may run where Desktop hosts the session. */
const startedClaude = (runs: string[][]) => runs.some(argv => /claude(\.exe)?$/.test(argv[0] ?? '') ||
  argv.some(a => a.includes('--session-id') || a.includes('exec tmux')))

// First: `claude --version` is kept per path for the rest of this file.
test('claude on PATH older than Afar runs on is refused, with no session started', async () => {
  const old = fakeComputer({ version: '2.1.335' })
  const run = old.$.process.run.bind(old.$.process)
  Object.assign(old.$.process, { run: async (argv: string[], init?: object) =>
    (argv[1] === '--version' ? { exitCode: 0, stdout: '2.1.200 (Claude Code)\n', stderr: '' } : run(argv, init)) })
  expect(await launchEngine(old.$)).toBe('claude-old')
  expect(await openHeadless(old.$, HOME, S)).toBe('claude-old')
  expect(old.runs.some(argv => argv.includes('-p'))).toBe(false)
})

test('the host kind is Desktop only where Claude Desktop runs this Claude Code', async () => {
  expect(await hostKind(desktop().$)).toBe('desktop')
  expect(await hostKind(fakeComputer({ version: '2.1.335' }).$)).toBe('cli')
  expect(await hostKind(fakeComputer({ version: '2.1.335', env: { CLAUDE_CODE_ENTRYPOINT: 'cli' } }).$)).toBe('cli')
})

test('on Desktop a first message with a file starts the session, the file saved in its folder and named in that message', async () => {
  const pc = desktop()
  const csv = new TextEncoder().encode('name,qty\npen,2\n')
  const fileId = 'AAAAAAAAAAAAAAAAAAAAAA'
  // Sent as parts before the ask, naming no session yet: the process that reads the mail keeps them.
  await receiveFilePart(pc.$, { v: 1, type: 'file.chunk', sessionId: 'none-yet', fileId, index: 0, total: 1, data: b64urlEncode(csv) })
  const opened = await openSession(pc.$, { ...ask('f', { prompt: 'sum this up' }), files: [{ fileId, name: 'stock.csv', size: csv.length }] })
  expect(opened).toEqual({ sessionId: NEW_SESSION, hasPrompt: true })
  const prompt = String(pc.calls.find(c => c.tool === 'start_session')?.args?.prompt)
  const saved = /\[Attached file: (.+)\]/.exec(prompt)?.[1]
  expect(prompt.startsWith('sum this up\n\n[Attached file: ')).toBe(true)
  expect(saved?.startsWith(SHOP)).toBe(true)
  expect(saved?.endsWith('stock.csv')).toBe(true)
  // One whose file never arrived starts nothing: the device hears it failed and can send again.
  const missing = desktop()
  expect(await openSession(missing.$, { ...ask('g', { prompt: 'and this' }), files: [{ fileId: 'BBBBBBBBBBBBBBBBBBBBBB', name: 'x.csv', size: 4 }] }))
    .toEqual({ reason: 'failed' })
  expect(missing.calls.some(c => c.tool === 'start_session')).toBe(false)
})

test('on Desktop the session opens in Desktop with the prompt and settings, is detached, and answers Claude Code\'s id', async () => {
  const pc = desktop()
  const opened = await openSession(pc.$, ask('a', { prompt: 'hi\nsecond line', model: 'sonnet' }))
  expect(opened).toEqual({ sessionId: NEW_SESSION, hasPrompt: true })
  const [start, detach] = pc.calls
  expect([start?.server, start?.tool]).toEqual(['ccd_session', 'start_session'])
  expect(start?.args).toEqual({
    initiation: 'user_asked', context: 'fresh', title: 'hi', prompt: 'hi\nsecond line', background: DESKTOP_BACKGROUND,
    cwd: SHOP, use_worktree: false, model: 'sonnet',
  })
  expect(DESKTOP_BACKGROUND.length >= 80).toBe(true)
  // Never linked to the hub's own session, which Desktop would wake at each turn end.
  expect(detach).toEqual({ server: 'ccd_session_mgmt', tool: 'detach_session', args: { session_id: DESKTOP_ID } })
  expect(startedClaude(pc.runs)).toBe(false)
  // Nothing left behind in the store for the next start.
  expect([...pc.store.keys()].filter(k => k.startsWith('launch.desktop.'))).toEqual([])
})

test('a session Claude started, its tools off until the person answers, still links: it claims the one start waiting on its folder', async () => {
  const pc = desktop(undefined, true, 'off')
  expect(await openSession(pc.$, ask('g', { prompt: 'make a test file' }))).toEqual({ sessionId: NEW_SESSION, hasPrompt: true })
  expect([...pc.store.keys()].filter(k => k.startsWith('launch.desktop.'))).toEqual([])
})

test('a session Desktop runs links at its start even when the start names no surface yet, as on 2.1.341; a -p run there does not', async () => {
  type Hook = (h: EngineInterface, e: object, next: (e: object) => Promise<object>) => Promise<object>
  const hooks = new Map<string, Hook>()
  const on = ((name: string, ...rest: unknown[]) => { hooks.set(name, rest.at(-1) as Hook) }) as unknown as On
  installMirror(on, { identity: { devices: async () => [] } as never, relayUrl: 'https://relay.example' })
  const start = hooks.get('session.start')!
  /** The new session's process: an engine too old for the mirror's own start, so only the link runs. */
  const session = (pc: ReturnType<typeof desktop>) => ({ ...pc.$, session: { ...pc.$.session, cwd: async () => SHOP,
    id: async () => NEW_SESSION, info: async () => ({ transcriptPath: '' }), version: async () => ({ version: '2.1.100' }) },
    mcp: { call: async () => { throw Error('tools are off') } } }) as unknown as EngineInterface
  const settle = async (pc: ReturnType<typeof desktop>, key: string) => {
    for (let i = 0; i < 2000 && (await pc.$.store.get(key)) === undefined; i++) await Promise.resolve()
    return pc.$.store.get(key)
  }
  const pc = desktop()
  await pc.$.store.set('launch.desktop.pending.n1', { cwd: SHOP, at: Date.now() - 500, until: Date.now() + 30_000 })
  await start(session(pc), { cwd: SHOP, surface: null, isInteractive: false }, async e => e)
  expect(await settle(pc, 'launch.desktop.claim.n1')).toBe(NEW_SESSION)
  // A `-p` run (no Desktop entrypoint) starting in that folder claims nothing.
  const other = desktop()
  delete (other.env as Record<string, string | undefined>).CLAUDE_CODE_ENTRYPOINT
  await other.$.store.set('launch.desktop.pending.n2', { cwd: SHOP, at: Date.now() - 500, until: Date.now() + 30_000 })
  await start(session(other), { cwd: SHOP, surface: null, isInteractive: false }, async e => e)
  expect(await settle(other, 'launch.desktop.claim.n2')).toBe(undefined)
})

test('a hidden session cannot claim a phone launch while its startup marker is pending or on resume', async () => {
  const pc = desktop()
  const helper = { ...pc.$, session: { ...pc.$.session, cwd: async () => SHOP, id: async () => NEW_SESSION } }
  await pc.$.store.set('launch.desktop.pending.n', { cwd: SHOP, at: Date.now() - 500, until: Date.now() + 30_000 })
  pc.env.AFAR_HIDDEN_SESSION_ID = NEW_SESSION
  await linkDesktopStart(helper)
  expect(await pc.$.store.get('launch.desktop.claim.n')).toBe(undefined)
  delete pc.env.AFAR_HIDDEN_SESSION_ID
  await pc.$.store.set('mirror.hidden.' + NEW_SESSION, true)
  await linkDesktopStart(helper)
  expect(await pc.$.store.get('launch.desktop.claim.n')).toBe(undefined)
  expect(pc.calls).toEqual([])
})

test('a session reopened in the folder, busy before the start was asked, claims nothing; two starts there wait on Desktop\'s id', async () => {
  const pc = desktop()
  // Reopened: its transcript had a row before the start was asked.
  const transcript = HOME + '/.claude/projects/-home-me-code-shop/' + NEW_SESSION + '.jsonl'
  pc.put(transcript,
    JSON.stringify({ type: 'user', timestamp: new Date(Date.now() - 60_000).toISOString(), message: { role: 'user', content: 'old' } }) + '\n')
  const reopened = { ...pc.$, session: { ...pc.$.session, cwd: async () => SHOP, id: async () => NEW_SESSION,
    info: async () => ({ transcriptPath: transcript }) },
    mcp: { call: async () => { throw Error('tools are off') } } } as unknown as EngineInterface
  await pc.$.store.set('launch.desktop.pending.r1', { cwd: SHOP, at: Date.now() - 1000, until: Date.now() + 30_000 })
  await linkDesktopStart(reopened)
  expect(await pc.$.store.get('launch.desktop.claim.r1')).toBe(undefined)
  // Two starts on one folder: which one is this session's, only Desktop's own id says.
  const fresh = { ...reopened, session: { ...pc.$.session, cwd: async () => SHOP, id: async () => S,
    info: async () => ({ transcriptPath: '' }) } } as unknown as EngineInterface
  await pc.$.store.set('launch.desktop.pending.r2', { cwd: SHOP, at: Date.now() - 500, until: Date.now() + 30_000 })
  await linkDesktopStart(fresh)
  expect([...pc.store.keys()].filter(k => k.startsWith('launch.desktop.claim.'))).toEqual([])
})

test('on Desktop a start Desktop cannot make fails with its reason, and the CLI on PATH never stands in', async () => {
  const gone = desktop(() => 'throw')
  expect(await openSession(gone.$, ask('b', { prompt: 'hi' }))).toEqual({ reason: 'desktop-unavailable' })
  expect(startedClaude(gone.runs)).toBe(false)
  const refused = desktop(call => (call.tool === 'start_session' ? { text: 'permission_mode acceptEdits is above this session', isError: true } : { text: '' }))
  expect(await openSession(refused.$, ask('c', { prompt: 'hi' }))).toEqual({ reason: 'bad-setting' })
  const unlinked = desktop(undefined, false)
  expect(await openSession(unlinked.$, ask('d', { prompt: 'hi' }))).toEqual({ reason: 'desktop-unlinked' })
  // Desktop starts a session with a first message only.
  expect(await openSession(desktop().$, ask('e'))).toEqual({ reason: 'needs-prompt' })
  // Another profile would need the CLI: Desktop runs under its own sign-in.
  const other = desktop()
  other.put(PROFILES + '/personal/.claude.json', '{}')
  await other.$.store.set('accounts.profiles', [{ id: 'personal', label: 'Personal', folder: PROFILES + '/personal', addedAt: 1 }])
  expect(await openSession(other.$, ask('f', { prompt: 'hi', account: 'personal' }))).toEqual({ reason: 'desktop-account' })
  for (const pc of [gone, refused, unlinked, other]) expect(startedClaude(pc.runs)).toBe(false)
})

test('on Desktop a past conversation is not resumed through the CLI on PATH: with no terminal session live, it says so', async () => {
  const pc = desktop()
  pc.put(HOME + '/.claude/projects/-home-me-code-shop/' + S + '.jsonl',
    JSON.stringify({ type: 'user', cwd: SHOP, sessionId: S, message: { role: 'user', content: 'Fix the cart' } }) + '\n')
  const resumed = await resumeSession(pc.$, { v: 1, type: 'session.resume', requestId: 'r', sessionId: S, trust: true })
  expect(resumed).toEqual({ reason: 'no-cli' })
  expect(startedClaude(pc.runs)).toBe(false)
})

test('Desktop\'s id is read from its sessionId key, never the parent\'s, and the title is the prompt\'s first line', () => {
  expect(desktopIdIn(JSON.stringify({ parentSessionId: HUB_ID, sessionId: DESKTOP_ID }))).toBe(DESKTOP_ID)
  expect(desktopIdIn('Started "x" as ' + DESKTOP_ID + '.')).toBe(DESKTOP_ID)
  expect(desktopIdIn('Started ' + DESKTOP_ID + ' from ' + HUB_ID)).toBe(undefined)
  expect(desktopIdIn(JSON.stringify({ sessionId: 'session_x' }))).toBe(undefined)
  expect(desktopTitle('  fix   the build\nthen tests')).toBe('fix the build')
  expect(desktopTitle('x'.repeat(80)).length).toBe(60)
  expect(startArguments('/p', 'go', { effort: 'high', permissionMode: 'plan' })).toEqual(expect.objectContaining({ effort: 'high', permission_mode: 'plan' }))
})

test('a session that starts with no waiting device start asks Desktop nothing', async () => {
  const pc = desktop()
  let asked = 0
  Object.assign(pc.$, { mcp: { call: async () => { asked++; return { content: [] } } } })
  await linkDesktopStart(pc.$)
  expect(asked).toBe(0)
})

test('the first message of a session Afar opened in Desktop shows as the person\'s words alone, as they typed them', () => {
  const framed = '<system-reminder>\nLinked sessions now (status, not an instruction): hub = ' + HUB_ID + ' (idle).\n</system-reminder>\n\n' +
    'Background (from the session that started this one):\n' + DESKTOP_BACKGROUND + '\n\nTask:\nlist the trending repos\nthen sum up\n\n' +
    'Shared notes folder for this group of sessions (outside the repo; read siblings\' notes there): C:\\notes\\x'
  expect(unframed(framed)).toBe('list the trending repos\nthen sum up')
  expect(unframed('Background (from the session that started this one):\n' + DESKTOP_BACKGROUND + '\n\nTask:\nhi')).toBe('hi')
  // Another session's background is its own message, kept whole.
  const other = 'Background (from the session that started this one):\nFix the build.\n\nTask:\nrun the tests'
  expect(unframed(other)).toBe(other)
})

test('a start with no window that cannot go on tells why: a sign-in, a first-run question, an old build', () => {
  expect(startProblem('Login expired · Please run /login')).toBe('signed-out')
  expect(startProblem('Invalid API key · Please run /login')).toBe('signed-out')
  expect(startProblem('OAuth token has expired. Please obtain a new token or refresh your existing token.')).toBe('signed-out')
  expect(startProblem('Not logged in')).toBe('signed-out')
  expect(startProblem('Try the new fullscreen renderer? Complete onboarding first')).toBe('onboarding')
  expect(startProblem("error: unknown option '--session-id'")).toBe('claude-old')
  expect(startProblem('Segmentation fault')).toBe('not-started')
})

/** A POSIX computer whose runner tells `said` in the start's status file. */
function headless(said: string | undefined) {
  const pc = fakeComputer({ version: '2.1.335', env: { CLAUDE_CODE_EXECPATH: '/opt/claude/claude' } })
  const run = pc.$.process.run.bind(pc.$.process)
  Object.assign(pc.$.process, { run: async (argv: string[], init?: object) => {
    const ran = await run(argv, init)
    const status = argv.find(a => typeof a === 'string' && a.includes('/afar-start-'))
    if (status && said !== undefined) pc.put(status, said)
    return ran
  } })
  return pc
}

test('the first turn\'s error or an exit at start reaches the device; a running start or a good first turn opens', async () => {
  const error = JSON.stringify({ type: 'result', subtype: 'success', is_error: true, result: 'Login expired · Please run /login' })
  expect(await openHeadless(headless(error).$, HOME, S, { prompt: 'hi' })).toBe('signed-out')
  expect(await openHeadless(headless('exit error: unknown option --input-format').$, HOME, S)).toBe('claude-old')
  expect(await openHeadless(headless('exit ').$, HOME, S)).toBe('not-started')
  expect(await openHeadless(headless('up').$, HOME, S, { prompt: 'hi' })).toBe('prompted')
  const quiet = headless(undefined)
  expect(await openHeadless(quiet.$, HOME, S)).toBe('opened')
  // A start that failed is never marked as a session started for a person.
  const failed = headless(error)
  await openHeadless(failed.$, HOME, S)
  expect([...failed.store.keys()].some(k => k.startsWith('launch.headless.'))).toBe(false)
})

test('a CLI start runs the Claude Code running this session; else claude on PATH, refused when older than Afar runs on', async () => {
  const running = fakeComputer({ version: '2.1.335', env: { CLAUDE_CODE_EXECPATH: '/opt/claude/versions/2.1.335' } })
  expect(await launchEngine(running.$)).toBe('/opt/claude/versions/2.1.335')
  // A runtime names no Claude Code: PATH's answers.
  const node = fakeComputer({ version: '2.1.335', env: { CLAUDE_CODE_EXECPATH: '/usr/bin/node' } })
  expect(['/usr/local/bin/claude', 'claude-old']).toContain(await launchEngine(node.$))
})

test('each runner tells the start outcome once: up or the first turn\'s error line, else exit and what it wrote', () => {
  expect(WINDOWS_HEADLESS_RUNNER).toContain('$status = $env:AFAR_LAUNCH_STATUS')
  expect(WINDOWS_HEADLESS_RUNNER).toContain("if (-not $told) { $told = $true;")
  expect(WINDOWS_HEADLESS_RUNNER).toContain("WriteAllText($status, 'exit ' + $err.Result)")
  // Read to its end as it comes, so a Claude Code writing much there never blocks.
  expect(WINDOWS_HEADLESS_RUNNER).toContain('$err = $process.StandardError.ReadToEndAsync()')
  expect(POSIX_HEADLESS_RUNNER).toContain('st=$4; cd "$3" || exit 1; shift 4')
  expect(POSIX_HEADLESS_RUNNER).toContain('tell "exit $(head -c 2000 "$d/e")"')
  expect(POSIX_HEADLESS_RUNNER).toContain('set -C; printf "%s\\n" "$1" > "$st"')
})

test('the answer of Desktop is read from its text or its structured result, and a server not connected yet is connected and called again', async () => {
  expect(textOf({ content: [], structuredContent: { sessionId: DESKTOP_ID } })).toContain(DESKTOP_ID)
  expect(textOf(undefined)).toBe('')
  expect(textOf({ content: [{ type: 'image' }, null as never, { type: 'text', text: 'ok' }] })).toBe('ok')
  const pc = desktop()
  let starts = 0
  const connected: string[] = []
  Object.assign(pc.$, { mcp: {
    call: async (server: string, tool: string) => {
      if (tool !== 'start_session') return { content: [] }
      if (++starts === 1) throw Error('server not connected')
      // The new session's own Afar links itself as Desktop opens it.
      await pc.$.store.set('launch.desktop.link.' + DESKTOP_ID, NEW_SESSION)
      expect(server).toBe('ccd_session')
      return { content: [], structuredContent: { sessionId: DESKTOP_ID, parentSessionId: HUB_ID } }
    },
    connect: async (server: string) => { connected.push(server); return { isConnected: true, server } },
  } })
  expect(await openSession(pc.$, ask('g', { prompt: 'hi' }))).toEqual({ sessionId: NEW_SESSION, hasPrompt: true })
  expect([starts, ...connected]).toEqual([2, 'ccd_session'])
  expect(await lastStart(pc.$)).toEqual({ at: expect.any(Number), route: 'desktop', step: 'opened' })
  expect(startedClaude(pc.runs)).toBe(false)
})

test('a Desktop start that never answers is given up within its wait, with the step and error kept for /afar doctor', async () => {
  const pc = desktop()
  Object.assign(pc.$, { mcp: { call: () => new Promise(() => {}), connect: () => new Promise(() => {}) } })
  // This clock's waits end at once: the start call's time limit runs out.
  Object.assign(pc.$.clock, { sleep: async () => {} })
  expect(await openSession(pc.$, ask('h', { prompt: 'hi' }))).toEqual({ reason: 'desktop-unavailable' })
  const kept = await lastStart(pc.$)
  expect(kept).toEqual({ at: expect.any(Number), route: 'desktop', step: 'start', reason: 'desktop-unavailable', detail: 'timed-out' })
  expect(startCheck(kept!, kept!.at + 60_000)).toEqual({ name: 'New session', level: 'note',
    text: 'the last one a device asked for, just now, stopped at starting it in Claude Desktop: desktop-unavailable (timed-out).',
    fix: 'The device was told why; send it again once that is fixed.' })
  expect(startedClaude(pc.runs)).toBe(false)
  // Nothing waits for a link any more.
  expect([...pc.store.keys()].filter(k => k.startsWith('launch.desktop.'))).toEqual([])
})

test('Desktop refusing or answering no id says why on the device and in /afar doctor; a setting it does not take is refused before asking', async () => {
  const refused = desktop(call => (call.tool === 'start_session' ? { text: 'cwd is not a folder this app can open', isError: true } : { text: '' }))
  expect(await openSession(refused.$, ask('i', { prompt: 'hi' }))).toEqual({ reason: 'desktop-unavailable' })
  expect(await lastStart(refused.$)).toEqual(expect.objectContaining({ step: 'start', detail: 'cwd is not a folder this app can open' }))
  const blank = desktop(() => ({ text: 'Started.' }))
  expect(await openSession(blank.$, ask('j', { prompt: 'hi' }))).toEqual({ reason: 'desktop-unavailable' })
  expect(await lastStart(blank.$)).toEqual(expect.objectContaining({ step: 'start', detail: 'no session id in: Started.' }))
  const unlinked = desktop(undefined, false)
  expect(await openSession(unlinked.$, ask('k', { prompt: 'hi' }))).toEqual({ reason: 'desktop-unlinked' })
  expect(await lastStart(unlinked.$)).toEqual(expect.objectContaining({ step: 'link', reason: 'desktop-unlinked' }))
  // Its schema's effort and modes only; `default` for the model is no choice.
  expect([desktopTakes({ effort: 'max', permissionMode: 'auto' }), desktopTakes({ effort: 'auto' }), desktopTakes({ permissionMode: 'dontAsk' })])
    .toEqual([true, false, false])
  const pc = desktop()
  expect(await openInDesktop(pc.$, SHOP, 'hi', { permissionMode: 'dontAsk' }, 'l', false)).toEqual({ reason: 'bad-setting' })
  expect(pc.calls).toEqual([])
  expect('model' in startArguments('/p', 'go', { model: 'default' })).toBe(false)
  // A refusal before any start keeps the way and the first step.
  const other = desktop()
  expect(await openSession(other.$, ask('m', { prompt: 'hi', model: 'haiku' }))).toEqual({ reason: 'bad-setting' })
  expect(await lastStart(other.$)).toEqual({ at: expect.any(Number), route: 'desktop', step: 'checks', reason: 'bad-setting' })
  await other.$.store.set(LAST_START_KEY, { route: 'cli' })
  expect(await lastStart(other.$)).toBe(undefined)
})

test('on Desktop a folder Afar would be off in starts nothing: Desktop takes no flag to turn it on, and the phone could never reach it', async () => {
  const pc = desktop()
  Object.assign(pc.$, { plugin: { root: HOME + '/.claude/plugins/cache/afar/afar/0.9.0' } })
  // Installed for another project only: neither the person's settings nor the folder's turn it on.
  expect(await openSession(pc.$, ask('a', { prompt: 'hi' }))).toEqual({ reason: 'afar-off' })
  expect(pc.calls).toEqual([])
  // On for every folder in the person's own settings: it starts as before.
  pc.put(HOME + '/.claude/settings.json', JSON.stringify({ enabledPlugins: { 'afar@afar': true } }))
  expect(await openSession(pc.$, ask('b', { prompt: 'hi' }))).toEqual({ sessionId: NEW_SESSION, hasPrompt: true })
})
