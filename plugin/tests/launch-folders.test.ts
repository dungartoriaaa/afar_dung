import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { openSession, projectsList } from '../src/launch'

// Where a phone starts a new session, on a Linux and a Windows computer: the
// projects it lists, a new folder whose name is already there, a folder picked
// by browsing, and what a start that failed leaves behind.

type Os = 'posix' | 'windows'
type Run = { argv: readonly string[]; env?: Record<string, string> }

const HOMES = { posix: '/home/me', windows: 'C:\\Users\\me' }
const DAY = 24 * 60 * 60 * 1000

/**
 * A computer whose Claude Code recorded `projects` (path to trusted), with no
 * transcripts at all, the folders in `dirs` (and what each holds), these
 * files, and a terminal that opens unless `startFails`.
 */
function computer(os: Os, projects: Record<string, boolean>, dirs: Record<string, string[]>, options: { files?: string[]; links?: string[]; startFails?: boolean } = {}) {
  const isWindows = os === 'windows'
  const home = HOMES[os]
  const key = (path: string) => isWindows ? path.toLowerCase() : path
  const folders = new Map(Object.entries(dirs).map(([path, inside]) => [key(path), inside]))
  const files = new Set((options.files ?? []).map(key))
  const links = new Set((options.links ?? []).map(key))
  const file = home + (isWindows ? '\\' : '/') + '.claude.json'
  let settings = JSON.stringify({ projects: Object.fromEntries(Object.entries(projects).map(([path, trusted]) => [path, { hasTrustDialogAccepted: trusted }])) })
  const store = new Map<string, unknown>()
  const beside = new Map<string, string>()
  const runs: Run[] = []
  const env: Record<string, string> = isWindows
    ? { TEMP: home + '\\AppData\\Local\\Temp', USERPROFILE: home, SystemRoot: 'C:\\Windows' }
    : { TMPDIR: '/tmp/me', HOME: home, TMUX: '/tmp/tmux-1000/default,1,0' }
  const $ = {
    env: { get: async (name: string) => env[name] },
    store: {
      get: async (name: string) => store.get(name),
      set: async (name: string, value: unknown) => { store.set(name, value) },
      delete: async (name: string) => { store.delete(name) },
    },
    fs: {
      read: async (path: string) => {
        if (path === file) return settings
        throw Error('ENOENT')
      },
      write: async (path: string, text: string) => {
        if (path === file) settings = text
        else if (path.startsWith(file + '.')) beside.set(path, text)
        else throw Error('EACCES')
      },
      rename: async (from: string, to: string) => {
        const text = beside.get(from)
        if (text === undefined || to !== file) throw Error('ENOENT')
        beside.delete(from)
        settings = text
      },
      remove: async (path: string) => {
        beside.delete(path)
        if (folders.get(key(path))?.length === 0) folders.delete(key(path))
      },
      stat: async (path: string, init?: { resolve?: boolean }) => {
        if (links.has(key(path))) return { kind: 'other', size: 0, mtimeMs: 0, isLink: true }
        if (files.has(key(path))) return { kind: 'file', size: 1, mtimeMs: 0, isLink: false }
        if (!folders.has(key(path))) throw Error('ENOENT')
        return { kind: 'dir', size: 0, mtimeMs: 0, isLink: false, ...(init?.resolve && { realPath: path }) }
      },
      exists: async (path: string) => folders.has(key(path)) || files.has(key(path)) || links.has(key(path)),
      list: async (path: string) => {
        const inside = folders.get(key(path))
        if (!inside) throw Error('ENOENT')
        return inside.map(name => ({ name, kind: 'file', size: 1, mtimeMs: 0, isLink: false }))
      },
    },
    clock: { sleep: async () => {} },
    process: {
      run: async (argv: readonly string[], init?: { env?: Record<string, string> }) => {
        runs.push({ argv, ...(init?.env && { env: init.env }) })
        const ok = { exitCode: 0, stdout: '', stderr: '' }
        if (isWindows) {
          if (argv[0]!.endsWith('where.exe')) return { ...ok, stdout: 'C:\\Users\\me\\.local\\bin\\claude.exe\r\n' }
          const script = argv[4] ?? ''
          if (argv.includes('mkdir')) {
            const folder = key(init!.env!.AFAR_FOLDER!.slice(1, -1))
            if (folders.has(folder)) return { ...ok, exitCode: 1 }
            folders.set(folder, [])
          }
          return { ...ok, exitCode: options.startFails && script.includes('Start-Process') ? 1 : 0 }
        }
        if (argv[0] === 'uname') return { ...ok, stdout: 'Linux\n' }
        if (argv[2] === 'command -v claude') return { ...ok, stdout: '/usr/local/bin/claude\n' }
        if (argv[2] === 'mkdir -- "$1"') folders.set(key(argv[4]!), [])
        if (argv[2] === 'rmdir -- "$1"') folders.delete(key(argv[4]!))
        return ok
      },
    },
  } as unknown as EngineInterface
  return {
    $, runs,
    settings: () => (JSON.parse(settings) as { projects: Record<string, { hasTrustDialogAccepted?: boolean }> }).projects,
    has: (path: string) => folders.has(key(path)),
  }
}

