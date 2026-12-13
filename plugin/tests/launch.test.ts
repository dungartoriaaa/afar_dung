import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { foldersList, openSession, projectsList } from '../src/launch'
import { IDLE_MS, WINDOWS_HEADLESS_RUNNER, WINDOWS_HEADLESS_START } from '../src/launch/headless'
import { isFolderName, isInside, isPlainAbsolute, isTrustedPath, likelyParents, normalPath, parentOf, pathKey } from '../src/launch/places'
import { claudeHome } from '../src/launch/projects'
import {
  claudeCommand, dropPattern, firstPrompt, openTerminal, POSIX_PROMPT_FILE, POSIX_PROMPTED, POSIX_UNSET, PROMPT_MOST, quote, SESSION_VARIABLES,
  WINDOWS_ARGUMENTS, windowsProgram,
} from '../src/launch/terminal'
import { recordTrust } from '../src/launch/trust'
import { parseMessage } from '../src/vendor/deps.js'

const HOME = 'C:\\Users\\me'
const TEMP = 'C:\\Users\\me\\AppData\\Local\\Temp'
const DAY = 24 * 60 * 60 * 1000
const NOW = Date.now()

type Run = { argv: readonly string[]; env?: Record<string, string> }

/**
 * A Windows computer whose Claude Code recorded `projects` (path to trusted),
 * with transcripts written `ago` ms back and the folders in `dirs`.
 */
function windows(projects: Record<string, boolean>, used: Record<string, number>, dirs: string[], runs: Run[] = [],
  answer: (argv: readonly string[]) => { exitCode: number; stdout: string } = () => ({ exitCode: 0, stdout: '' })) {
  const folders = new Set(dirs.map(d => d.toLowerCase()))
  const file = HOME + '\\.claude.json'
  let settings = JSON.stringify({ theme: 'dark', projects: Object.fromEntries(Object.entries(projects)
    .map(([path, trusted]) => [path, { hasTrustDialogAccepted: trusted, lastCost: 1 }])) })
  // New files beside the settings, put in place by a rename.
  const beside = new Map<string, string>()
  const moved: string[] = []
  return {
    settings: () => JSON.parse(settings) as { theme: string; projects: Record<string, { hasTrustDialogAccepted: boolean; lastCost?: number }> },
    left: () => [...beside.keys()],
    moved,
    env: { get: async (name: string) => ({ TEMP, USERPROFILE: HOME, SystemRoot: 'C:\\Windows' } as Record<string, string>)[name] },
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
        moved.push(from)
        settings = text
      },
      remove: async (path: string) => { beside.delete(path); folders.delete(path.toLowerCase()) },
      stat: async (path: string, options?: { resolve: boolean }) => {
        if (!folders.has(path.toLowerCase())) throw Error('ENOENT')
        return { kind: 'dir', size: 0, mtimeMs: 0, isLink: false, ...(options?.resolve && { realPath: path }) }
      },
      exists: async (path: string) => folders.has(path.toLowerCase()),
      list: async (dir: string) => {
        const project = Object.keys(used).find(p => dir.toLowerCase() === (HOME + '\\.claude\\projects\\' + p.replace(/[^a-zA-Z0-9]/g, '-')).toLowerCase())
        // File systems date files in fractions of a millisecond.
        return project ? [{ name: 's.jsonl', kind: 'file', size: 1, mtimeMs: NOW - used[project]! + 0.375, isLink: false }] : []
      },
    },
    clock: { sleep: async () => {} },
    process: {
      run: async (argv: readonly string[], init?: { env?: Record<string, string> }) => {
        runs.push({ argv, ...(init?.env && { env: init.env }) })
        if (argv[0]!.endsWith('where.exe')) return { exitCode: 0, stdout: 'C:\\Users\\me\\.local\\bin\\claude.exe\r\n', stderr: '' }
        if (argv.includes('mkdir')) {
          const folder = init!.env!.AFAR_FOLDER!.slice(1, -1).toLowerCase()
          if (folders.has(folder)) return { exitCode: 1, stdout: '', stderr: '' }
          folders.add(folder)
        }
        return { ...answer(argv), stderr: '' }
      },
    },
  } as unknown as EngineInterface & {
    settings(): { theme: string; projects: Record<string, { hasTrustDialogAccepted: boolean; lastCost?: number }> }
    left(): string[]
    moved: string[]
  }
}

test('paths compare the way the file system does', () => {
  expect(normalPath('D:/Work/shop/', true)).toBe('D:\\Work\\shop')
  expect(normalPath('C:', true)).toBe('C:\\')
  expect(pathKey('d:/Work/Shop', true)).toBe(pathKey('D:\\work\\shop', true))
  expect(parentOf('D:\\Work\\shop', true)).toBe('D:\\Work')
  expect(parentOf('D:\\Work', true)).toBe('D:\\')
  expect(parentOf('D:\\', true)).toBe(undefined)
  expect(parentOf('/home/me', false)).toBe('/home')
  expect(parentOf('/home', false)).toBe('/')
  expect(isInside('C:\\Temp\\x', 'C:\\temp', true)).toBe(true)
  expect(isInside('C:\\Temp', 'C:\\Temp', true)).toBe(false)
  expect(isInside('C:\\Temperature', 'C:\\Temp', true)).toBe(false)
})

test('a folder is trusted when it or a folder above it was', () => {
  const trusted = new Set([pathKey('D:/Work', true)])
  expect(isTrustedPath('D:\\Work\\shop\\api', trusted, true)).toBe(true)
  expect(isTrustedPath('D:\\Other', trusted, true)).toBe(false)
  expect(isTrustedPath('/srv/app', new Set(['/srv']), false)).toBe(true)
  // A yes for the home folder or a root lasts one session in newer builds: it covers nothing below.
  expect(isTrustedPath('/home/me/app', new Set(['/home/me']), false, '/home/me')).toBe(false)
  expect(isTrustedPath('/srv/app', new Set(['/']), false)).toBe(false)
  expect(isTrustedPath('C:\\Users\\me\\app', new Set([pathKey('C:/', true)]), true)).toBe(false)
})

