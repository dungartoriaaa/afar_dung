import type { EngineInterface } from 'claude-code'
import type { On } from 'claude-code'
import { localStore } from './mirror-store'

// A fake computer for the browser tests: an Afar folder with discovery files,
// native hosts answering over a stubbed `$.http.fetch`, a person who answers
// `$.ui.ask` from a script, and commands (curl, mv, the helper) that act on
// the fake files.

export const LOCAL = 'C:\\Users\\someone\\AppData\\Local'
export const CHROME_DIR = LOCAL + '\\Afar\\chrome'
export const DATA = 'C:\\Users\\someone\\.claude\\plugins\\data\\afar'
/** The installed plugin folder, the copy in Claude Code's plugin cache (`$.plugin.root`). */
export const ROOT = 'C:\\Users\\someone\\.claude\\plugins\\cache\\afar\\afar\\0.1.0'

/** A tab as `tabs.list` gives it; a page that is not on the web (chrome://) has no `url`. */
export type FakeTab = { tabId: number; url?: string; title: string; active?: boolean; handedOver?: boolean; openedByClaude?: boolean; inGroup?: boolean;
  /** Chrome's `lastAccessed`: when the person last switched to the tab; left out as an older extension does. */
  lastAccessed?: number }
type Call = { method: string; params: Record<string, unknown> }
type Cdp = (method: string, params: Record<string, unknown>) => unknown

export type FakeHost = {
  instanceId: string
  port: number
  token: string
  profileName: string
  email?: string
  profileColor?: string
  isAlive: boolean
  /** The extension went away: calls answer `disconnected`. */
  isDisconnected?: boolean
  /** Fails /v1/info as a wait that ran out does. */
  isSlow?: boolean
  /** Answers /v1/info as not connected: its extension went away. */
  isExtensionGone?: boolean
  tabs: FakeTab[]
  calls: Call[]
  cdp: Cdp
  /** Other extension methods (settings.get, devtools.*); a thrown `{ code, message }` is the extension refusing. */
  methods?: Record<string, (params: Record<string, unknown>) => unknown>
  /** Careful mode and its "Always allow" answers in the profile; off with none when left out. */
  careful?: { on: boolean; sites: string[]; actions: { kind: string; host: string }[] }
  /** The extension's build, in its discovery file. */
  buildId?: string
}

export function fakeHost(port: number, profileName: string, extra: Partial<FakeHost> = {}): FakeHost {
  return {
    instanceId: idOf(port), port, token: `token-${port}-0123456789abcdef`, profileName, isAlive: true,
    tabs: [], calls: [], cdp: () => ({}), ...extra,
  }
}

/** The discovery file a host writes for itself. */
export function discoveryFile(host: FakeHost): string {
  return JSON.stringify({ v: 1, instanceId: host.instanceId, pid: 1, port: host.port, token: host.token, browser: 'chrome',
    profileDir: 'Profile 1', profileName: host.profileName, ...(host.email && { email: host.email }),
    ...(host.profileColor && { profileColor: host.profileColor }), extensionVersion: '0.1.0', ...(host.buildId && { buildId: host.buildId }),
    startedAt: host.port })
}

/** A file as the fake keeps it; `size` stands in for bytes too many to hold. */
type FakeFile = string | { base64: string; size?: number }

/** What the fake curl gets from the server: the bytes it writes (a failure may leave some), and how it exits. */
export type FakeDownload = { base64?: string; size?: number; exitCode?: number; stderr?: string }

export type FakeOptions = {
  version?: string
  hosts?: FakeHost[]
  answers?: string[]
  env?: Record<string, string>
  /** The plugin's data folder, `DATA` when left out. */
  data?: string
  /** `$.plugin.root`, `ROOT` when left out. */
  root?: string
  /** What `$.session.machine()` answers; absent, the call is missing. */
  machine?: { sysname: string; machine: string }
  /** Absent, curl cannot reach the server. */
  download?: FakeDownload
  /** What `afar-core register-native-host` prints. */
  helperSummary?: string
  /** What `afar-core bundle-info` prints. */
  bundleInfo?: string
  /** Task Scheduler for a session inside Claude Desktop on Windows; `$.clock.sleep` then returns at once. */
  scheduler?: FakeScheduler
  /** `$.clock.sleep` returns at once, so a wait with a time limit runs out (a question answered `WAIT` never is). */
  sleepsAtOnce?: boolean
  /** `xattr -d` cannot lift macOS's quarantine flag. */
  quarantineStays?: boolean
  /** Claude Code's verdict per tool at `$.tool.check`, `ask` when left out; `'fails'` makes the check reject. */
  verdicts?: Record<string, { decision: 'allow' | 'ask' | 'deny'; reason?: string } | 'fails'>
}

