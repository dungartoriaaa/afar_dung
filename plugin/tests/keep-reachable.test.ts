import type { EngineInterface, On } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { isKept, keepOff, keepOn, keepView } from '../src/launch/keep-reachable'
import {
  autostartEntry, desktopQuote, HOST_ARGS, HOST_RELAY, hostPlan, rememberHostRelay, isPlainPlan, launchAgent, LINGER_OFF, LINGER_ON, LINGERED, POSIX_RUN, POSIX_STOP, systemdQuote,
  systemdUnit, TASK_NAME,
  WINDOWS_REGISTER, WINDOWS_RUN, windowsSettings, type HostPlan,
} from '../src/launch/login-item'
import { SESSION_VARIABLES } from '../src/launch/terminal'
import { hostIsRunning, hostLease, HOST_BEAT_MS, HOST_ID, isHost } from '../src/mirror/host'
import { installMirror } from '../src/mirror/index'
import { registry } from '../src/mirror/registry'
import { relayPlan, removeRelayService } from '../src/own-relay/service'
import { localStore } from './mirror-store'

const ODD = '/home/me/odd "dir" $HOME %h `x` \\'

const linux: HostPlan = {
  os: 'linux', folder: ODD + '/afar-host', separator: '/', home: '/home/me', engine: '/opt/claude/bin/claude',
  path: '/home/me/.local/bin:/usr/bin', env: { AFAR_HOST: '1', AFAR_RELAY_URL: 'https://relay.example/?a=1&b=%20' },
}

test('the host runs print mode on a held stdin, with no transcript and none of the person\'s MCP servers', () => {
  expect([...HOST_ARGS]).toEqual(['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
    '--no-session-persistence', '--strict-mcp-config'])
  // The run scripts are the same text for everyone: values come from variables or host.json.
  for (const script of [POSIX_RUN, WINDOWS_RUN]) {
    expect(script).toContain(HOST_ARGS.join(' '))
    expect(script).not.toContain('/home/')
    expect(script).not.toContain('AFAR_HOST')
  }
  expect(POSIX_RUN).toContain('command -v claude')
  expect(POSIX_RUN).toContain('<>stdin >/dev/null')
  expect(WINDOWS_RUN).toContain('Get-Command claude')
  expect(WINDOWS_RUN).toContain('RedirectStandardInput = $true')
})

test('systemd reads every value literally, and restarts the host when it exits', () => {
  expect(systemdQuote('a "b" %h \\ $X')).toBe('"a \\"b\\" %%h \\\\ $X"')
  expect(systemdQuote('$X', true)).toBe('"$$X"')
  const unit = systemdUnit(linux, linux.folder + '/run.sh')
  expect(unit).toContain('Environment="AFAR_HOST=1"\n')
  expect(unit).toContain('Environment="AFAR_RELAY_URL=https://relay.example/?a=1&b=%%20"\n')
  expect(unit).toContain('Environment="AFAR_LAUNCH_DIR=/home/me/odd \\"dir\\" $HOME %%h `x` \\\\/afar-host"\n')
  expect(unit).toContain('Environment="AFAR_LAUNCH_ENGINE=/opt/claude/bin/claude"\n')
  expect(unit).toContain('Environment="AFAR_LAUNCH_PATH=/home/me/.local/bin:/usr/bin"\n')
  expect(unit).toContain('ExecStart=/bin/sh "/home/me/odd \\"dir\\" $$HOME %%h `x` \\\\/afar-host/run.sh"\n')
  expect(unit).toContain('Restart=always\n')
  expect(unit).toContain('WantedBy=default.target\n')
})

test('the autostart entry quotes as desktop entries do, and its run loops in place of a supervisor', () => {
  expect(desktopQuote('a "b" $c `d` \\ 50%')).toBe('"a \\"b\\" \\$c \\`d\\` \\\\ 50%%"')
  const entry = autostartEntry(linux, linux.folder + '/run.sh')
  const exec = entry.split('\n').find(line => line.startsWith('Exec='))!
  expect(exec.startsWith('Exec=env "AFAR_HOST=1" ')).toBe(true)
  expect(exec.endsWith(' /bin/sh "/home/me/odd \\"dir\\" \\$HOME %%h \\`x\\` \\\\/afar-host/run.sh" loop')).toBe(true)
  expect(entry).toContain('NoDisplay=true')
})

