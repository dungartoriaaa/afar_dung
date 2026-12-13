import type { EngineInterface } from 'claude-code'

// A small computer for the accounts tests: an in-memory file system under a
// POSIX home, a versioned store, and a shell that does what Afar's commands
// ask (make a private folder, create a file exclusively, copy, compare,
// remove) on that file system.
// Every file call is logged, so a test can check nothing touched a sign-in.

export const HOME = '/home/me'
export const DEFAULT = HOME + '/.claude'
export const PROFILES = HOME + '/.claude-profiles'
export const NOW = Date.UTC(2026, 11, 8, 10, 0, 0)

export type Touch = { op: string; path: string }

export type Options = {
  version: string
  /** This process's environment beyond HOME and TMPDIR: CLAUDE_CONFIG_DIR, CLAUDE_CODE_PLUGIN_CACHE_DIR, TMUX. */
  env?: Record<string, string>
  files?: Record<string, string>
  /** File times, ms since the epoch, by path; others are NOW. */
  times?: Record<string, number>
  /** Time of new writes; tests of expiring transfers use their current time. */
  writeTime?: number
  /** Sessions alive in Afar's registry, by id. */
  live?: string[]
}

export function fakeComputer(options: Options) {
  const files = new Map<string, { text: string; mtimeMs: number }>()
  const folders = new Set<string>(['/', '/home', HOME, HOME + '/code', HOME + '/code/shop', '/tmp', '/tmp/me'])
  const touched: Touch[] = []
  const runs: string[][] = []
  const store = new Map<string, { value: unknown; version: number }>()
  /** Paths whose removal fails, as a file held open on Windows would. */
  const stuck = new Set<string>()
  /** Paths whose copy comes out different, as a disk error would. */
  const garbled = new Set<string>()

  const parent = (path: string) => path.slice(0, Math.max(1, path.lastIndexOf('/')))
  function makeFolders(path: string) {
    for (let p = path; p && !folders.has(p); p = parent(p)) folders.add(p)
  }
  function put(path: string, text: string, mtimeMs = options.times?.[path] ?? NOW) {
    makeFolders(parent(path))
    files.set(path, { text, mtimeMs })
  }
  for (const [path, text] of Object.entries(options.files ?? {})) put(path, text)
  store.set('mirror.sessions', {
    value: (options.live ?? []).map(id => ({ owner: 'o-' + id, summary: { sessionId: id, title: '', status: 'idle' }, seen: Date.now(), activity: 0,
      decisionPending: false })),
    version: 1,
  })

  function copy(from: string, to: string): boolean {
    const file = files.get(from)
    if (!file) return false
    put(to, garbled.has(from) ? file.text + 'x' : file.text, file.mtimeMs)
    return true
  }
  function remove(path: string): boolean {
    if (stuck.has(path)) return false
    if (files.delete(path)) return true
    if (folders.has(path) && ![...files.keys(), ...folders].some(p => p !== path && p.startsWith(path + '/'))) {
      folders.delete(path)
      return true
    }
    return false
  }
  // Seed text is ASCII. Byte writes are kept as binary strings.
  const bytes = (text: string) => btoa(text)
  const env: Record<string, string> = { HOME, TMPDIR: '/tmp/me', ...options.env }

  const fs = {
    read: async (path: string, how?: { as?: string; offset?: number; length?: number }) => {
      touched.push({ op: 'read', path })
      const file = files.get(path)
      if (!file) throw Error('ENOENT ' + path)
      const text = how?.offset !== undefined || how?.length !== undefined
        ? file.text.slice(how.offset ?? 0, (how.offset ?? 0) + (how.length ?? file.text.length)) : file.text
      return how?.as === 'bytes' ? { base64: bytes(text) } : text
    },
    write: async (path: string, data: string | { base64: string }, condition?: { ifVersion: number }) => {
      touched.push({ op: 'write', path })
      // With 0, only while nothing has the name, as 2.1.335 makes a file for one caller alone.
      if (condition?.ifVersion === 0 && (files.has(path) || folders.has(path))) return { isSet: false, version: 1 }
      put(path, typeof data === 'string' ? data : atob(data.base64), options.writeTime ?? NOW)
      return condition ? { isSet: true, version: 1 } : undefined
    },
    copy: async (from: string, to: string) => {
      touched.push({ op: 'copy', path: from }, { op: 'copy-to', path: to })
      if (!copy(from, to)) throw Error('ENOENT ' + from)
    },
    remove: async (path: string) => {
      touched.push({ op: 'remove', path })
      if (!remove(path)) throw Error('EBUSY ' + path)
    },
    exists: async (path: string) => files.has(path) || folders.has(path),
    rename: async (from: string, to: string) => {
      touched.push({ op: 'rename', path: from }, { op: 'rename-to', path: to })
      if (!copy(from, to)) throw Error('ENOENT ' + from)
      files.delete(from)
    },
    stat: async (path: string, how?: { resolve?: boolean }) => {
      const file = files.get(path)
      const real = how?.resolve ? { realPath: path } : {}
      if (file) return { kind: 'file', size: file.text.length, mtimeMs: file.mtimeMs, isLink: false, ...real }
      if (folders.has(path)) return { kind: 'dir', size: 0, mtimeMs: 0, isLink: false, ...real }
      throw Error('ENOENT ' + path)
    },
    list: async (path: string) => {
      if (!folders.has(path)) throw Error('ENOENT ' + path)
      const inside = (p: string) => parent(p) === path && p !== path
      return [
        ...[...folders].filter(inside).map(p => ({ name: p.slice(path.length + 1), kind: 'dir', size: 0, mtimeMs: 0, isLink: false })),
        ...[...files].filter(([p]) => inside(p)).map(([p, f]) => ({
          name: p.slice(path.length + 1), kind: 'file', size: f.text.length, mtimeMs: f.mtimeMs, isLink: false,
        })),
      ]
    },
  }

  /** The commands Afar runs, done on this file system. */
  function shell(argv: readonly string[]): { exitCode: number; stdout: string } {
    const [first, , script, , ...args] = argv
    if (first === 'uname') return { exitCode: 0, stdout: 'Linux\n' }
    if (first === 'rm') return { exitCode: remove(argv[2]!) || !files.has(argv[2]!) ? 0 : 1, stdout: '' }
    if (first !== 'sh') return { exitCode: 0, stdout: '' }
    if (script === 'command -v claude') return { exitCode: 0, stdout: '/usr/local/bin/claude\n' }
    if (script?.startsWith('mkdir -m 700') || script === 'mkdir -- "$1"') {
      if (script === 'mkdir -- "$1"' && (files.has(args[0]!) || folders.has(args[0]!))) return { exitCode: 1, stdout: '' }
      makeFolders(args[0]!)
      return { exitCode: 0, stdout: '' }
    }
    if (script?.includes('cp -p')) return { exitCode: copy(args[0]!, args[1]!) ? 0 : 1, stdout: '' }
    if (script?.includes('set -C && : >')) {
      if (files.has(args[0]!) || folders.has(args[0]!)) return { exitCode: 1, stdout: '' }
      put(args[0]!, '', NOW)
      return { exitCode: 0, stdout: '' }
    }
    if (script?.startsWith('cmp -s')) return { exitCode: files.get(args[0]!)?.text === files.get(args[1]!)?.text ? 0 : 1, stdout: '' }
    if (script?.startsWith('rmdir')) return { exitCode: remove(args[0]!) ? 0 : 1, stdout: '' }
    return { exitCode: 0, stdout: '' }
  }

  const $ = {
    env: { get: async (name: string) => env[name] },
    fs,
    session: {
      version: async () => ({ version: options.version }),
      cwd: async () => HOME + '/code/shop',
      id: async () => 'this-session',
    },
    store: {
      get: async (key: string, how?: { isVersioned: true }) => {
        const held = store.get(key)
        return how?.isVersioned ? { value: held?.value, version: held?.version ?? 0 } : held?.value
      },
      set: async (key: string, value: unknown, condition?: { ifVersion: number }) => {
        const version = store.get(key)?.version ?? 0
        if (condition && condition.ifVersion !== version) return { isSet: false, version }
        store.set(key, { value: JSON.parse(JSON.stringify(value)), version: version + 1 })
        return condition ? { isSet: true, version: version + 1 } : undefined
      },
      delete: async (key: string) => { store.delete(key) },
      keys: async () => [...store.keys()],
    },
    clock: { sleep: async () => {}, after: () => ({ cancel() {} }) },
    process: {
      hookEnv: async () => ({}),
      run: async (argv: readonly string[]) => {
        runs.push([...argv])
        return { ...shell(argv), stderr: '' }
      },
    },
  } as unknown as EngineInterface

  return {
    $, files, folders, touched, runs, store, stuck, garbled, env,
    text: (path: string) => files.get(path)?.text,
    put,
    /** The last command line a terminal was opened with (tmux's command string). */
    launched: () => runs.filter(r => r.includes('new-session') || r.some(a => typeof a === 'string' && a.includes('exec tmux'))).at(-1)?.at(-1),
  }
}

/** One transcript row per line, as Claude Code writes them. */
export function transcript(...rows: object[]): string {
  return rows.map(row => JSON.stringify(row)).join('\n') + '\n'
}

/** A signed-in profile's `.claude.json`, as Claude Code records its account. */
export function signedIn(email: string, organizationName?: string, extra: object = {}): string {
  return JSON.stringify({ oauthAccount: { accountUuid: 'u', emailAddress: email, organizationUuid: 'o',
    ...(organizationName !== undefined && { organizationName }), ...extra }, projects: {} })
}