/** An answer that never comes: the person leaves the question open. */
export const WAIT = '(no answer yet)'

/**
 * The one-shot task: whether Windows creates it, after how many sleeps its
 * helper leaves the summary file (`helperSummary`, or `summary`), or never.
 */
export type FakeScheduler = { refuses?: boolean; summary?: string; afterSleeps?: number; never?: boolean }

/** A PowerShell script the fake ran, with the variables it was given. */
export type FakeScript = { script: string; env: Record<string, string> }

export function fakeComputer(options: FakeOptions = {}) {
  const hosts = new Map((options.hosts ?? []).map(host => [host.port, host]))
  const files = new Map<string, FakeFile>()
  /** Where a path resolves to, for a link or a short name on the way (`$.fs.stat` with `resolve`). */
  const realPaths = new Map<string, string>()
  for (const host of hosts.values()) files.set(`${CHROME_DIR}\\${host.instanceId}.json`, discoveryFile(host))
  const answers = [...(options.answers ?? [])]
  const asked: { question: string; options: string[] }[] = []
  const statuses: (string | undefined)[] = []
  /** Lines the mod added to the transcript with `$.ui.log`. */
  const logs: string[] = []
  const registered: Record<string, unknown>[] = []
  /** Every `$.tool.check`, as asked. */
  const checks: { tool: string; input: Record<string, unknown> }[] = []
  const ran: string[][] = []
  /** Files carrying macOS's quarantine flag: `xattr` reads and lifts it, and a copy keeps it, as on a Mac. */
  const quarantined = new Set<string>()
  /** Programs running, as Windows holds them: renamed, never replaced or removed; the process follows its file. */
  const inUse = new Set<string>()
  const scripts: FakeScript[] = []
  /** Tasks registered and not yet removed, by name. */
  const tasks = new Set<string>()
  const removedTasks: string[] = []
  const slept: number[] = []
  let pending: { file: string; text: string; at: number } | undefined
  /** Timers set with `$.clock.every`, run by `tick`. */
  const timers: { fn: () => void; isCancelled: boolean }[] = []
  let now = 0

  const fs = {
    write: async (path: string, data: string | { base64: string }) => { files.set(path, data) },
    read: async (path: string, options?: { as?: string; offset?: number; length?: number }) => {
      const data = files.get(path)
      if (options?.as === 'bytes') {
        if (typeof data !== 'object') throw new Error('ENOENT')
        const bytes = atob(data.base64)
        const offset = options.offset ?? 0
        return { base64: btoa(bytes.slice(offset, offset + (options.length ?? bytes.length))) }
      }
      if (typeof data !== 'string') throw new Error('ENOENT')
      return data
    },
    stat: async (path: string, how?: { resolve?: boolean }) => {
      const data = files.get(path)
      if (data === undefined) throw new Error('stat failed: ENOENT')
      const size = typeof data === 'string' ? data.length : data.size ?? atob(data.base64).length
      const real = how?.resolve ? realPaths.get(path) : undefined
      return { kind: 'file', size, mtimeMs: 0, isLink: false, version: 1, ...(real && { realPath: real }) }
    },
    rename: async (from: string, to: string) => move(from, to),
    copy: async (from: string, to: string) => copy(from, to),
    remove: async (path: string) => {
      if (inUse.has(path)) throw new Error('EBUSY: resource busy or locked')
      quarantined.delete(path)
      if (!files.delete(path)) throw new Error('ENOENT')
    },
    exists: async (path: string) => files.has(path),
    list: async (dir: string) => {
      const inside = [...files.keys()].filter(path => path.startsWith(dir + '\\') && !path.slice(dir.length + 1).includes('\\'))
      if (!inside.length) throw new Error('ENOENT')
      return inside.map(path => ({ name: path.slice(dir.length + 1), kind: 'file', size: 0, mtimeMs: Date.now() - 1000 + ++now, isLink: false }))
    },
  }

  function move(from: string, to: string) {
    const data = files.get(from)
    if (data === undefined) throw new Error('ENOENT')
    if (inUse.has(to)) throw new Error('EBUSY: resource busy or locked')
    if (inUse.delete(from)) inUse.add(to)
    files.delete(from)
    files.set(to, data)
    if (quarantined.delete(from)) quarantined.add(to)
  }

  function copy(from: string, to: string) {
    const data = files.get(from)
    if (data === undefined) throw new Error('ENOENT')
    files.set(to, data)
    if (quarantined.has(from)) quarantined.add(to)
  }

  /** The commands the browser runs, acting on the fake files. */
  function run(argv: string[], env: Record<string, string> = {}) {
    ran.push(argv)
    const ok = (stdout = '') => ({ exitCode: 0, stdout, stderr: '' })
    const [path, ...args] = argv
    if (path!.endsWith('\\powershell.exe')) return powershell(args.at(-1)!, env)
    // By name, whatever folder it is in: the tests check the full path itself.
    const program = path!.split(/[\\/]/).at(-1)!.replace(/\.exe$/i, '')
    if (program === 'curl') {
      const download = options.download
      if (!download) return { exitCode: 6, stdout: '', stderr: 'curl: (6) Could not resolve host: github.com' }
      const output = args[args.indexOf('--output') + 1]!
      if (download.base64 !== undefined) files.set(output, { base64: download.base64, ...(download.size && { size: download.size }) })
      return download.exitCode ? { exitCode: download.exitCode, stdout: '', stderr: download.stderr ?? '' } : ok()
    }
    if (program === 'mv' || (program === 'cmd' && args[1] === 'move')) {
      try {
        move(args.at(-2)!, args.at(-1)!)
        return ok()
      } catch {
        return { exitCode: 1, stdout: '', stderr: 'no such file' }
      }
    }
    if (program === 'rm' || (program === 'cmd' && args[1] === 'del')) {
      // del says "Access is denied." for a running program and leaves it.
      if (inUse.has(args.at(-1)!)) return ok()
      files.delete(args.at(-1)!)
      quarantined.delete(args.at(-1)!)
      return ok()
    }
    if (program === 'sh' && args[1]?.includes('cp -p')) {
      try {
        copy(args.at(-2)!, args.at(-1)!)
        return ok()
      } catch {
        return { exitCode: 1, stdout: '', stderr: 'no such file' }
      }
    }
    if (program === 'xattr') {
      const file = args.at(-1)!
      if (args[0] === '-p') return quarantined.has(file) ? ok('0081;00000000;Chrome;') : { exitCode: 1, stdout: '', stderr: 'No such xattr' }
      if (args[0] === '-d' && options.quarantineStays) return { exitCode: 1, stdout: '', stderr: 'Operation not permitted' }
      if (args[0] === '-d' && quarantined.delete(file)) return ok()
      return { exitCode: 1, stdout: '', stderr: 'No such xattr' }
    }
    if (args[0] === 'register-native-host') return ok(options.helperSummary ?? '{}')
    if (args[0] === 'bundle-info') return ok(options.bundleInfo ?? '{}')
    return ok('{}')
  }

  /** Task Scheduler as the register and remove scripts drive it: a started task's helper leaves the summary file. */
  function powershell(script: string, env: Record<string, string>) {
    scripts.push({ script, env })
    if (script.includes('Copy-Item')) {
      try {
        copy(env.AFAR_FROM!, env.AFAR_TO!)
        return { exitCode: 0, stdout: '', stderr: '' }
      } catch {
        return { exitCode: 1, stdout: '', stderr: 'Copy-Item : Cannot find path' }
      }
    }
    const name = env.AFAR_REGISTER_TASK!
    const scheduler = options.scheduler ?? {}
    if (script.includes('Unregister-ScheduledTask')) {
      if (tasks.delete(name)) removedTasks.push(name)
      return { exitCode: 0, stdout: '', stderr: '' }
    }
    if (!script.includes('Register-ScheduledTask')) return { exitCode: 0, stdout: '', stderr: '' }
    if (scheduler.refuses) return { exitCode: 1, stdout: '', stderr: 'Register-ScheduledTask : Access is denied.' }
    tasks.add(name)
    if (!scheduler.never) {
      pending = { file: env.AFAR_REGISTER_SUMMARY!, text: scheduler.summary ?? options.helperSummary ?? '{}', at: slept.length + (scheduler.afterSleeps ?? 0) }
      leaveSummary()
    }
    return { exitCode: 0, stdout: '', stderr: '' }
  }

  function leaveSummary() {
    if (pending && slept.length >= pending.at) {
      files.set(pending.file, pending.text)
      pending = undefined
    }
  }

  async function fetch(url: string, init: { method?: string; headers?: Record<string, string>; body?: string; timeoutMs?: number } = {}) {
    const parsed = new URL(url)
    const host = hosts.get(Number(parsed.port))
    if (parsed.hostname !== '127.0.0.1' || !host || !host.isAlive) throw new Error('connect ECONNREFUSED')
    if (init.headers?.authorization !== `Bearer ${host.token}`) return answer(401, { error: { code: 'unauthorized' } })
    if (parsed.pathname === '/v1/info') {
      if (host.isSlow) throw new Error('timed out')
      return answer(200, { instanceId: host.instanceId, browser: 'chrome', profileDir: 'Profile 1', profileName: host.profileName,
        ...(host.email && { email: host.email }), ...(host.profileColor && { profileColor: host.profileColor }),
        extensionVersion: '0.1.0', ...(host.buildId && { buildId: host.buildId }), connected: !host.isExtensionGone })
    }
    // Held, as a host with nothing new holds it.
    if (parsed.pathname === '/v1/events') return new Promise<never>(() => {})
    const { method, params } = JSON.parse(init.body ?? '{}') as Call
    host.calls.push({ method, params })
    if (host.isDisconnected) return answer(200, { error: { code: 'disconnected' } })
    if ((init.body ?? '').length > 1024 * 1024) return answer(413, { error: { code: 'too-large' } })
    try {
      return answer(200, { result: serve(host, method, params) })
    } catch (error) {
      const failure = error as { code?: string; message?: string }
      return answer(200, { error: { code: failure.code ?? 'failed', message: failure.message } })
    }
  }

  const $ = {
    env: { get: async (name: string) => ({ TEMP: LOCAL + '\\Temp', LOCALAPPDATA: LOCAL, ...options.env } as Record<string, string>)[name] },
    fs,
    http: { fetch },
    ui: {
      ask: async (question: string, opts?: { options?: string[] }) => {
        asked.push({ question, options: opts?.options ?? [] })
        const next = answers.shift()
        if (next === undefined) throw new Error('dismissed')
        if (next === WAIT) return new Promise<never>(() => {})
        return next
      },
      status: (text?: string) => { statuses.push(text) },
      log: (text: string) => { logs.push(text) },
    },
    session: {
      id: async () => 'session-1',
      cwd: async () => 'C:\\work\\shop',
      ...(options.version && { version: async () => ({ version: options.version }) }),
      ...(options.machine && { machine: async () => options.machine }),
    },
    store: localStore(),
    plugin: { name: 'afar', root: options.root ?? ROOT },
    // The atoms the mirror draws from (the paired phones), so drawing the status line works here too.
    state: {
      get: async () => ({ value: undefined, version: 0 }),
      set: async () => ({ isSet: true, version: 1 }),
    },
    clock: {
      sleep: options.scheduler || options.sleepsAtOnce
        ? async (ms: number) => { slept.push(ms); leaveSummary() }
        : () => new Promise<void>(() => {}),
      every: (_ms: number, fn: () => void) => {
        const timer = { fn, isCancelled: false }
        timers.push(timer)
        return { cancel: () => { timer.isCancelled = true } }
      },
    },
    process: {
      hookEnv: async () => ({ CLAUDE_PLUGIN_DATA: options.data ?? DATA }),
      run: async (argv: string[], opts?: { env?: Record<string, string> }) => run(argv, opts?.env),
    },
    tool: {
      register: async (spec: Record<string, unknown>) => { registered.push(spec); return { tool: 'mcp__afar__' + String(spec.name) } },
      check: async (call: { tool: string; input: Record<string, unknown> }) => {
        checks.push(call)
        const verdict = options.verdicts?.[call.tool] ?? { decision: 'ask' }
        if (verdict === 'fails') throw new Error('no check')
        return verdict
      },
    },
  } as unknown as EngineInterface

  /** One beat of every running `$.clock.every` timer, and what it started settles. */
  async function tick() {
    for (const timer of timers.filter(t => !t.isCancelled)) timer.fn()
    for (let i = 0; i < 200; i++) await Promise.resolve()
  }

  /** How many `$.clock.every` timers still run. */
  const running = () => timers.filter(t => !t.isCancelled).length

  return { $, hosts, files, quarantined, inUse, realPaths, answers, asked, statuses, logs, registered, checks, ran, scripts, tasks, removedTasks, slept, tick, running }
}