test('a new folder name is one plain name on every system', () => {
  for (const name of ['garden', 'my app', 'v2.1', '[draft]']) expect(isFolderName(name)).toBe(true)
  for (const name of ['', ' x', 'x ', '.', '..', 'a/b', 'a\\b', 'c:', 'x?', 'end.', 'CON', 'nul.txt', 'x'.repeat(81), 'a\u0007']) {
    expect(isFolderName(name)).toBe(false)
  }
})

test('likely parents hold the most projects, then the newest', () => {
  const parents = likelyParents([
    { path: 'D:\\Work\\a', usedAt: 5 }, { path: 'D:\\Work\\b', usedAt: 1 }, { path: 'C:\\Users\\me\\c', usedAt: 9 },
    { path: 'D:\\solo' },
  ], true)
  expect(parents.map(p => p.path)).toEqual(['D:\\Work', 'C:\\Users\\me'])
})

test('projects come from Claude Code settings, newest first, without roots, the home or temp folders, or gone ones', async () => {
  const $ = windows(
    { 'D:/Work/shop': true, 'D:\\Work\\shop': true, 'D:\\Work\\garden': false, 'C:\\': false, [TEMP + '\\run1']: true,
      'D:\\Gone': true, [HOME + '\\notes']: false, [HOME]: true },
    { 'D:\\Work\\shop': 2 * DAY, 'D:\\Work\\garden': 60_000, [HOME + '\\notes']: 3 * DAY },
    ['D:\\Work\\shop', 'D:\\Work\\garden', 'C:\\', TEMP + '\\run1', HOME + '\\notes', 'D:\\Work', HOME])
  const list = await projectsList($)
  expect(list.projects.map(p => [p.path, p.folder, p.name, p.isTrusted])).toEqual([
    ['D:\\Work\\garden', 'D:\\Work\\garden', 'garden', false],
    ['D:\\Work\\shop', 'D:\\Work\\shop', 'shop', true],
    [HOME + '\\notes', '~\\notes', 'notes', false],
  ])
  expect(list.projects[0]!.usedAt).toBe(NOW - 60_000)
  // The phone reads the list with the protocol's own reader, which takes only whole numbers.
  expect(parseMessage(list).ok).toBe(true)
  expect(list.parents?.map(p => [p.path, p.folder, p.isTrusted])).toEqual([['D:\\Work', 'D:\\Work', false], [HOME, '~', false]])
})

test('a session opens in an existing folder, in a new terminal, as the person own session', async () => {
  const runs: Run[] = []
  const $ = windows({ 'D:\\Work\\shop': true }, { 'D:\\Work\\shop': DAY }, ['D:\\Work\\shop', 'D:\\Work'], runs)
  expect(await openSession($, { v: 1, type: 'session.new', requestId: 'r', path: 'D:\\Elsewhere' })).toEqual({ reason: 'missing' })
  expect(runs).toEqual([])

  const opened = (await openSession($, { v: 1, type: 'session.new', requestId: 'r', path: 'd:/work/shop' }))!
  expect('sessionId' in opened && /^[0-9a-f-]{36}$/.test(opened.sessionId)).toBe(true)
  const launch = runs.find(r => r.argv[0]!.endsWith('powershell.exe'))!
  expect(launch.argv.slice(1, 4)).toEqual(['-NoProfile', '-NonInteractive', '-Command'])
  expect(launch.env).toEqual({ AFAR_LAUNCH_CLAUDE: 'C:\\Users\\me\\.local\\bin\\claude.exe', AFAR_LAUNCH_FOLDER: 'D:\\Work\\shop',
    AFAR_LAUNCH_SESSION: 'sessionId' in opened ? opened.sessionId : '', AFAR_LAUNCH_DROP: SESSION_VARIABLES })
  // No path or text from the phone is ever part of the script itself.
  expect(launch.argv[4]!.includes('shop')).toBe(false)
  // Trusted already: the yes is also kept under the other slash, which some builds look up, and nothing else changes.
  expect($.settings()).toEqual({ theme: 'dark', projects: {
    'D:\\Work\\shop': { hasTrustDialogAccepted: true, lastCost: 1 }, 'D:/Work/shop': { hasTrustDialogAccepted: true } } })
})

test('a folder Claude Code would ask about opens only after the person trusts it on the phone', async () => {
  const runs: Run[] = []
  const $ = windows({ 'D:\\Work\\shop': false }, { 'D:\\Work\\shop': DAY }, ['D:\\Work\\shop', 'D:\\Work'], runs)
  const ask = (trust?: boolean) => openSession($, { v: 1, type: 'session.new', requestId: 'r', path: 'D:\\Work\\shop',
    ...(trust !== undefined && { trust }) })
  expect(await ask()).toEqual({ reason: 'not-trusted' })
  expect(await ask(false)).toEqual({ reason: 'not-trusted' })
  expect(runs).toEqual([])
  expect($.settings().projects['D:\\Work\\shop']!.hasTrustDialogAccepted).toBe(false)

  expect('sessionId' in (await ask(true))!).toBe(true)
  expect($.settings().projects).toEqual({
    'D:\\Work\\shop': { hasTrustDialogAccepted: true, lastCost: 1 }, 'D:/Work/shop': { hasTrustDialogAccepted: true } })
  // Written whole beside the settings and moved over them in one step: never found half written.
  expect($.moved.length).toBe(1)
  expect($.moved[0]!.startsWith(HOME + '\\.claude.json.afar-')).toBe(true)
  expect($.left()).toEqual([])
})

test('a move that fails leaves the settings as they were, and no new file beside them', async () => {
  const $ = windows({ 'D:\\Work\\shop': false }, {}, ['D:\\Work\\shop', 'D:\\Work'])
  Object.assign($.fs, { rename: async () => { throw Error('EBUSY') } })
  const before = $.settings()
  expect(await recordTrust($, (await claudeHome($))!, 'D:\\Work\\shop')).toBe(false)
  expect([$.settings(), $.left()]).toEqual([before, []])
})