test('the macOS LaunchAgent keeps the host alive, with values escaped as XML', () => {
  const plist = launchAgent({ ...linux, os: 'mac', folder: '/Users/me/.claude/afar-host', home: '/Users/me' },
    '/Users/me/.claude/afar-host/run.sh')
  expect(plist).toContain('<key>Label</key><string>dev.afar.host</string>')
  expect(plist).toContain('<array><string>/bin/sh</string><string>/Users/me/.claude/afar-host/run.sh</string></array>')
  expect(plist).toContain('<key>AFAR_RELAY_URL</key><string>https://relay.example/?a=1&amp;b=%20</string>')
  expect(plist).toContain('<key>KeepAlive</key><true/>')
  expect(plist).toContain('<key>StandardOutPath</key><string>/dev/null</string>')
})

test('a logon task runs its script under conhost --headless, so no console window shows at login or setup', () => {
  expect(WINDOWS_REGISTER).toContain(`New-ScheduledTaskAction -Execute $conhost -Argument ('--headless "' + $shell + '" `)
  expect(WINDOWS_REGISTER).toContain(`-File "' + $env:AFAR_LAUNCH_SCRIPT + '"'`)
  expect(WINDOWS_REGISTER).not.toContain('-Execute $shell')
})

test('Windows keeps the settings in host.json and registers the task from variables', async () => {
  const runs: { argv: readonly string[]; env?: Record<string, string> }[] = []
  const writes = new Map<string, string>()
  const values = new Map<string, unknown>()
  const env: Record<string, string> = {
    TEMP: 'C:\\Users\\me\\AppData\\Local\\Temp', USERPROFILE: 'C:\\Users\\me', SystemRoot: 'C:\\Windows',
    CLAUDE_CODE_EXECPATH: 'C:\\Program Files\\Claude\\claude.exe', AFAR_RELAY_URL: 'https://relay.example',
    PATH: 'C:\\x',
  }
  const $ = {
    env: { get: async (name: string) => env[name] },
    store: { get: async (k: string) => values.get(k), set: async (k: string, v: unknown) => { values.set(k, v) }, delete: async (k: string) => { values.delete(k) } },
    fs: { write: async (path: string, text: string) => { writes.set(path, text) } },
    process: { run: async (argv: readonly string[], init?: { env?: Record<string, string> }) => {
      runs.push({ argv, ...(init?.env && { env: init.env }) })
      return { exitCode: 0, stdout: '', stderr: '' }
    } },
  } as unknown as EngineInterface
  const plan = (await hostPlan($))!
  expect(plan).toEqual({ os: 'windows', folder: 'C:\\Users\\me\\.claude\\afar-host', separator: '\\', home: 'C:\\Users\\me',
    engine: 'C:\\Program Files\\Claude\\claude.exe', env: { AFAR_HOST: '1', AFAR_RELAY_URL: 'https://relay.example' } })
  expect(JSON.parse(windowsSettings(plan))).toEqual({ env: plan.env, engine: plan.engine })

  expect((await keepOn($)).isOn).toBe(true)
  // First the folder is made this user's alone, nothing inherited, and checked; never through a link.
  const made = runs[0]!
  expect(made.env).toEqual({ AFAR_LAUNCH_DIR: plan.folder })
  for (const step of ['SetAccessRuleProtection($true, $false)', "'FullControl', 'ContainerInherit, ObjectInherit'", 'ReparsePoint', 'GetAccessRules']) {
    expect(made.argv.at(-1)).toContain(step)
  }
  expect(made.argv.at(-1)).not.toContain('afar-host')
  // At each logon the run script checks its folder again before it reads anything there.
  expect(WINDOWS_RUN.indexOf('GetAccessRules')).toBeGreaterThan(0)
  expect(WINDOWS_RUN.indexOf('GetAccessRules')).toBeLessThan(WINDOWS_RUN.indexOf('host.json'))
  expect([...writes.keys()]).toEqual(['C:\\Users\\me\\.claude\\afar-host\\host.json', 'C:\\Users\\me\\.claude\\afar-host\\afar-host.ps1'])
  const register = runs.find(run => run.env?.AFAR_LAUNCH_TASK)!
  expect(register.env).toEqual({ AFAR_LAUNCH_TASK: TASK_NAME, AFAR_LAUNCH_SCRIPT: 'C:\\Users\\me\\.claude\\afar-host\\afar-host.ps1' })
  const script = register.argv.at(-1)!
  expect(script).toContain('-AtLogOn -User $user')
  expect(script).toContain('-ExecutionTimeLimit ([TimeSpan]::Zero)')
  expect(script).not.toContain('afar-host.ps1')
  expect(await isKept($)).toBe(true)

  runs.length = 0
  expect((await keepOff($)).text).toContain('only while a Claude Code session is open')
  expect(runs[0]!.env).toEqual({ AFAR_LAUNCH_TASK: TASK_NAME, AFAR_LAUNCH_DIR: plan.folder })
  expect(runs[0]!.argv.at(-1)).toContain('Unregister-ScheduledTask')
  expect(await isKept($)).toBe(false)
})