let nextTab = 100

function serve(host: FakeHost, method: string, params: Record<string, unknown>): unknown {
  const own = host.methods?.[method]
  if (own) return own(params)
  switch (method) {
    case 'tabs.list': return { tabs: host.tabs }
    case 'tabs.open': {
      const tab = { tabId: nextTab++, url: String(params.url), title: '', openedByClaude: true, inGroup: true }
      host.tabs.push(tab)
      return { tabId: tab.tabId }
    }
    case 'tabs.navigate': {
      const tab = host.tabs.find(t => t.tabId === params.tabId)
      if (tab) tab.url = String(params.url)
      return {}
    }
    case 'cdp.send': return host.cdp(String(params.method), (params.params ?? {}) as Record<string, unknown>)
    case 'careful.get': return careful(host)
    case 'careful.set': {
      careful(host).on = params.on === true
      return { on: careful(host).on }
    }
    case 'careful.remember': {
      if (params.kind === 'pay' || params.kind === 'security') throw { code: 'bad-request', message: 'payments and account security always ask' }
      if (typeof params.site === 'string') careful(host).sites.push(params.site)
      else careful(host).actions.push({ kind: String(params.kind), host: String(params.host) })
      return {}
    }
    case 'careful.forget': {
      const view = careful(host)
      if (params.all === true) Object.assign(view, { sites: [], actions: [] })
      else if (typeof params.site === 'string') view.sites = view.sites.filter(site => site !== params.site)
      else view.actions = view.actions.filter(a => a.kind !== params.kind || a.host !== params.host)
      return {}
    }
    default: return {}
  }
}