test('a new project folder is made inside an existing folder, and taken back when nothing starts', async () => {
  const runs: Run[] = []
  const $ = windows({ 'D:\\Work\\shop': true }, { 'D:\\Work\\shop': DAY }, ['D:\\Work\\shop', 'D:\\Work', 'D:\\'], runs,
    argv => ({ exitCode: argv[4]!.includes('Start-Process') ? 1 : 0, stdout: '' }))
  const ask = (path: string, name: string) => openSession($, { v: 1, type: 'session.new', requestId: 'r', path, name })
  expect(await ask('D:\\', 'x')).toEqual({ reason: 'root' })
  expect(await ask('D:\\Gone', 'x')).toEqual({ reason: 'missing' })
  expect(await ask('D:\\Work', '../escape')).toEqual({ reason: 'bad-name' })
  // A folder already there is the person's pick: it starts there, and is never taken back.
  expect(await ask('D:\\Work', 'shop')).toEqual({ reason: 'failed' })
  expect(await $.fs.exists('D:\\Work\\shop')).toBe(true)
  runs.length = 0

  expect(await ask('D:\\Work', 'garden')).toEqual({ reason: 'failed' })
  expect(runs.find(r => r.argv.includes('mkdir'))?.env?.AFAR_FOLDER).toBe('"D:\\Work\\garden"')
  expect(runs.find(r => r.argv[4]?.includes('Start-Process'))?.env?.AFAR_LAUNCH_FOLDER).toBe('D:\\Work\\garden')
  expect(await $.fs.exists('D:\\Work\\garden')).toBe(false)
  // The new, empty folder was trusted for its own session, which needs no question from the phone.
  expect($.settings().projects['D:/Work/garden']).toEqual({ hasTrustDialogAccepted: true })
})

type Entry = { name: string; kind: 'file' | 'dir' | 'other'; isLink?: boolean }
const dir = (name: string): Entry => ({ name, kind: 'dir' })

/** The fake computer also lists these folders (by lower-case path) and holds these files; any other folder cannot be read. */
function withTree($: ReturnType<typeof windows>, tree: Record<string, Entry[]>, files: string[] = []) {
  const { list: transcripts, stat: folders } = $.fs
  Object.assign($.fs, {
    list: async (path: string) => {
      const entries = tree[path.toLowerCase()]
      if (entries) return entries.map(e => ({ size: 0, mtimeMs: 0, isLink: false, ...e }))
      if (path.startsWith(HOME + '\\.claude\\projects\\')) return transcripts(path)
      throw Error('ENOENT')
    },
    stat: async (path: string, options?: { resolve: boolean }) =>
      files.includes(path) ? { kind: 'file', size: 1, mtimeMs: 0, isLink: false } : folders(path, options),
  })
  return $
}

/** These folders (by lower-case path) are links or junctions to the path given; null where the engine cannot say. */
function withLinks($: ReturnType<typeof windows>, links: Record<string, string | null>) {
  const { stat } = $.fs
  Object.assign($.fs, {
    stat: async (path: string, options?: { resolve: boolean }) => {
      const target = links[path.toLowerCase()]
      if (target === undefined) return stat(path, options)
      if (target === null) return { kind: 'other', size: 0, mtimeMs: 0, isLink: true }
      return { kind: 'dir', size: 0, mtimeMs: 0, isLink: true, ...(options?.resolve && { realPath: target }) }
    },
  })
  return $
}

/** The answer as the phone reads it: the same, or nothing at all. */
function onPhone(message: unknown) {
  const parsed = parseMessage(message)
  return parsed.ok ? parsed.message : parsed.error.code
}

test('a path from the phone is plain and absolute', () => {
  for (const path of ['C:\\', 'D:/Work', 'D:\\Work\\shop\\', 'D:\\v2.1', 'D:\\a~b', 'D:\\.config']) expect(isPlainAbsolute(path, true)).toBe(true)
  for (const path of ['Work', 'D:Work', 'C:', '\\\\server\\share', '\\\\?\\C:\\x', 'D:\\Work\\..\\x', 'D:\\Work\\\\x', 'D:\\a:b', 'D:\\a\u0000']) {
    expect(isPlainAbsolute(path, true)).toBe(false)
  }
  // Other spellings of a name Windows would open: a trailing dot or space, an 8.3 short name.
  for (const path of ['C:\\Users\\me.', 'C:\\Users\\me ', 'C:\\Users\\me.\\code', 'C:\\USERS~1', 'C:\\Users\\SOMEON~1.ONE\\x', 'C:\\PROGRA~2']) {
    expect(isPlainAbsolute(path, true)).toBe(false)
  }
  for (const path of ['/', '/home/me/', '/home/me./x']) expect(isPlainAbsolute(path, false)).toBe(true)
  for (const path of ['home', './x', '/home/../etc', '//x']) expect(isPlainAbsolute(path, false)).toBe(false)
})

test('a folder lists the folders inside it by name, without hidden, system, linked ones or files', async () => {
  const $ = withTree(windows({ 'D:\\Work': true }, {}, ['D:\\Work', 'D:\\']), {
    'd:\\work': [dir('shop'), dir('.git'), dir('Api'), { name: 'notes.txt', kind: 'file' }, { name: 'link', kind: 'other', isLink: true },
      dir('apps')],
    'd:\\': [dir('Work'), dir('$Recycle.Bin'), dir('$WinREAgent'), dir('System Volume Information')],
  })
  const get = (path: string) => foldersList($, { v: 1, type: 'folders.get', requestId: 'f', path })
  const work = await get('d:/work/')
  expect(work).toEqual({ v: 1, type: 'folders.list', requestId: 'f', path: 'd:\\work', folder: 'D:\\work', parent: 'd:\\',
    folders: [{ name: 'Api', path: 'd:\\work\\Api' }, { name: 'apps', path: 'd:\\work\\apps' }, { name: 'shop', path: 'd:\\work\\shop' }],
    isTrusted: true, canOpen: true })
  expect(onPhone(work)).toEqual(work)
  // A drive has no folder above it, and no session starts in it.
  const drive = await get('D:\\')
  expect([drive.folders, drive.parent, drive.canOpen, drive.isTrusted]).toEqual([[{ name: 'Work', path: 'D:\\Work' }], undefined, false, false])
})