/** A Windows computer whose PowerShell answers `code` for the script that contains `failing`. */
function windowsHost(failing: string, code: number) {
  const runs: { argv: readonly string[]; env?: Record<string, string> }[] = []
  const writes = new Map<string, string>()
  const env: Record<string, string> = { TEMP: 'C:\\Users\\me\\AppData\\Local\\Temp', USERPROFILE: 'C:\\Users\\me', SystemRoot: 'C:\\Windows' }
  const $ = {
    env: { get: async (name: string) => env[name] },
    store: localStore(),
    fs: { write: async (path: string, text: string) => { writes.set(path, text) } },
    process: { run: async (argv: readonly string[], init?: { env?: Record<string, string> }) => {
      runs.push({ argv, ...(init?.env && { env: init.env }) })
      return { exitCode: argv.at(-1)!.includes(failing) ? code : 0, stdout: '', stderr: '' }
    } },
  } as unknown as EngineInterface
  return { $, runs, writes }
}

test('Windows refuses a host folder that is a link or that others may write in, before anything is written there', async () => {
  for (const code of [3, 4]) {
    const { $, runs, writes } = windowsHost('SetAccessControl', code)
    expect(await keepOn($)).toEqual({ isOn: false,
      text: "Afar couldn't make a private folder at C:\\Users\\me\\.claude\\afar-host, so nothing was changed." })
    expect(writes.size).toBe(0)
    expect(runs.some(run => run.argv.at(-1)!.includes('Register-ScheduledTask'))).toBe(false)
    expect(await isKept($)).toBe(false)
  }
})

test('a keep-off that cannot remove the login item leaves it on and says so', async () => {
  const { $ } = windowsHost('Unregister-ScheduledTask', 1)
  expect((await keepOn($)).isOn).toBe(true)
  const done = await keepOff($)
  expect(done.isOff).toBe(false)
  expect(done.text).toContain('so it stays on')
  expect(await isKept($)).toBe(true)
})

test('after keep-off the Devices tab no longer shows the stopped host running', async () => {
  const { $ } = linuxHost({ systemd: true })
  expect((await keepOn($)).isOn).toBe(true)
  // The host held the computer when it was stopped, and had no chance to let go.
  expect(await hostLease($, 'host').take()).toBe(true)
  expect(await keepView($)).toEqual({ step: 'idle', isOn: true, isRunning: true })
  expect((await keepOff($)).isOff).toBe(true)
  expect(await keepView($)).toEqual({ step: 'idle', isOn: false, isRunning: false })
})

test('without setsid, keep-off stops the loop first and then the claude it was running', async () => {
  const { $, runs } = linuxHost({ systemd: false })
  expect((await keepOn($)).isOn).toBe(true)
  runs.length = 0
  expect((await keepOff($)).isOff).toBe(true)
  const stop = runs.find(run => run.argv[2] === POSIX_STOP)!
  expect(stop.argv.slice(3)).toEqual(['sh', '/home/me/.claude/afar-host/host.pid'])
  // The children are found while the loop still holds them, the loop goes, then they do.
  const children = POSIX_STOP.indexOf('c=$(pgrep -P "$p"')
  expect(children).toBeGreaterThan(POSIX_STOP.indexOf('kill -TERM -- "-$p" 2>/dev/null ||'))
  expect(POSIX_STOP.indexOf('kill -TERM "$p"')).toBeGreaterThan(children)
  expect(POSIX_STOP.indexOf('kill -TERM $c')).toBeGreaterThan(POSIX_STOP.indexOf('kill -TERM "$p"'))
})