function careful(host: FakeHost): NonNullable<FakeHost['careful']> {
  host.careful ??= { on: false, sites: [], actions: [] }
  return host.careful
}

function answer(status: number, body: unknown) {
  return { status, ok: status >= 200 && status < 300, headers: {}, text: JSON.stringify(body) }
}

/** A host's instance ID, as long as the contract asks (16 to 128 characters). */
export function idOf(port: number): string {
  return `instance-${String(port).padStart(9, '0')}`
}

type Hook = (h: EngineInterface, e: Record<string, unknown>, next: ((e: object) => Promise<unknown>) & { event?: string }) => Promise<unknown>

/** The browser module's hooks, called as the engine would call them. */
export function browserHooks(install: (on: On) => void) {
  const hooks = new Map<string, Hook[]>()
  const matchers = new Map<string, unknown>()
  const on = ((name: string, ...rest: unknown[]) => {
    hooks.set(name, [...(hooks.get(name) ?? []), rest.at(-1) as Hook])
    matchers.set(name, rest.length > 1 ? rest[0] : undefined)
  }) as unknown as On
  install(on)
  const passed: string[] = []
  const next = (event: string) => Object.assign(async (e: object) => { passed.push(event); return { passed: e } }, { event })
  const run = (name: string, h: EngineInterface, e: Record<string, unknown>, event = name) => hooks.get(name)![0]!(h, e, next(event))
  return {
    passed,
    matchers,
    /** One browser tool call, served at `tool.call`. */
    tool: (h: EngineInterface, name: string, input: Record<string, unknown> = {}) =>
      run('tool.call', h, { tool: 'mcp__afar__' + name, tool_use_id: 'use-1', ...input }) as Promise<{ result?: string; deny?: string; passed?: unknown }>,
    /** A session starting in this process, which also forgets the last one's browser state. */
    start: (h: EngineInterface, isInteractive = true) => run('session.start', h, { sessionId: 'session-1', isInteractive }),
    turnEnd: (h: EngineInterface, agentId?: string) => run('turn.complete', h, { turnId: 't', reason: 'answer', answer: '', ...(agentId && { agentId }) }),
    sessionEnd: (h: EngineInterface, reason = 'prompt_input_exit') => run('session.end', h, { sessionId: 'session-1', reason }),
    command: (h: EngineInterface, args: string) => run('command.run', h, { command: 'afar', args }) as Promise<{ text?: string; passed?: unknown }>,
  }
}

/** A part one setup attempt makes beside `path` and removes after it: `<path>.<time>-<random>.part`. */
export function partPattern(path: string): RegExp {
  return new RegExp('^' + escaped(path) + '\\.[0-9a-z]+-[0-9a-z]+\\.part$')
}

/** Where a helper running at `path` is moved aside to make way for a new build: `<name>.<time>-<random>.old[.exe]`. */
export function asidePattern(path: string): RegExp {
  const exe = /\.exe$/i.test(path) ? '\\.exe' : ''
  return new RegExp('^' + escaped(path.replace(/\.exe$/i, '')) + '\\.[0-9a-z]+-[0-9a-z]+\\.old' + exe + '$')
}

/** The files an attempt to set up `path` made beside it (parts, helpers moved aside) that are still there. */
export function besideFiles(files: Map<string, unknown>, path: string): string[] {
  return [...files.keys()].filter(name => partPattern(path).test(name) || asidePattern(path).test(name))
}

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** The SHA-256 of base64 bytes in lowercase hex, as a release's SHA256SUMS lists it. */
export async function sha256Hex(base64: string): Promise<string> {
  const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0))
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(b => b.toString(16).padStart(2, '0')).join('')
}