test('the home folder is listed and opens a session with no window, and a long listing is cut', async () => {
  const many = Array.from({ length: 501 }, (_, i) => dir('f' + String(i).padStart(3, '0')))
  const $ = withTree(windows({}, {}, [HOME, 'D:\\Big']), { [HOME.toLowerCase()]: [dir('code')], 'd:\\big': many })
  const home = await foldersList($, { v: 1, type: 'folders.get', requestId: 'f', path: HOME })
  expect([home.folder, home.parent, home.canOpen, home.isTrusted, home.folders]).toEqual(['~', 'C:\\Users', true, false,
    [{ name: 'code', path: HOME + '\\code' }]])
  const big = await foldersList($, { v: 1, type: 'folders.get', requestId: 'f', path: 'D:\\Big' })
  expect([big.folders.length, big.folders[499]!.name, big.truncated]).toEqual([500, 'f499', true])
  expect(onPhone(big)).toEqual(big)
})

test('a folder that cannot be listed is answered with a reason and no folders', async () => {
  const $ = withTree(windows({}, {}, ['D:\\']), {})
  const get = (path: string) => foldersList($, { v: 1, type: 'folders.get', requestId: 'f', path })
  const gone = await get('D:\\Gone')
  expect(gone).toEqual({ v: 1, type: 'folders.list', requestId: 'f', path: 'D:\\Gone', folder: 'D:\\Gone', parent: 'D:\\', folders: [],
    reason: 'unreadable' })
  expect(onPhone(gone)).toEqual(gone)
  for (const path of ['Work', 'D:\\Work\\..\\Other']) {
    expect(await get(path)).toEqual({ v: 1, type: 'folders.list', requestId: 'f', path, folder: path, folders: [], reason: 'bad-path' })
  }
})

test('picking starts at the home folder, the offered parents and the drives there are', async () => {
  const $ = withTree(windows({ 'D:\\Work\\shop': true, 'D:\\Work\\garden': false }, { 'D:\\Work\\shop': DAY + 0.5 },
    ['D:\\Work\\shop', 'D:\\Work\\garden', 'D:\\Work', 'C:\\', 'D:\\', HOME]), {})
  const start = await foldersList($, { v: 1, type: 'folders.get', requestId: 'f' })
  expect(start).toEqual({ v: 1, type: 'folders.list', requestId: 'f', path: '', folder: '', folders: [], places: [
    { path: HOME, folder: '~', name: 'me' },
    { path: 'D:\\Work', folder: 'D:\\Work', name: 'Work', isTrusted: false },
    { path: 'C:\\', folder: 'C:\\', name: 'C:' },
    { path: 'D:\\', folder: 'D:\\', name: 'D:' },
  ] })
  // Every number in it is whole, or the phone drops the whole answer.
  expect(onPhone(start)).toEqual(start)
})

test('a picked folder opens once trusted, never at a root, a file or a missing folder', async () => {
  const runs: Run[] = []
  const $ = withTree(windows({ 'D:\\Work': true }, {}, ['D:\\Work', 'D:\\Work\\shop', 'D:\\Other\\app', 'D:\\', HOME], runs), {},
    ['D:\\Work\\notes.txt'])
  const ask = (path: string, trust?: boolean) => openSession($, { v: 1, type: 'session.new', requestId: 'r', path,
    ...(trust !== undefined && { trust }) })
  expect(await ask('D:\\', true)).toEqual({ reason: 'root' })
  expect(await ask(HOME)).toEqual({ reason: 'not-trusted' })
  expect(await ask('D:\\Gone', true)).toEqual({ reason: 'missing' })
  expect(await ask('D:\\Work\\notes.txt', true)).toEqual({ reason: 'missing' })
  expect(await ask('Work', true)).toEqual({ reason: 'bad-path' })
  expect(await ask('D:\\Other\\app')).toEqual({ reason: 'not-trusted' })
  expect(runs).toEqual([])

  // Inside a trusted folder there is nothing to ask; elsewhere the phone's yes is recorded first.
  expect('sessionId' in (await ask('D:\\Work\\shop'))!).toBe(true)
  expect('sessionId' in (await ask('D:/Other/app', true))!).toBe(true)
  expect($.settings().projects['D:\\Other\\app']).toEqual({ hasTrustDialogAccepted: true })
  // A new project may still be made in the home folder.
  expect('sessionId' in (await openSession($, { v: 1, type: 'session.new', requestId: 'r', path: HOME, name: 'notes' }))!).toBe(true)
})

test('a folder holding the home folder, or a link to a root, is closed as they are, and none is ever trusted', async () => {
  const runs: Run[] = []
  const $ = withLinks(withTree(windows({}, {}, ['C:\\Users', HOME, 'C:\\', 'D:\\Work'], runs), { 'c:\\users': [dir('me')] }), {
    'd:\\work\\me': HOME, 'd:\\work\\drive': 'C:\\', 'd:\\work\\people': 'C:\\Users', 'd:\\work\\unknown': null,
  })
  const ask = (path: string, name?: string) => openSession($, { v: 1, type: 'session.new', requestId: 'r', path, trust: true,
    ...(name && { name }) })
  expect(await ask('C:\\Users')).toEqual({ reason: 'root' })
  expect(await ask('c:/users/', 'x')).toEqual({ reason: 'root' })
  expect(await ask('D:\\Work\\drive')).toEqual({ reason: 'root' })
  expect(await ask('D:\\Work\\people')).toEqual({ reason: 'root' })
  expect(await ask('D:\\Work\\unknown')).toEqual({ reason: 'missing' })
  for (const path of ['C:\\Users\\me.', 'C:\\Users\\me ', 'C:\\USERS~1\\me']) expect(await ask(path)).toEqual({ reason: 'bad-path' })
  expect([runs, Object.keys($.settings().projects)]).toEqual([[], []])
  // A link to the home folder opens the home folder itself, with no window, and trusts nothing either.
  expect('sessionId' in (await ask('D:\\Work\\me'))!).toBe(true)
  expect(runs.filter(r => r.argv.at(-1) === WINDOWS_HEADLESS_START).map(r => r.env?.AFAR_LAUNCH_FOLDER)).toEqual([HOME])
  expect(Object.keys($.settings().projects)).toEqual([])
  // The phone shows them closed as well.
  const users = await foldersList($, { v: 1, type: 'folders.get', requestId: 'f', path: 'C:\\Users' })
  expect([users.folders, users.canOpen]).toEqual([[{ name: 'me', path: HOME }], false])
})

