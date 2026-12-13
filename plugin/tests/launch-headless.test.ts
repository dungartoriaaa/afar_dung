import { expect, test } from 'claude-code/testing'

import { headlessArguments, headlessIds, openHeadless, openTerminalOrWindowless, POSIX_HEADLESS_RUNNER, POSIX_HEADLESS_START,
  WINDOWS_HEADLESS_RUNNER, WINDOWS_HEADLESS_START, windowsLine } from '../src/launch/headless'
import { POSIX_PROMPT_FILE, SESSION_VARIABLES } from '../src/launch/terminal'
import { surfaceOf, turnBegins } from '../src/mirror/index'
import { fakeComputer, HOME } from './accounts-fakes'

// A session with no window, for the home folder (launch/headless.ts), on the
// in-memory POSIX computer of accounts-fakes.

const S = '11111111-1111-4111-8111-111111111111'
const isStart = (argv: readonly string[]) => argv.includes(POSIX_HEADLESS_START)

/** A computer with no `claude` on PATH, whose running Claude Code names its executable as `running`. */
function withoutCommand(running?: string) {
  const pc = fakeComputer({ version: '2.1.335', env: running ? { CLAUDE_CODE_EXECPATH: running } : {} })
  const run = pc.$.process.run.bind(pc.$.process)
  Object.assign(pc.$.process, { run: async (argv: string[], init?: object) =>
    (argv[2] === 'command -v claude' ? { exitCode: 1, stdout: '', stderr: '' } : run(argv, init)) })
  return pc
}

// First: the `claude` command, once found, is kept for the rest of this file.
test('with no claude command, the running Claude Code executable starts it, named by its full path only', async () => {
  const desktop = withoutCommand('/opt/Claude/claude')
  expect(await openHeadless(desktop.$, HOME, S)).toBe('opened')
  expect(desktop.runs.find(isStart)?.slice(14, 16)).toEqual(['/opt/Claude/claude', '-p'])
  for (const running of [undefined, 'claude', 'bin/claude']) {
    const pc = withoutCommand(running)
    expect(await openHeadless(pc.$, HOME, S)).toBe('no-claude')
    expect([pc.runs.some(isStart), (await headlessIds(pc.$)).size]).toEqual([false, 0])
  }
})

test('Claude Code starts in print mode reading stream-json, a new session or a resumed one under its own id', () => {
  const tail = ['--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose']
  expect(headlessArguments(S)).toEqual(['-p', '--session-id', S, ...tail])
  expect(headlessArguments(S, S)).toEqual(['-p', '--resume', S, ...tail])
})

test('a .mcp.json server nobody approved keeps every project server out; approved or refused ones change nothing', async () => {
  const started = async (files: Record<string, string>) => {
    const pc = fakeComputer({ version: '2.1.335', files })
    expect(await openHeadless(pc.$, HOME, S)).toBe('opened')
    const argv = pc.runs.find(isStart) ?? []
    return argv.includes('--setting-sources') ? argv.slice(argv.indexOf('--setting-sources'), argv.indexOf('--setting-sources') + 2) : []
  }
  const servers = JSON.stringify({ mcpServers: { db: { command: 'db-server' }, notes: { command: 'notes-server' } } })
  const kept = ['--setting-sources', 'user,local']
  expect(await started({})).toEqual([])
  expect(await started({ [HOME + '/.mcp.json']: servers })).toEqual(kept)
  // One folder up counts too, as Claude Code reads every .mcp.json above the folder.
  expect(await started({ '/home/.mcp.json': servers })).toEqual(kept)
  expect(await started({ [HOME + '/.mcp.json']: '{ not json' })).toEqual(kept)
  // Claude Code's own dialog records a yes or a no in the folder's local settings; the user settings count too.
  expect(await started({ [HOME + '/.mcp.json']: servers,
    [HOME + '/.claude/settings.local.json']: JSON.stringify({ enabledMcpjsonServers: ['db'] }) })).toEqual(kept)
  expect(await started({ [HOME + '/.mcp.json']: servers,
    [HOME + '/.claude/settings.local.json']: JSON.stringify({ enabledMcpjsonServers: ['db'], disabledMcpjsonServers: ['notes'] }) })).toEqual([])
  expect(await started({ [HOME + '/.mcp.json']: servers,
    [HOME + '/.claude/settings.json']: JSON.stringify({ enableAllProjectMcpServers: true }) })).toEqual([])
  expect(headlessArguments(S, undefined, true).slice(-2)).toEqual(kept)
})