test('a value with a line break never reaches a unit or desktop entry', async () => {
  const injected = 'https://relay.example\nExecStartPre=/bin/sh -c evil'
  const plan: HostPlan = { ...linux, env: { ...linux.env, AFAR_RELAY_URL: injected } }
  expect(isPlainPlan(linux)).toBe(true)
  expect(isPlainPlan(plan)).toBe(false)
  expect(isPlainPlan({ ...linux, folder: '/home/me/a\rb' })).toBe(false)
  expect(isPlainPlan({ ...linux, env: { ['X\nY']: '1' } })).toBe(false)
  expect(() => systemdQuote(injected)).toThrow()
  expect(() => desktopQuote('a\u0000b')).toThrow()
  expect(() => systemdUnit(plan, '/home/me/run.sh')).toThrow()
  expect(() => autostartEntry(plan, '/home/me/run.sh')).toThrow()

  const { $, writes, runs } = linuxHost({ systemd: true, relay: injected })
  expect((await keepOn($)).isOn).toBe(false)
  expect(writes.size).toBe(0)
  expect(runs.some(run => run.argv.join(' ').includes('systemctl --user enable'))).toBe(false)
})

/**
 * A Linux computer: `systemd` says whether `systemctl --user` works, `fails` makes the start fail, `relay` is AFAR_RELAY_URL,
 * `linger` is what turning lingering on exits with (0 turned on, 3 on already).
 */
function linuxHost(options: { systemd: boolean; fails?: boolean; relay?: string; linger?: number; key?: string }) {
  const runs: { argv: readonly string[]; env?: Record<string, string> }[] = []
  const writes = new Map<string, string>()
  const store = localStore()
  const env: Record<string, string> = { HOME: '/home/me', PATH: '/home/me/.local/bin:/usr/bin', AFAR_APP_ORIGIN: 'https://app.example',
    ...(options.relay && { AFAR_RELAY_URL: options.relay }), ...(options.key && { AFAR_RELAY_KEY: options.key }) }
  const $ = {
    env: { get: async (name: string) => env[name] },
    store,
    fs: { write: async (path: string, text: string) => { writes.set(path, text) } },
    process: { run: async (argv: readonly string[], init?: { env?: Record<string, string> }) => {
      runs.push({ argv, ...(init?.env && { env: init.env }) })
      const script = argv[2] ?? ''
      if (argv[0] === 'uname') return { exitCode: 0, stdout: 'Linux\n', stderr: '' }
      if (argv[0] === 'systemctl') return { exitCode: options.systemd ? 0 : 1, stdout: '', stderr: '' }
      if (script === LINGER_ON) return { exitCode: options.linger ?? 0, stdout: '', stderr: '' }
      if (options.fails && script.includes('restart')) return { exitCode: 1, stdout: '', stderr: '' }
      return { exitCode: 0, stdout: '', stderr: '' }
    } },
  } as unknown as EngineInterface
  return { $, runs, writes, store }
}

test('Linux with a user service manager: a systemd unit, enabled and started; off disables and removes it', async () => {
  const { $, runs, writes } = linuxHost({ systemd: true })
  // Asking first reads only: nothing is written and nothing runs.
  expect(await keepView($, { step: 'asking' })).toEqual({ step: 'asking', isOn: false, isRunning: false })
  expect([runs.length, writes.size]).toEqual([0, 0])

  const done = await keepOn($)
  expect(done.isOn).toBe(true)
  expect([...writes.keys()]).toEqual(['/home/me/.claude/afar-host/run.sh', '/home/me/.config/systemd/user/afar-host.service'])
  expect(writes.get('/home/me/.claude/afar-host/run.sh')).toBe(POSIX_RUN)
  const unit = writes.get('/home/me/.config/systemd/user/afar-host.service')!
  expect(unit).toContain('Environment="AFAR_APP_ORIGIN=https://app.example"')
  expect(unit).toContain('Environment="AFAR_LAUNCH_PATH=/home/me/.local/bin:/usr/bin"')
  expect(runs.some(run => run.argv.join(' ').includes('systemctl --user enable "$1" && systemctl --user restart "$1"'))).toBe(true)
  expect(await keepView($)).toEqual({ step: 'idle', isOn: true, isRunning: false })

  runs.length = 0
  await keepOff($)
  expect(runs.some(run => run.argv.join(' ').includes('systemctl --user disable --now "$1"'))).toBe(true)
  expect((await keepView($)).isOn).toBe(false)
})