test('a session in the home folder starts with no window once the person says yes on the phone, recorded nowhere', async () => {
  const runs: Run[] = []
  const $ = windows({ 'D:\\Work': true }, {}, [HOME, 'D:\\Work'], runs)
  const ask = (trust?: boolean, prompt?: string) => openSession($, { v: 1, type: 'session.new', requestId: crypto.randomUUID(),
    path: HOME + '\\', ...(trust !== undefined && { trust }), ...(prompt && { prompt }) })
  expect(await ask()).toEqual({ reason: 'not-trusted' })
  expect(runs).toEqual([])
  // Its prompt goes into Claude Code's input at once, a stream-json user message in a variable, never on a command line.
  const opened = (await ask(true, 'Tidy my notes')) as { sessionId: string }
  expect(opened).toEqual({ sessionId: opened.sessionId, hasPrompt: true })
  const starts = runs.filter(r => r.argv.at(-1) === WINDOWS_HEADLESS_START)
  expect(starts).toEqual([{
    argv: ['C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', '-NoProfile', '-NonInteractive', '-Command', WINDOWS_HEADLESS_START],
    env: {
      AFAR_LAUNCH_RUNNER: WINDOWS_HEADLESS_RUNNER, AFAR_LAUNCH_CLAUDE: 'C:\\Users\\me\\.local\\bin\\claude.exe', AFAR_LAUNCH_FOLDER: HOME,
      AFAR_LAUNCH_ARGS: `-p --session-id ${opened.sessionId} --input-format stream-json --output-format stream-json --verbose`,
      AFAR_LAUNCH_DROP: SESSION_VARIABLES, AFAR_LAUNCH_IDLE: String(IDLE_MS), AFAR_LAUNCH_STATUS: TEMP + '\\afar-start-' + opened.sessionId,
      AFAR_LAUNCH_INPUT: JSON.stringify({ type: 'user', message: { role: 'user', content: 'Tidy my notes' } }),
    },
  }])
  expect(starts[0]!.argv.some(a => a.includes('Tidy'))).toBe(false)
  // The runner reads it before dropping its variables, and writes it as Claude Code's first input line.
  expect(WINDOWS_HEADLESS_RUNNER).toContain('$first = $env:AFAR_LAUNCH_INPUT')
  expect(WINDOWS_HEADLESS_RUNNER).toContain('$process.StandardInput.WriteLine($first)')
  // No terminal opened, and the yes holds for that session only.
  expect(runs.some(r => r.argv.at(-1)?.includes('Start-Process -FilePath $claude'))).toBe(false)
  expect(Object.keys($.settings().projects)).toEqual(['D:\\Work'])
  expect(await ask()).toEqual({ reason: 'not-trusted' })
})

test('a new session leaves behind what the hub session project put in its environment, and keeps the person own', async () => {
  const files: Record<string, string> = {
    'D:\\Work\\shop\\.claude\\settings.json': JSON.stringify({ env: { ANTHROPIC_BASE_URL: 'https://proxy.example', AWS_PROFILE: 'shop',
      'NOT A NAME': 'x', 'A|B': 'y' } }),
    'D:\\Work\\shop\\.claude\\settings.local.json': JSON.stringify({ env: { HTTPS_PROXY: 'http://proxy.example:8080' } }),
    [HOME + '\\.claude\\settings.json']: JSON.stringify({ env: { CLAUDE_CODE_USE_BEDROCK: '1' } }),
    'D:\\Other\\.claude\\settings.json': '{ not json',
    'D:\\Other\\.claude\\settings.local.json': JSON.stringify({ env: ['X'] }),
  }
  const at = (cwd: string) => ({
    env: { get: async (name: string) => ({ TEMP, USERPROFILE: HOME } as Record<string, string>)[name] },
    session: { cwd: async () => cwd },
    fs: { read: async (path: string) => { if (path in files) return files[path]!; throw Error('ENOENT') } },
  } as unknown as EngineInterface)
  const drop = new RegExp(await dropPattern(at('D:\\Work\\shop\\')))
  for (const name of ['ANTHROPIC_BASE_URL', 'AWS_PROFILE', 'HTTPS_PROXY', 'CLAUDECODE']) expect(drop.test(name)).toBe(true)
  for (const name of ['CLAUDE_CODE_USE_BEDROCK', 'PATH', 'AWS_PROFILE_2', 'NOT A NAME', 'A']) expect(drop.test(name)).toBe(false)
  // In the home folder, .claude holds the person's own settings; a file that is not settings adds nothing.
  expect(await dropPattern(at(HOME))).toBe(SESSION_VARIABLES)
  expect(await dropPattern(at('D:\\Other'))).toBe(SESSION_VARIABLES)

  // The pattern is what the new terminal drops.
  const runs: Run[] = []
  const $ = windows({ 'D:\\Work\\app': true }, {}, ['D:\\Work\\app'], runs)
  const read = $.fs.read
  Object.assign($, { session: { cwd: async () => 'D:\\Work\\shop' } })
  Object.assign($.fs, { read: async (path: string) => (path in files ? files[path]! : read(path)) })
  expect('sessionId' in (await openSession($, { v: 1, type: 'session.new', requestId: 'r', path: 'D:\\Work\\app' }))!).toBe(true)
  expect(runs.find(r => r.env?.AFAR_LAUNCH_DROP)!.env!.AFAR_LAUNCH_DROP).toBe(await dropPattern(at('D:\\Work\\shop')))
})

test('the new session drops what ties a process to this session and keeps the person settings', () => {
  const drop = new RegExp(SESSION_VARIABLES)
  for (const name of ['CLAUDECODE', 'AI_AGENT', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_MESSAGING_TOKEN', 'CLAUDE_CODE_LAUNCHED_BY_SESSION_IDS',
    'CLAUDE_CODE_HOST_SESSION_ID', 'CLAUDE_AGENT_SDK_VERSION', 'CLAUDE_CODE_SESSION_ID', 'AFAR_LAUNCH_FOLDER']) {
    expect(drop.test(name)).toBe(true)
  }
  for (const name of ['CLAUDE_CONFIG_DIR', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_GIT_BASH_PATH', 'ANTHROPIC_BASE_URL',
    'AFAR_RELAY_URL', 'PATH', 'DISABLE_AUTOUPDATER']) {
    expect(drop.test(name)).toBe(false)
  }
})