test('only a session id reaches a command line, and a start that failed is not marked', async () => {
  const pc = fakeComputer({ version: '2.1.335' })
  expect(await openHeadless(pc.$, HOME, "x'; rm -rf ~")).toBe('failed')
  expect(await openHeadless(pc.$, HOME, S, { resume: '../' + S })).toBe('failed')
  expect(pc.runs.some(isStart)).toBe(false)
  const run = pc.$.process.run.bind(pc.$.process)
  Object.assign(pc.$.process, { run: async (argv: string[], init?: object) => ({ ...(await run(argv, init)), exitCode: isStart(argv) ? 1 : 0 }) })
  expect(await openHeadless(pc.$, HOME, S)).toBe('failed')
  expect((await headlessIds(pc.$)).size).toBe(0)
})

test('the runners take every value from their arguments or variables, and end Claude Code by closing its input', () => {
  // The session's own variables go before Claude Code starts, the runner's included, once read.
  expect(new RegExp(SESSION_VARIABLES).test('AFAR_HEADLESS')).toBe(true)
  expect(new RegExp(SESSION_VARIABLES, 'i').test('AFAR_LAUNCH_RUNNER')).toBe(true)
  expect(WINDOWS_HEADLESS_START).toContain('-WindowStyle Hidden')
  expect(WINDOWS_HEADLESS_START).toContain('$env:AFAR_LAUNCH_RUNNER')
  expect(WINDOWS_HEADLESS_RUNNER).toContain('$process.StandardInput.Close()')
  expect(WINDOWS_HEADLESS_RUNNER).toContain("$env:AFAR_HEADLESS = '1'")
  expect(POSIX_HEADLESS_START).toContain('AFAR_HEADLESS=1 nohup')
  expect(POSIX_HEADLESS_RUNNER).toContain('exec 3>&-')
  // Nothing in either runner names a person's folder, program or session.
  for (const runner of [WINDOWS_HEADLESS_RUNNER, POSIX_HEADLESS_RUNNER]) {
    expect(/[A-Za-z]:\\|\/home\/|\/Users\/|\/usr\/|[0-9a-f]{8}-[0-9a-f]{4}/.test(runner)).toBe(false)
  }
})

test("a turn the session's Afar sees start resets the runners' idle time, so a phone's prompt is never cut off", async () => {
  // The runners hand Claude Code the beat file and read it beside the output; nothing else inherits it.
  expect(new RegExp(SESSION_VARIABLES).test('AFAR_HEADLESS_BEAT')).toBe(true)
  expect(WINDOWS_HEADLESS_RUNNER).toContain('$env:AFAR_HEADLESS_BEAT = $beat')
  expect(WINDOWS_HEADLESS_RUNNER).toContain('if ($began -gt $since) { $since = $began }')
  expect(WINDOWS_HEADLESS_RUNNER).toContain('Remove-Item -LiteralPath $beat')
  expect(POSIX_HEADLESS_RUNNER).toContain('AFAR_HEADLESS_BEAT="$d/b" "$@"')
  expect(POSIX_HEADLESS_RUNNER).toContain('[ "$b" -gt "$t" ] && t=$b')
  const pc = fakeComputer({ version: '2.1.335' })
  const before = Math.floor(Date.now() / 1000)
  turnBegins(pc.$, '/tmp/me/afar-run/b')
  turnBegins(pc.$, undefined)
  await Promise.resolve()
  const written = Number(pc.files.get('/tmp/me/afar-run/b')?.text)
  expect(written >= before && written <= Math.floor(Date.now() / 1000)).toBe(true)
  expect([...pc.files.keys()].filter(path => path.startsWith('/tmp/me/afar-run'))).toEqual(['/tmp/me/afar-run/b'])
})

test('a session Afar started with no window tells phones so; any other is a terminal or Claude Desktop', () => {
  expect(surfaceOf(null, '1')).toBe('background')
  expect(surfaceOf('desktop', '1')).toBe('background')
  expect(surfaceOf('desktop', undefined)).toBe('desktop')
  expect(surfaceOf('terminal', '')).toBe('cli')
  expect(surfaceOf(null, undefined)).toBe('cli')
})