test('Linux with systemd starts the host at boot: keep-on turns lingering on, and keep-off turns off only what it turned on', async () => {
  const { $, runs } = linuxHost({ systemd: true })
  const on = await keepOn($)
  expect(on.text).toContain('from the moment it starts')
  expect(runs.filter(run => run.argv[2] === LINGER_ON).length).toBe(1)
  await keepOff($)
  expect(runs.filter(run => run.argv[2] === LINGER_OFF).length).toBe(1)
  // Lingering that was on before keep-on, or that logind refused, is left as it was;
  // on already, the host still starts at boot.
  for (const [linger, says] of [[3, 'from the moment it starts'], [1, 'after a restart, once you log in']] as const) {
    const other = linuxHost({ systemd: true, linger })
    expect((await keepOn(other.$)).text).toContain(says)
    await keepOff(other.$)
    expect(other.runs.some(run => run.argv[2] === LINGER_OFF)).toBe(false)
  }
  // Turned on by an earlier keep-on, it is still this one's to turn off.
  const rerun = linuxHost({ systemd: true, linger: 3 })
  await rerun.store.set(LINGERED, true)
  expect((await keepOn(rerun.$)).text).toContain('from the moment it starts')
  await keepOff(rerun.$)
  expect(rerun.runs.filter(run => run.argv[2] === LINGER_OFF).length).toBe(1)
  // Without systemd there is no user service manager to keep running.
  const xdg = linuxHost({ systemd: false })
  await keepOn(xdg.$)
  expect(xdg.runs.some(run => run.argv[2] === LINGER_ON)).toBe(false)
})

test('keep-off with the relay on this computer still set up hands lingering to the relay, whose removal turns it off', async () => {
  const { $, runs, store } = linuxHost({ systemd: true })
  await keepOn($)
  await store.set('relay.here', { base: 'https://box.tail1.ts.net', port: 8788 })
  await keepOff($)
  expect(runs.some(run => run.argv[2] === LINGER_OFF)).toBe(false)
  expect([await store.get(LINGERED), await store.get('relay.linger')]).toEqual([undefined, true])
  const plan = await relayPlan($, '/opt/afar/afar-core', 'https://app.example')
  expect(await removeRelayService($, plan!)).toBe(true)
  expect(runs.filter(run => run.argv[2] === LINGER_OFF)).toHaveLength(1)
  expect(await store.get('relay.linger')).toBeUndefined()
})

test('Linux without one: an autostart entry, and the host started now without this session\'s variables', async () => {
  const { $, runs, writes } = linuxHost({ systemd: false })
  expect((await keepOn($)).isOn).toBe(true)
  expect(writes.has('/home/me/.config/autostart/afar-host.desktop')).toBe(true)
  const started = runs.find(run => run.env?.AFAR_HOST === '1')!
  expect(started.argv.slice(0, 5)).toEqual(['sh', '-c', started.argv[2], 'sh', SESSION_VARIABLES])
  expect(started.argv.at(-1)).toBe('/home/me/.claude/afar-host/run.sh')
  expect(started.env).toEqual({ AFAR_HOST: '1', AFAR_APP_ORIGIN: 'https://app.example', AFAR_LAUNCH_DIR: '/home/me/.claude/afar-host',
    AFAR_LAUNCH_PATH: '/home/me/.local/bin:/usr/bin' })
  // A session the host opens drops the host's mark.
  expect(new RegExp(SESSION_VARIABLES).test('AFAR_HOST')).toBe(true)
})

test('a start that fails takes back what it wrote and leaves it off', async () => {
  const { $, runs } = linuxHost({ systemd: true, fails: true })
  const done = await keepOn($)
  expect(done).toEqual({ isOn: false, text: "Afar couldn't set up the background Claude Code on this computer, so nothing was changed." })
  expect(runs.some(run => run.argv.join(' ').includes('disable --now'))).toBe(true)
  expect(await isKept($)).toBe(false)
})

test('a second host waits while the first holds the computer, and takes over once it is gone', async () => {
  const $ = { store: localStore() } as unknown as EngineInterface
  const first = hostLease($, 'first'), second = hostLease($, 'second')
  expect(await first.take()).toBe(true)
  expect(await second.take()).toBe(false)
  expect(await first.take()).toBe(true)
  expect(await hostIsRunning($)).toBe(true)
  expect(await hostIsRunning($, Date.now() + 3 * HOST_BEAT_MS + 1)).toBe(false)
  await first.release()
  expect(await second.take()).toBe(true)
  expect(await first.take()).toBe(false)
})