test('shell words survive any text', () => {
  expect(quote("it's here")).toBe("'it'\\''s here'")
})

test('inside tmux a session opens in a new tmux session that starts from this environment, read once', async () => {
  const runs: Run[] = []
  const $ = {
    env: { get: async (name: string) => ({ TMPDIR: '/tmp/me', HOME: '/home/me', TMUX: '/tmp/tmux-1000/default,1,0' } as Record<string, string>)[name] },
    process: {
      run: async (argv: readonly string[]) => {
        runs.push({ argv })
        if (argv[0] === 'uname') return { exitCode: 0, stdout: 'Linux\n', stderr: '' }
        if (argv[2] === 'command -v claude') return { exitCode: 0, stdout: "/home/me/.local/bin/it's claude\n", stderr: '' }
        return { exitCode: 0, stdout: '', stderr: '' }
      },
    },
  } as unknown as EngineInterface
  const id = '0f0e0d0c-0000-4000-8000-000000000001'
  expect(await openTerminal($, '/home/me/code/shop', id)).toBe('opened')
  // Found once per process: an earlier test in this file may have found it first.
  const claude = (await claudeCommand($))!
  const launch = runs[runs.length - 1]!.argv
  // sh -c CLEAN sh DROP, then sh -c TMUX sh <env file> <name> <command>; the folder is never a tmux -c
  // argument, where tmux would run a "#(cmd)" in its name.
  expect(launch.slice(3, 5)).toEqual(['sh', SESSION_VARIABLES])
  expect(launch[7]).toContain('set -C; umask 077;')
  expect(launch[7]).not.toContain('-c "$')
  expect(launch.slice(8)).toEqual(['sh', '/tmp/me/afar-env-' + id, 'afar-0f0e0d0c',
    "cd -- '/home/me/code/shop' || exit 1; . '/tmp/me/afar-env-" + id + "'; rm -f '/tmp/me/afar-env-" + id + "'; " +
    // What this process dropped is dropped from the tmux server's environment too.
    'drop=' + quote(SESSION_VARIABLES) + '; ' + POSIX_UNSET + '; exec ' + quote(claude) + ' --session-id ' + id])
})

test('a first prompt reaches PowerShell in a variable and is quoted there as one argument, never part of the script', async () => {
  const runs: Run[] = []
  const $ = windows({ 'D:\\Work\\shop': true }, {}, ['D:\\Work\\shop', 'D:\\Work'], runs)
  const prompt = 'Say "zebra" & echo %PATH% `$x` \\\\server\\ line\ntwo'
  expect('sessionId' in (await openSession($, { v: 1, type: 'session.new', requestId: 'r', path: 'D:\\Work\\shop', prompt }))!).toBe(true)
  const launch = runs.find(r => r.argv[0]!.endsWith('powershell.exe'))!
  expect(launch.env!.AFAR_LAUNCH_PROMPT).toBe(prompt)
  expect(launch.argv[4]!.includes('zebra')).toBe(false)
  expect(launch.argv[4]).toContain('$prompt = $env:AFAR_LAUNCH_PROMPT')
  expect(launch.argv[4]).toContain(WINDOWS_ARGUMENTS)
  // An option parser never reads one as a flag; a slash command is refused before anything runs, and an overlong one
  // starts no session with it (the phone sends it once the session is listed).
  expect(firstPrompt('--dangerously-skip-permissions')).toBe(' --dangerously-skip-permissions')
  expect([firstPrompt(undefined), firstPrompt(' \n'), firstPrompt('/model opus'), firstPrompt('x'.repeat(PROMPT_MOST + 1))])
    .toEqual([undefined, undefined, false, undefined])
  // Only a name Claude Code's commands use counts as a command, not a path.
  expect([firstPrompt('/tmp/x fails'), firstPrompt('/plugin:cmd go'), firstPrompt('/x.y'), firstPrompt('/review')])
    .toEqual(['/tmp/x fails', false, false, false])
  expect(firstPrompt('  a\u0000b  ')).toBe('ab')
  runs.length = 0
  expect(await openSession($, { v: 1, type: 'session.new', requestId: 'r', path: 'D:\\Work\\shop', prompt: '/login' })).toEqual({ reason: 'bad-request' })
  expect(runs).toEqual([])
})

test('the model, effort and mode the phone picked start the session as its flags, checked against what the computer offers', async () => {
  const runs: Run[] = []
  const $ = windows({ 'D:\\Work\\shop': true }, {}, ['D:\\Work\\shop', 'D:\\Work'], runs)
  Object.assign($, {
    config: { list: async () => [{ key: 'model', label: 'Model', kind: 'choice', value: 'default', options: ['default', 'opus'] }] },
    command: { list: async () => [{ name: 'effort', source: 'builtin', description: '' }] },
    settings: { read: async () => ({}) },
  })
  // Offered with the projects, so the phone's new-session screen shows them.
  const listed = await projectsList($)
  // The modes for each place a session may start; the terminal's first on a computer that is not Claude Desktop.
  expect(listed.settings?.map(r => [r.key, r.value, r.options, r.environment])).toEqual([
    ['model', 'default', ['default', 'opus'], undefined], ['effort', '', ['low', 'medium', 'high', 'xhigh', 'max'], undefined],
    ['permissionMode', 'default', ['default', 'acceptEdits', 'plan'], 'terminal'],
    ['permissionMode', 'default', ['auto', 'default', 'acceptEdits', 'plan', 'bypassPermissions'], 'desktop'],
  ])
  const ask = (more: object) => openSession($, { v: 1, type: 'session.new', requestId: crypto.randomUUID(), path: 'D:\\Work\\shop', ...more })
  expect('sessionId' in (await ask({ model: 'opus', effort: 'high', permissionMode: 'plan' }))!).toBe(true)
  const launch = runs.find(r => r.argv[0]!.endsWith('powershell.exe') && r.env?.AFAR_LAUNCH_SESSION)!
  expect(launch.env!.AFAR_LAUNCH_FLAGS).toBe('--model opus --effort high --permission-mode plan')
  expect(launch.argv[4]).toContain("if ($flags) { $arguments += @($flags -split ' ') }")
  // Bypass permissions never accepted on this computer, or a model it no longer offers, starts nothing.
  runs.length = 0
  expect(await ask({ permissionMode: 'bypassPermissions' })).toEqual({ reason: 'bad-setting' })
  expect(await ask({ model: 'haiku' })).toEqual({ reason: 'bad-setting' })
  expect(runs.some(r => r.env?.AFAR_LAUNCH_SESSION)).toBe(false)
})