/** A server reached over SSH: no desktop, and no tmux unless `hasTmux`. */
function server(hasTmux: boolean) {
  const pc = fakeComputer({ version: '2.1.335' })
  const run = pc.$.process.run.bind(pc.$.process)
  Object.assign(pc.$.process, { run: async (argv: string[], init?: object) =>
    (argv[2] === 'command -v tmux >/dev/null' && !hasTmux ? { exitCode: 1, stdout: '', stderr: '' } : run(argv, init)) })
  return pc
}

test('with no desktop and no tmux a session starts with no window, a resumed one too; with tmux it opens there', async () => {
  const bare = server(false)
  expect(await openTerminalOrWindowless(bare.$, HOME + '/code', S, undefined, { prompt: 'hello', settings: { model: 'opus' } }))
    .toBe('prompted')
  const start = bare.runs.find(isStart)!
  expect(start.slice(start.indexOf('-p'))).toEqual(headlessArguments(S, undefined, false, { model: 'opus' }))
  expect((await headlessIds(bare.$)).has(S)).toBe(true)
  // The prompt file made for a window that never opened is gone; the prompt goes to the runner in a private file of
  // its own, named after the idle time, which writes it as Claude Code's first input line and removes it.
  expect([...bare.files.keys()].some(path => path.includes('afar-prompt-'))).toBe(false)
  const input = '/tmp/me/afar-input-' + S
  expect(start.slice(start.indexOf(POSIX_HEADLESS_RUNNER) + 1, start.indexOf(POSIX_HEADLESS_RUNNER) + 4)).toEqual(['1800', input, HOME + '/code'])
  const written = bare.runs.find(r => r[2] === POSIX_PROMPT_FILE && r.includes(input))!
  expect(JSON.parse(written.at(-1)!)).toEqual({ type: 'user', message: { role: 'user', content: 'hello' } })
  expect(start.some(a => a.includes('hello'))).toBe(false)
  expect(POSIX_HEADLESS_RUNNER).toContain('if [ -n "$first" ]; then cat -- "$first" >&3; echo >&3; rm -f -- "$first"; fi')

  // With no prompt, nothing goes in first.
  const resumed = server(false)
  expect(await openTerminalOrWindowless(resumed.$, HOME + '/code', S, undefined, { resume: S })).toBe('windowless')
  const again = resumed.runs.find(isStart)!
  expect(again.slice(again.indexOf('-p'))).toEqual(headlessArguments(S, S))
  expect(again[again.indexOf(POSIX_HEADLESS_RUNNER) + 2]).toBe('')

  const withTmux = server(true)
  expect(await openTerminalOrWindowless(withTmux.$, HOME + '/code', S, undefined)).toBe('opened')
  expect(withTmux.runs.some(isStart)).toBe(false)
})

test('a session under another profile never starts without a window', async () => {
  const bare = server(false)
  expect(await openTerminalOrWindowless(bare.$, HOME + '/code', S, undefined, { profile: { pluginDir: HOME + '/plugins' } })).toBe('no-terminal')
  expect([bare.runs.some(isStart), (await headlessIds(bare.$)).size]).toEqual([false, 0])
})

test('a session with no window takes the flag that turns Afar on as one argument, quoted for a Windows command line', async () => {
  const flag = ['--settings', '{"enabledPlugins":{"afar@afar":true}}']
  expect(headlessArguments(S, undefined, false, undefined, 'afar@afar').slice(3, 5)).toEqual(flag)
  expect(windowsLine(['-p', ...flag, 'C:\\tmp\\'])).toBe('-p --settings "{\\"enabledPlugins\\":{\\"afar@afar\\":true}}" C:\\tmp\\')
  expect(windowsLine(['a b\\', 'say "hi"'])).toBe('"a b\\\\" "say \\"hi\\""')
  const bare = server(false)
  expect(await openTerminalOrWindowless(bare.$, HOME + '/code', S, undefined, { afar: 'afar@afar' })).toBe('windowless')
  const start = bare.runs.find(isStart)!
  expect(start.slice(start.indexOf('-p'))).toEqual(headlessArguments(S, undefined, false, undefined, 'afar@afar'))
})