let asks = 0
const ask = (pc: ReturnType<typeof computer>, path: string, extra: { name?: string; trust?: boolean } = {}) =>
  openSession(pc.$, { v: 1, type: 'session.new', requestId: 'r' + ++asks, path, ...extra })
const listed = async (pc: ReturnType<typeof computer>) => (await projectsList(pc.$)).projects.map(p => p.path)

for (const os of ['posix', 'windows'] as const) {
  const home = HOMES[os]
  const sep = os === 'windows' ? '\\' : '/'
  const at = (...names: string[]) => [home, ...names].join(sep)

  test(`${os}: Claude Code's recorded projects are listed with no transcript, those gone from disk are not`, async () => {
    const pc = computer(os, { [at('notes')]: true, [at('gone')]: true, [at('used')]: false }, {
      [home]: ['notes', 'used'], [at('notes')]: [], [at('used')]: ['a.txt'],
    })
    expect((await listed(pc)).sort()).toEqual([at('notes'), at('used')])
  })

  test(`${os}: a new folder whose name is a folder already there starts the session in it`, async () => {
    const pc = computer(os, { [at('code', 'site')]: true }, {
      [home]: ['code'], [at('code')]: ['site', 'shop', 'empty', 'notes.txt'], [at('code', 'site')]: [],
      [at('code', 'shop')]: ['index.html'], [at('code', 'empty')]: [],
    }, { files: [at('code', 'notes.txt')], links: [at('code', 'out')] })
    const parent = at('code')
    // A folder holding something that Claude Code has no yes for: the phone asks first.
    expect(await ask(pc, parent, { name: 'shop' })).toEqual({ reason: 'not-trusted' })
    expect(pc.runs.some(r => r.argv.includes('mkdir -- "$1"') || r.env?.AFAR_LAUNCH_FOLDER)).toBe(false)
    const started = await ask(pc, parent, { name: 'shop', trust: true })
    expect(started && 'sessionId' in started).toBe(true)
    expect(pc.settings()[at('code', 'shop')]?.hasTrustDialogAccepted).toBe(true)
    // An empty folder, as one a start that failed before could leave: trusted as a new one is.
    expect(await ask(pc, parent, { name: 'empty' }).then(o => o && 'sessionId' in o)).toBe(true)
    // A file or a link has the name: said plainly, nothing made.
    expect(await ask(pc, parent, { name: 'notes.txt' })).toEqual({ reason: 'not-folder' })
    expect(await ask(pc, parent, { name: 'out' })).toEqual({ reason: 'not-folder' })
    // Both are projects now, listed though no transcript is kept yet.
    expect(await listed(pc)).toEqual(expect.arrayContaining([at('code', 'shop'), at('code', 'empty')]))
  })

  test(`${os}: a folder picked by browsing starts after the person's yes and is a project from then on`, async () => {
    const pc = computer(os, {}, { [home]: ['work'], [at('work')]: ['blog'], [at('work', 'blog')]: ['README.md'] })
    const picked = at('work', 'blog')
    expect(await ask(pc, picked)).toEqual({ reason: 'not-trusted' })
    expect(await listed(pc)).toEqual([])
    expect(await ask(pc, picked, { trust: true }).then(o => o && 'sessionId' in o)).toBe(true)
    expect(await listed(pc)).toEqual([picked])
  })

  test(`${os}: a start that fails takes back only the folder it made`, async () => {
    const pc = computer(os, { [at('code', 'shop')]: true }, {
      [home]: ['code'], [at('code')]: ['shop'], [at('code', 'shop')]: ['a.txt'],
    }, { startFails: true })
    const failed = await ask(pc, at('code'), { name: 'garden' })
    if (os === 'windows') {
      expect(failed).toEqual({ reason: 'failed' })
      expect(pc.has(at('code', 'garden'))).toBe(false)
      // A folder already there is never removed.
      expect(await ask(pc, at('code'), { name: 'shop' })).toEqual({ reason: 'failed' })
      expect(pc.has(at('code', 'shop'))).toBe(true)
      expect(await listed(pc)).toEqual([at('code', 'shop')])
    } else {
      // No terminal: the session starts with no window, in the folder made for it.
      expect(failed && 'sessionId' in failed).toBe(true)
    }
  })
}

test('a folder started from the phone is dated by that start, ahead of older projects', async () => {
  const pc = computer('posix', { '/home/me/old': true }, { '/home/me': ['old', 'new'], '/home/me/old': ['x'], '/home/me/new': [] })
  expect(await ask(pc, '/home/me', { name: 'new' }).then(o => o && 'sessionId' in o)).toBe(true)
  const projects = (await projectsList(pc.$)).projects
  expect(projects.map(p => p.path)).toEqual(['/home/me/new', '/home/me/old'])
  expect(projects[0]!.usedAt! > Date.now() - DAY).toBe(true)
})