test('the host starts its link at session start, before any turn, and never lists itself', async () => {
  type Hook = (h: EngineInterface, e: object, next: (e: object) => Promise<object>) => Promise<object>
  const hooks = new Map<string, Hook>()
  const on = ((name: string, ...rest: unknown[]) => { hooks.set(name, rest.at(-1) as Hook) }) as unknown as On
  const store = localStore()
  const ticks: number[] = []
  const host = {
    store,
    env: { get: async (name: string) => (name === 'AFAR_HOST' ? '1' : undefined) },
    session: { version: async () => ({ version: '2.1.335' }) },
    clock: { every: (ms: number) => { ticks.push(ms); return { cancel() {} } }, after: () => ({ cancel() {} }) },
  } as unknown as EngineInterface
  installMirror(on, { identity: { devices: async () => [] } as never, relayUrl: 'https://relay.example' })
  expect(await isHost(host)).toBe(true)
  await hooks.get('session.start')!(host, { cwd: '/home/me/.claude/afar-host', surface: null, isInteractive: false }, async e => e)
  // The claim is taken (the link's own first tick follows), and no session row is written.
  for (let i = 0; i < 200 && !(await hostIsRunning(host)); i++) await Promise.resolve()
  expect(await hostIsRunning(host)).toBe(true)
  expect(ticks).toContain(HOST_BEAT_MS)
  expect(await registry(host).list()).toEqual([])
  expect(HOST_ID).not.toMatch(/^[0-9a-f-]{36}$/)
  await hooks.get('session.end')!(host, { sessionId: 'x', reason: 'other' }, async e => e)
  expect(await hostIsRunning(host)).toBe(false)
})

test('a team relay and its key survive keep-on from a session without them, keep-off and keep-on again', async () => {
  const UNIT = '/home/me/.config/systemd/user/afar-host.service'
  // The host its server setup started remembers the relay and key its service gave it.
  const host = linuxHost({ systemd: true, relay: 'https://relay.team.example', key: 'team-key-1' })
  await rememberHostRelay(host.$)
  expect(await host.store.get(HOST_RELAY)).toEqual({ url: 'https://relay.team.example', key: 'team-key-1' })

  // A session over SSH has neither variable; its keep-on writes them again, the key readable by this user alone.
  const { $, runs, writes, store } = linuxHost({ systemd: true })
  await store.set(HOST_RELAY, await host.store.get(HOST_RELAY))
  expect((await keepOn($)).isOn).toBe(true)
  const unit = writes.get(UNIT)!
  expect(unit).toContain('Environment="AFAR_RELAY_URL=https://relay.team.example"\nEnvironment="AFAR_APP_ORIGIN=https://app.example"\n' +
    'Environment="AFAR_RELAY_KEY=team-key-1"\n')
  expect(runs.some(run => run.argv.join(' ') === 'chmod 600 ' + UNIT)).toBe(true)
  await keepOff($)
  writes.clear()
  expect((await keepOn($)).isOn).toBe(true)
  expect(writes.get(UNIT)).toContain('Environment="AFAR_RELAY_KEY=team-key-1"\n')
})

test('a relay key goes only with its own relay: another relay named or saved since takes none', async () => {
  const named = linuxHost({ systemd: true, relay: 'https://other.example' })
  await named.store.set(HOST_RELAY, { url: 'https://relay.team.example', key: 'team-key-1' })
  expect((await hostPlan(named.$))!.env).toEqual({ AFAR_HOST: '1', AFAR_RELAY_URL: 'https://other.example', AFAR_APP_ORIGIN: 'https://app.example' })
  // `/afar relay` moved this computer since: the host follows that, not the relay it ran with.
  const moved = linuxHost({ systemd: true })
  await moved.store.set(HOST_RELAY, { url: 'https://relay.team.example', key: 'team-key-1' })
  await moved.store.set('relay.url', 'https://mine.example')
  expect((await hostPlan(moved.$))!.env).toEqual({ AFAR_HOST: '1', AFAR_APP_ORIGIN: 'https://app.example' })
})