test('a windowless home start honors the same plugin settings as any terminal start', async () => {
  const runs: Run[] = []
  const $ = windows({}, {}, [HOME], runs)
  Object.assign($, { plugin: { root: HOME + '\\.claude\\plugins\\cache\\afar\\afar\\0.9.0' } })
  const read = $.fs.read.bind($.fs)
  const ask = () => openSession($, { v: 1, type: 'session.new', requestId: crypto.randomUUID(), path: HOME, trust: true })
  expect('sessionId' in (await ask())!).toBe(true)
  expect(runs.find(r => r.env?.AFAR_LAUNCH_ARGS)?.env?.AFAR_LAUNCH_ARGS).toContain('--settings')
  Object.assign($.fs, { read: async (path: string) => path === HOME + '\\.claude\\settings.local.json'
    ? JSON.stringify({ enabledPlugins: { 'afar@afar': false } }) : read(path) })
  runs.length = 0
  expect(await ask()).toEqual({ reason: 'afar-off' })
  expect(runs.some(r => r.env?.AFAR_LAUNCH_ARGS)).toBe(false)
})

test('Afar installed for another project only is turned on for the new session alone; a folder that turns it off is refused', async () => {
  const runs: Run[] = []
  const $ = windows({ 'D:\\Work\\shop': true }, {}, ['D:\\Work\\shop', 'D:\\Work'], runs)
  const files: Record<string, string> = {}
  const read = $.fs.read.bind($.fs)
  Object.assign($, { plugin: { root: HOME + '\\.claude\\plugins\\cache\\afar\\afar\\0.9.0' } })
  Object.assign($.fs, { read: async (path: string) => files[path] ?? read(path) })
  const ask = () => openSession($, { v: 1, type: 'session.new', requestId: crypto.randomUUID(), path: 'D:\\Work\\shop' })
  const flags = async () => {
    runs.length = 0
    expect('sessionId' in (await ask())!).toBe(true)
    return runs.find(r => r.argv[0]!.endsWith('powershell.exe') && r.env?.AFAR_LAUNCH_SESSION)!.env!.AFAR_LAUNCH_FLAGS
  }
  // Nothing turns it on there: the session gets it for itself, in one word Windows' split keeps whole.
  expect(await flags()).toBe('--settings {"enabledPlugins":{"afar@afar":true}}')
  // On for every folder in the person's own settings: nothing to add.
  files[HOME + '\\.claude\\settings.json'] = JSON.stringify({ enabledPlugins: { 'afar@afar': true } })
  expect(await flags()).toBeUndefined()
  // Off in that folder: the phone's start does not overrule it, nor starts a session the phone could never reach.
  delete files[HOME + '\\.claude\\settings.json']
  files['D:\\Work\\shop\\.claude\\settings.local.json'] = JSON.stringify({ enabledPlugins: { 'afar@afar': false } })
  runs.length = 0
  expect(await ask()).toEqual({ reason: 'afar-off' })
  expect(runs.some(r => r.env?.AFAR_LAUNCH_SESSION)).toBe(false)
})

test('a child-folder start enables the Afar loaded directly from a registered directory marketplace', async () => {
  const runs: Run[] = []
  const child = 'D:\\Work\\shop\\child'
  const $ = windows({ [child]: true }, {}, [child], runs)
  const market = 'D:\\Tools\\market'
  const root = market + '\\packages\\afar'
  Object.assign($, { plugin: { name: 'afar', root } })
  const files: Record<string, string> = {
    [HOME + '\\.claude\\plugins\\known_marketplaces.json']: JSON.stringify({
      team: { source: { source: 'directory', path: market }, installLocation: market },
    }),
    [market + '\\.claude-plugin\\marketplace.json']: JSON.stringify({
      name: 'team', plugins: [{ name: 'afar', source: './packages/afar' }],
    }),
  }
  const read = $.fs.read.bind($.fs)
  Object.assign($.fs, { read: async (path: string) => files[path] ?? read(path) })
  const ask = () => openSession($, { v: 1, type: 'session.new', requestId: crypto.randomUUID(), path: child })
  expect('sessionId' in (await ask())!).toBe(true)
  expect(runs.find(r => r.env?.AFAR_LAUNCH_SESSION)?.env?.AFAR_LAUNCH_FLAGS).toBe('--settings {"enabledPlugins":{"afar@team":true}}')
  runs.length = 0
  files[child + '\\.claude\\settings.local.json'] = JSON.stringify({ enabledPlugins: { 'afar@team': false } })
  expect(await ask()).toEqual({ reason: 'afar-off' })
  expect(runs.some(r => r.env?.AFAR_LAUNCH_SESSION)).toBe(false)
  delete files[child + '\\.claude\\settings.local.json']
  files[HOME + '\\.claude\\settings.json'] = JSON.stringify({ enabledPlugins: { 'afar@team': false } })
  expect(await ask()).toEqual({ reason: 'afar-off' })
  expect(runs.some(r => r.env?.AFAR_LAUNCH_SESSION)).toBe(false)
  // A checkout beside the declared source is not that marketplace plugin, even with the same manifest name.
  Object.assign($, { plugin: { name: 'afar', root: root + '-dev' } })
  await ask()
  expect(runs.some(r => r.env?.AFAR_LAUNCH_FLAGS?.includes('afar@team'))).toBe(false)
})

test('a prompt never passes through an npm .cmd wrapper: the Claude Code executable it wraps starts instead', async () => {
  const shim = 'C:\\Users\\me\\AppData\\Roaming\\npm\\claude.cmd'
  const exe = 'C:\\Users\\me\\AppData\\Roaming\\npm\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe'
  const at = (files: string[]) => ({ fs: { stat: async (path: string) => {
    if (files.includes(path)) return { kind: 'file', size: 1, mtimeMs: 0, isLink: false }
    throw Error('ENOENT')
  } } } as unknown as EngineInterface)
  expect(await windowsProgram(at([exe]), shim, true)).toBe(exe)
  expect(await windowsProgram(at([]), shim, true)).toBeUndefined()
  // Without a prompt the wrapper starts as before; an executable needs no help.
  expect(await windowsProgram(at([]), shim, false)).toBe(shim)
  expect(await windowsProgram(at([]), 'C:\\Users\\me\\.local\\bin\\claude.exe', true)).toBe('C:\\Users\\me\\.local\\bin\\claude.exe')
})

test('on tmux, a desktop terminal and macOS the prompt travels in a private file read into a variable', async () => {
  const id = '0f0e0d0c-0000-4000-8000-000000000002'
  const prompt = 'it\'s "$HOME" `x` 100%\nnext'
  const file = '/tmp/me/afar-prompt-' + id
  const posix = (uname: string, env: Record<string, string>, failing = false) => {
    const runs: Run[] = []
    const written: Record<string, string> = {}
    const $ = {
      env: { get: async (name: string) => ({ TMPDIR: '/tmp/me', HOME: '/home/me', ...env } as Record<string, string>)[name] },
      fs: { write: async (path: string, text: string) => { written[path] = text }, read: async () => { throw Error('ENOENT') } },
      session: { version: async () => ({ version: '2.1.287' }), cwd: async () => '/home/me/code/shop' },
      process: {
        run: async (argv: readonly string[]) => {
          runs.push({ argv })
          if (argv[0] === 'uname') return { exitCode: 0, stdout: uname + '\n', stderr: '' }
          if (argv[2] === 'command -v claude') return { exitCode: 0, stdout: '/usr/bin/claude\n', stderr: '' }
          if (argv[2] === 'command -v tmux >/dev/null') return { exitCode: env.TMUX ? 0 : 1, stdout: '', stderr: '' }
          const isLaunch = argv.includes('open') || argv.some(a => typeof a === 'string' && (a.includes('exec tmux') || a.includes('nohup')))
          return { exitCode: failing && isLaunch ? 1 : 0, stdout: '', stderr: '' }
        },
      },
    } as unknown as EngineInterface
    return { $, runs, written }
  }
  const tmux = posix('Linux', { TMUX: '/tmp/t,1,0' })
  expect(await openTerminal(tmux.$, '/home/me/code/shop', id, undefined, { prompt })).toBe('opened')
  // Found once per process: an earlier test in this file may have found it first.
  const claude = (await claudeCommand(tmux.$))!
  expect(tmux.runs.find(r => r.argv[2] === POSIX_PROMPT_FILE)!.argv).toEqual(['sh', '-c', POSIX_PROMPT_FILE, 'sh', file, prompt])
  const command = tmux.runs.at(-1)!.argv.at(-1)!
  expect(command.startsWith(`afar_prompt=$(cat -- '${file}'); rm -f -- '${file}'; cd -- `)).toBe(true)
  expect(command.endsWith(' --session-id ' + id + ' "$afar_prompt"')).toBe(true)
  expect(command.includes('HOME')).toBe(false)

  const window = posix('Linux', { DISPLAY: ':0' })
  expect(await openTerminal(window.$, '/home/me/code/shop', id, undefined, { prompt })).toBe('opened')
  const argv = window.runs.at(-1)!.argv
  expect(argv.slice(argv.indexOf('x-terminal-emulator') + 1)).toEqual(['sh', '-c', POSIX_PROMPTED, 'sh', file, claude, '--session-id', id])

  const mac = posix('Darwin', {})
  expect(await openTerminal(mac.$, '/Users/me/code/shop', id, undefined, { prompt })).toBe('opened')
  const script = mac.written['/tmp/me/afar-' + id + '.command']!
  expect(script.split('\n').slice(1, 4)).toEqual(['rm -f -- "$0"', `afar_prompt=$(cat -- '${file}'); rm -f -- '${file}';`,
    "cd -- '/Users/me/code/shop' || exit 1"])
  expect(script).toContain(`exec ${quote(claude)} --session-id ${id} "$afar_prompt"\n`)
  expect(script.includes('HOME')).toBe(false)

  // A terminal that never opened leaves no prompt file behind.
  const broken = posix('Linux', { TMUX: '/tmp/t,1,0' }, true)
  expect(await openTerminal(broken.$, '/home/me/code/shop', id, undefined, { prompt })).toBe('failed')
  expect(broken.runs.at(-1)!.argv).toEqual(['rm', '-f', file])
})

test('each project and the home folder say how many conversations Claude Code keeps for them, by any spelling', async () => {
  const $ = windows({ 'D:\\Work\\shop-api': true, 'd:/work/Shop-Api': true, 'D:\\Work\\site': false }, {},
    ['D:\\Work\\shop-api', 'D:\\Work\\site', 'D:\\Work', HOME])
  const entry = (name: string, kind = 'file') => ({ name, kind, size: 1, mtimeMs: NOW - DAY, isLink: false })
  // A subagent's folder beside its transcript, and a file that is no transcript, are no conversations.
  const kept: Record<string, object[]> = {
    'd--work-shop-api': [entry('a.jsonl'), entry('b.jsonl'), entry('b', 'dir'), entry('c.jsonl'), entry('notes.txt')],
    'c--users-me': [entry('h.jsonl')],
  }
  Object.assign($.fs, { list: async (dir: string) => kept[dir.split('\\').at(-1)!.toLowerCase()] ?? [] })
  const list = await projectsList($)
  expect(list.projects.map(p => [p.name, p.sessions])).toEqual([['shop-api', 3], ['site', 0]])
  expect([list.home?.sessions, list.parents?.map(p => p.sessions)]).toEqual([1, [undefined]])
  expect(parseMessage(list)).toEqual({ ok: true, message: list })
})
