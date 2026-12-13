import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Identity } from '../src/contracts/identity'
import { filesList, LIST_MOST } from '../src/files/browse'
import { sendFile, waitWhileBusy } from '../src/files/download'
import { dayFolder, isPlainRelative, numberedName, relativeTo, safeFileName } from '../src/files/paths'
import { FILE_PART_BYTES, isFilePart, receiveFilePart, saveUploads, withFiles } from '../src/files/uploads'
import { createFromBase64Files } from '../src/compat/files'
import { sessionCommands } from '../src/mirror/commands'
import { phoneControls } from '../src/mirror/controls'
import { registry } from '../src/mirror/registry'
import { b64urlDecode, b64urlEncode, type Message } from '../src/vendor/deps.js'
import { localStore } from './mirror-store'
import { SHOT, sentTranscript } from './sent-files-fixture'

const ROOT = 'C:\\proj'
const ID = 'AAAAAAAAAAAAAAAAAAAAAA'
const OTHER = 'BBBBBBBBBBBBBBBBBBBBBB'
const DAY = dayFolder(new Date())
const text = (s: string) => new TextEncoder().encode(s)

function toBase64(bytes: Uint8Array): string {
  return b64urlEncode(bytes).replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64urlEncode(bytes).length % 4)) % 4)
}
const fromBase64 = (base64: string) => b64urlDecode(base64.replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_'))

/** A Windows disk in memory: files, folders and links, a link judged by where it leads. */
function fakeDisk() {
  const files = new Map<string, Uint8Array>()
  const dirs = new Set<string>([ROOT, 'C:\\Temp', 'C:\\outside'])
  const links = new Map<string, string>()
  const parent = (path: string) => path.slice(0, path.lastIndexOf('\\'))
  const resolve = (path: string): string => {
    // Windows opens a path by either separator.
    path = path.replace(/\//g, '\\')
    for (let hops = 0; hops < 10; hops++) {
      const link = [...links.keys()].find(l => path === l || path.startsWith(l + '\\'))
      if (!link) return path
      path = links.get(link)! + path.slice(link.length)
    }
    return path
  }
  const kindOf = (real: string) => files.has(real) ? 'file' : dirs.has(real) ? 'dir' : undefined
  const missing = (path: string) => Error(`stat ${path} failed: ENOENT`)
  const mkdirs = (dir: string) => { for (let d = dir; d.includes('\\'); d = parent(d)) dirs.add(d) }
  const put = (path: string, bytes: Uint8Array) => { mkdirs(parent(path)); files.set(path, bytes) }
  const fs = {
    async read(path: string, options?: { as: 'bytes'; offset?: number; length?: number }) {
      const bytes = files.get(resolve(path))
      if (!bytes) throw missing(path)
      if (!options) return new TextDecoder().decode(bytes)
      const start = options.offset ?? 0
      return { base64: toBase64(bytes.subarray(start, start + (options.length ?? bytes.length))) }
    },
    async write(path: string, data: string | { base64: string }, condition?: { ifVersion: number }) {
      if (condition && files.has(resolve(path))) return { isSet: false, version: 1 }
      put(resolve(path), typeof data === 'string' ? text(data) : fromBase64(data.base64))
      return condition ? { isSet: true, version: 1 } : undefined
    },
    async remove(path: string) { if (!files.delete(resolve(path))) throw missing(path) },
    async exists(path: string) { return kindOf(resolve(path)) !== undefined },
    async list(path: string) {
      const dir = resolve(path)
      if (!dirs.has(dir)) throw missing(path)
      const names = new Set([...files.keys(), ...dirs, ...links.keys()].filter(p => parent(p) === dir).map(p => p.slice(dir.length + 1)))
      return [...names].map(name => {
        const full = dir + '\\' + name
        const isLink = links.has(full)
        const kind = isLink ? 'other' : kindOf(full)!
        return { name, kind, size: kind === 'file' ? files.get(full)!.length : 0, mtimeMs: kind === 'file' ? Date.now() : 0, isLink }
      })
    },
    async stat(path: string, options?: { resolve?: boolean }) {
      const real = resolve(path)
      const kind = kindOf(real)
      if (!kind) throw missing(path)
      return { kind, size: kind === 'file' ? files.get(real)!.length : 0, mtimeMs: 1_700_000_000_000, isLink: links.has(path),
        ...(options?.resolve && { realPath: real }) }
    },
  }
  return { files, dirs, links, put, fs }
}

type Disk = ReturnType<typeof fakeDisk>

function host(disk: Disk, options: { denied?: RegExp; writeDenied?: RegExp; asks?: RegExp; messages?: unknown[]; submitted?: string[]; store?: unknown; home?: string; cwd?: string } = {}) {
  return {
    store: options.store ?? localStore(),
    fs: disk.fs,
    clock: { after: () => ({ cancel() {} }) },
    env: { get: async (name: string) => (name === 'TEMP' ? 'C:\\Temp' : name === 'USERPROFILE' ? options.home : undefined) },
    session: { cwd: async () => options.cwd ?? ROOT, root: async () => ROOT, messages: async () => options.messages ?? [] },
    tool: {
      check: async ({ tool, input }: { tool: string; input: { file_path: string } }) => ({
        decision: (tool === 'Read' ? options.denied : options.writeDenied)?.test(input.file_path) ? 'deny'
          : options.asks?.test(input.file_path) ? 'ask' : 'allow',
      }),
    },
    prompt: { submit: async (args: { text: string }) => { options.submitted?.push(args.text); return { text: args.text } } },
  } as unknown as EngineInterface
}

const ask = (fields: Partial<Extract<Message, { type: 'files.get' }>> = {}): Extract<Message, { type: 'files.get' }> =>
  ({ v: 1, type: 'files.get', sessionId: 'one', requestId: 'r', ...fields })

function project() {
  const disk = fakeDisk()
  disk.put(`${ROOT}\\README.md`, text('# Hello'))
  disk.put(`${ROOT}\\.env`, text('TOKEN=x'))
  disk.put(`${ROOT}\\docs\\brief.md`, text('# Brief'))
  disk.put(`${ROOT}\\docs\\data.csv`, text('a,b\n1,2\n'))
  disk.put(`${ROOT}\\.git\\config`, text('[core]'))
  disk.put(`${ROOT}\\node_modules\\x\\index.js`, text(''))
  disk.put(`${ROOT}\\secrets\\key.txt`, text('k'))
  disk.put('C:\\outside\\private.txt', text('not yours'))
  // A link inside the folder that leads out of it, and one that stays inside.
  disk.links.set(`${ROOT}\\escape`, 'C:\\outside')
  disk.links.set(`${ROOT}\\notes`, `${ROOT}\\docs`)
  return disk
}

test('a path is judged by its spelling first: no root, drive, backslash, dot or dot-dot', () => {
  for (const good of ['', 'a', 'docs/brief.md', '.env', 'a b/c..d']) expect(isPlainRelative(good)).toBe(true)
  for (const bad of ['..', 'docs/../..', '/etc', 'C:/x', 'C:x', 'a\\b', 'a//b', './a', 'a/', 'a\u0000b']) expect(isPlainRelative(bad)).toBe(false)
  expect(relativeTo('C:\\Proj', 'c:\\proj\\Docs\\a.md')).toBe('Docs/a.md')
  expect(relativeTo('C:\\proj', 'C:\\project\\a.md')).toBe(undefined)
  expect(relativeTo('/home/me/p', '/home/me/p')).toBe('')
  expect(relativeTo('/home/me/p', '/home/me/P/a')).toBe(undefined)
})

test('an upload keeps a safe last name, numbered when taken', () => {
  expect(safeFileName('..\\..\\evil.bat')).toBe('evil.bat')
  expect(safeFileName('a<b>:c?.pdf')).toBe('a_b__c_.pdf')
  expect(safeFileName('...')).toBe('file')
  expect(safeFileName('x'.repeat(300) + '.xlsx')?.length).toBe(120)
  expect(safeFileName('x'.repeat(300) + '.xlsx')?.endsWith('.xlsx')).toBe(true)
  expect([numberedName('report.pdf', 1), numberedName('report.pdf', 2), numberedName('README', 3)]).toEqual(['report.pdf', 'report (2).pdf', 'README (3)'])
  expect(dayFolder(new Date(2026, 11, 9, 23, 59))).toBe('2026-12-09')
})

test('a folder lists folders first, hides .git and node_modules unless asked, and leaves out links that lead out', async () => {
  const $ = host(project())
  const root = await filesList($, ask())
  expect(root.entries.map(e => [e.name, e.kind])).toEqual([
    ['docs', 'folder'], ['notes', 'folder'], ['secrets', 'folder'], ['.env', 'file'], ['README.md', 'file'],
  ])
  expect(root.entries.find(e => e.name === 'README.md')?.size).toBe(7)
  const all = await filesList($, ask({ showHidden: true }))
  expect(all.entries.filter(e => e.isHidden).map(e => e.name)).toEqual(['.git', 'node_modules'])
  // Through the link that stays inside, the same files.
  expect((await filesList($, ask({ path: 'notes' }))).entries.map(e => e.path)).toEqual(['notes/brief.md', 'notes/data.csv'])
})

test('nothing outside the folder is listed or sent: dot-dot, a link out, a link out further down', async () => {
  const $ = host(project())
  for (const path of ['..', 'escape', 'escape/..', 'C:/outside', 'docs/../../outside']) {
    const list = await filesList($, ask({ path }))
    expect([path, list.entries.length, list.reason]).toEqual([path, 0, 'outside'])
  }
  const out: Message[] = []
  for (const path of ['escape/private.txt', '../outside/private.txt']) {
    await sendFile($, { v: 1, type: 'file.get', sessionId: 'one', fileId: ID, path }, m => out.push(m))
  }
  expect(out.map(m => m.type === 'file.refused' && m.reason)).toEqual(['outside', 'outside'])
  expect((await filesList($, ask({ path: 'missing' }))).reason).toBe('missing')
})

test("Claude Code's Read deny rules hide a file and a folder's contents, and refuse sending them", async () => {
  const $ = host(project(), { denied: /(\\\.env|\\secrets(\\.*)?)$/ })
  const root = await filesList($, ask())
  expect(root.entries.map(e => e.name)).toEqual(['docs', 'notes', 'README.md'])
  expect((await filesList($, ask({ path: 'secrets' }))).reason).toBe('denied')
  const out: Message[] = []
  await sendFile($, { v: 1, type: 'file.get', sessionId: 'one', fileId: ID, path: '.env' }, m => out.push(m))
  expect(out).toEqual([{ v: 1, type: 'file.refused', sessionId: 'one', fileId: ID, reason: 'denied' }])
  // A search does not look inside a refused folder either.
  expect((await filesList($, ask({ query: 'key' }))).entries).toEqual([])
  // A check that fails refuses too.
  const broken = { ...host(project()), tool: { check: async () => { throw Error('no') } } } as unknown as EngineInterface
  expect((await filesList(broken, ask())).entries).toEqual([])
})

test('files Claude changed in the session are marked, and the folders that hold them', async () => {
  const messages = [{ role: 'assistant', content: [
    { type: 'tool_use', name: 'Edit', input: { file_path: `${ROOT}\\docs\\brief.md` } },
    { type: 'tool_use', name: 'Write', input: { file_path: 'C:\\outside\\private.txt' } },
    { type: 'tool_use', name: 'Read', input: { file_path: `${ROOT}\\README.md` } },
  ] }]
  const $ = host(project(), { messages })
  const root = await filesList($, ask())
  expect(root.changed).toEqual(['docs/brief.md'])
  expect(root.entries.filter(e => e.isChanged).map(e => e.path)).toEqual(['docs'])
  expect((await filesList($, ask({ path: 'docs' }))).entries.filter(e => e.isChanged).map(e => e.path)).toEqual(['docs/brief.md'])
})

test('a search finds names anywhere, nearest first, skipping hidden folders unless asked', async () => {
  const $ = host(project())
  expect((await filesList($, ask({ query: 'BRIEF' }))).entries.map(e => e.path)).toEqual(['docs/brief.md'])
  expect((await filesList($, ask({ query: 'config' }))).entries).toEqual([])
  expect((await filesList($, ask({ query: 'config', showHidden: true }))).entries.map(e => e.path)).toEqual(['.git/config'])
})

test('a large folder is cut at the most a list shows, and says so', async () => {
  const disk = fakeDisk()
  for (let i = 0; i < LIST_MOST + 3; i++) disk.put(`${ROOT}\\big\\f${i}.txt`, text(''))
  const list = await filesList(host(disk), ask({ path: 'big' }))
  expect([list.entries.length, list.truncated, list.entries[2]?.name]).toEqual([LIST_MOST, true, 'f2.txt'])
})

test('a file goes in parts of the photo size, the last short; an empty one as one empty part; a large one not at all', async () => {
  const disk = project()
  const bytes = new Uint8Array(FILE_PART_BYTES + 10).map((_, i) => i % 251)
  disk.put(`${ROOT}\\docs\\big.pdf`, bytes)
  disk.put(`${ROOT}\\empty.txt`, new Uint8Array())
  disk.put(`${ROOT}\\huge.bin`, new Uint8Array(25_000_001))
  const $ = host(disk)
  const get = async (path: string) => {
    const out: Message[] = []
    await sendFile($, { v: 1, type: 'file.get', sessionId: 'one', fileId: ID, path }, m => out.push(m))
    return out
  }
  const parts = await get('docs/big.pdf') as Extract<Message, { type: 'file.chunk' }>[]
  expect(parts.map(p => [p.index, p.total])).toEqual([[0, 2], [1, 2]])
  const joined = new Uint8Array([...b64urlDecode(parts[0]!.data), ...b64urlDecode(parts[1]!.data)])
  expect(joined).toEqual(bytes)
  expect(await get('empty.txt')).toEqual([{ v: 1, type: 'file.chunk', sessionId: 'one', fileId: ID, index: 0, total: 1, data: '' }])
  expect((await get('huge.bin')).map(m => m.type === 'file.refused' && m.reason)).toEqual(['too-large'])
  expect((await get('docs')).map(m => m.type === 'file.refused' && m.reason)).toEqual(['missing'])
})

/** A file's bytes as the phone sends them. */
function uploadParts(fileId: string, bytes: Uint8Array): Extract<Message, { type: 'file.chunk' }>[] {
  const total = Math.max(1, Math.ceil(bytes.length / FILE_PART_BYTES))
  return Array.from({ length: total }, (_, index) => ({
    v: 1, type: 'file.chunk', sessionId: 'one', fileId, index, total,
    data: b64urlEncode(bytes.subarray(index * FILE_PART_BYTES, (index + 1) * FILE_PART_BYTES)),
  }))
}

test('parts that could not be one of a file are dropped', () => {
  const [first] = uploadParts(ID, new Uint8Array(FILE_PART_BYTES * 2))
  expect(isFilePart(first!)).toBe(true)
  expect(isFilePart({ ...first!, fileId: '../../evil' })).toBe(false)
  expect(isFilePart({ ...first!, total: 262, index: 0 })).toBe(false)
  expect(isFilePart({ ...first!, data: first!.data.slice(4) })).toBe(false)
  expect(isFilePart({ ...first!, index: 1, total: 2, data: '' })).toBe(false)
  expect(isFilePart({ ...first!, index: 0, total: 1, data: '' })).toBe(true)
})

test("a prompt's files are saved under uploads and the day, never over a file already there", async () => {
  const disk = project()
  const $ = host(disk)
  const pdf = new Uint8Array(FILE_PART_BYTES * 2 + 5).map((_, i) => (i * 7) % 256)
  pdf.set(text('%PDF-1.7'))
  const csv = text('name,qty\npen,2\n')
  for (const part of [...uploadParts(ID, pdf), ...uploadParts(OTHER, csv)].reverse()) await receiveFilePart($, part)
  disk.put(`${ROOT}\\uploads\\${DAY}\\brief.pdf`, text('kept'))
  const saved = await saveUploads($, [{ fileId: ID, name: 'brief.pdf', size: pdf.length }, { fileId: OTHER, name: '../stock.csv', size: csv.length }])
  expect(saved).toEqual([`${ROOT}\\uploads\\${DAY}\\brief (2).pdf`, `${ROOT}\\uploads\\${DAY}\\stock.csv`])
  expect(disk.files.get(`${ROOT}\\uploads\\${DAY}\\brief.pdf`)).toEqual(text('kept'))
  expect(disk.files.get(`${ROOT}\\uploads\\${DAY}\\brief (2).pdf`)).toEqual(pdf)
  expect(disk.files.get(`${ROOT}\\uploads\\${DAY}\\stock.csv`)).toEqual(csv)
  // The parts are gone once saved: the same files again count as not arrived.
  expect([...disk.files.keys()].filter(p => p.startsWith('C:\\Temp'))).toEqual([])
  expect(await saveUploads($, [{ fileId: OTHER, name: 'stock.csv', size: csv.length }])).toBe('file-missing')
  expect(withFiles('Compare these', saved as string[])).toBe(
    `Compare these\n\n[Attached file: ${ROOT}\\uploads\\${DAY}\\brief (2).pdf]\n[Attached file: ${ROOT}\\uploads\\${DAY}\\stock.csv]`)
})

test('a missing part, a size that does not match, a limit passed, a deny rule or an uploads link out saves nothing', async () => {
  const disk = project()
  const store = localStore()
  const $ = host(disk, { store })
  const bytes = new Uint8Array(FILE_PART_BYTES + 1)
  const [first, second] = uploadParts(ID, bytes)
  await receiveFilePart($, first!)
  expect(await saveUploads($, [{ fileId: ID, name: 'a.bin', size: bytes.length }])).toBe('file-missing')
  await receiveFilePart($, second!)
  expect(await saveUploads($, [{ fileId: ID, name: 'a.bin', size: bytes.length + 1 }])).toBe('file-missing')
  expect(await saveUploads($, [{ fileId: ID, name: 'a.bin', size: 25_000_001 }])).toBe('file-missing')
  expect(await saveUploads($, Array.from({ length: 5 }, () => ({ fileId: ID, name: 'a.bin', size: 24_000_000 })))).toBe('file-missing')
  disk.links.set(`${ROOT}\\uploads`, 'C:\\outside')
  expect(await saveUploads($, [{ fileId: ID, name: 'a.bin', size: bytes.length }])).toBe('file-not-saved')
  // A rule that keeps Claude from writing there does not stop the person's own file.
  disk.links.delete(`${ROOT}\\uploads`)
  const kept = await saveUploads(host(disk, { writeDenied: /uploads/, store }), [{ fileId: ID, name: 'a.bin', size: bytes.length }])
  expect(Array.isArray(kept) && kept.length).toBe(1)
  expect([...disk.files.keys()].some(p => p.startsWith('C:\\outside\\') && !p.endsWith('private.txt'))).toBe(false)
})

test('a prompt with files names each saved path after the words; one not arrived refuses the prompt', async () => {
  const disk = project()
  const submitted: string[] = []
  const $ = host(disk, { submitted })
  const out: Message[] = []
  const summary = { sessionId: 'one', title: '', status: 'idle' }
  const identity = { devices: async () => [{ deviceId: 'phone', ticketId: 'pair' }] } as unknown as Identity
  const commands = sessionCommands($, identity, 'owner', {
    summary: () => summary, turn: () => undefined, ended: () => false, active() {}, ping() {}, answer() {},
    send: message => { out.push(message) }, controls: phoneControls($), mode: () => 'default', setMode() {}, expireIfIdle: async () => false,
  })
  await registry($).write('owner', summary, Date.now(), true)
  const receive = async (m: Message) => {
    await commands.receive('phone', m, 'pair')
    for (let i = 0; i < 20; i++) await Promise.resolve()
  }
  const notes = text('# Notes')
  for (const part of uploadParts(ID, notes)) await receive(part)
  await receive({ v: 1, type: 'prompt.send', sessionId: 'one', promptId: 'p1', text: '', files: [{ fileId: ID, name: 'notes.md', size: notes.length }] })
  await receive({ v: 1, type: 'prompt.send', sessionId: 'one', promptId: 'p2', text: 'and this', files: [{ fileId: OTHER, name: 'x.md', size: 3 }] })
  expect(submitted).toEqual([`[Attached file: ${ROOT}\\uploads\\${DAY}\\notes.md]`])
  expect(out.map(m => m.type === 'prompt.failed' ? [m.promptId, m.reason] : m.type)).toEqual(['prompt.queued', ['p2', 'file-missing']])

  // The panel's asks are answered by the session's own process.
  await receive({ v: 1, type: 'files.get', sessionId: 'one', requestId: 'r1', path: 'uploads/' + DAY })
  for (let i = 0; i < 400; i++) await Promise.resolve()
  const listed = out.find(m => m.type === 'files.list')
  expect(listed?.type === 'files.list' && listed.entries.map(e => e.name)).toEqual(['notes.md'])
})

test("only what Claude Code allows outright is sent: an ask rule refuses, with why; an upload is saved whatever the rules say", async () => {
  const disk = project()
  const store = localStore()
  const $ = host(disk, { asks: /(\\\.env|\\secrets|\\uploads\\.*)$/, store })
  const out: Message[] = []
  await sendFile($, { v: 1, type: 'file.get', sessionId: 'one', fileId: ID, path: '.env' }, m => out.push(m))
  expect(out).toEqual([{ v: 1, type: 'file.refused', sessionId: 'one', fileId: ID, reason: 'asks' }])
  // Its name still shows; a folder Claude Code would ask about is not opened.
  expect((await filesList($, ask())).entries.map(e => e.name)).toContain('.env')
  expect((await filesList($, ask({ path: 'secrets' }))).reason).toBe('asks')
  const csv = text('a,b\n')
  for (const part of uploadParts(ID, csv)) await receiveFilePart($, part)
  // Default and Auto answer ask for a new file: the person sent it, so it is saved in the uploads folder.
  const saved = await saveUploads($, [{ fileId: ID, name: 'a.csv', size: csv.length }], new Date(2026, 0, 2))
  expect(Array.isArray(saved) && saved.map(path => path.endsWith('a.csv'))).toEqual([true])
})

test("in the home folder an upload goes to Afar's own folder, never the person's uploads", async () => {
  const disk = project()
  const $ = host(disk, { home: ROOT, store: localStore() })
  const csv = text('a,b\n')
  for (const part of uploadParts(ID, csv)) await receiveFilePart($, part)
  const saved = await saveUploads($, [{ fileId: ID, name: 'a.csv', size: csv.length }], new Date(2026, 0, 2))
  expect(Array.isArray(saved) && saved.map(path => path.startsWith(`${ROOT}\\.afar-uploads\\`))).toEqual([true])
})

test('keys, tokens, browser profiles and keychains are never listed, found, named as changed or sent, whatever the rules say', async () => {
  const disk = fakeDisk()
  const secrets = ['.ssh\\id_ed25519', '.ssh\\config', '.aws\\credentials', '.docker\\config.json', '.kube\\config',
    '.config\\gcloud\\adc.json', '.claude\\.credentials.json', '.netrc', '.git-credentials', '.pgpass', 'certs\\server.PEM',
    'certs\\api.key', 'vault.kdbx', 'id_rsa', 'AppData\\Local\\Google\\Chrome\\User Data\\Default\\Cookies',
    'AppData\\Roaming\\Microsoft\\Credentials\\x']
  for (const path of secrets) disk.put(`${ROOT}\\${path}`, text('secret'))
  disk.put(`${ROOT}\\.env`, text('TOKEN=x'))
  disk.put(`${ROOT}\\notes.md`, text('# notes'))
  const messages = [{ role: 'assistant', content: [
    { type: 'tool_use', name: 'Write', input: { file_path: `${ROOT}\\.netrc` } },
    { type: 'tool_use', name: 'Write', input: { file_path: `${ROOT}\\.env` } },
    { type: 'tool_use', name: 'Edit', input: { file_path: `${ROOT}\\notes.md` } },
  ] }]
  // The session runs in the home folder; the rules allow everything but .env.
  const $ = host(disk, { home: ROOT, messages, denied: /\\\.env$/ })
  const root = await filesList($, ask({ showHidden: true }))
  expect(root.entries.map(e => e.name)).toEqual(['.claude', '.config', '.docker', 'AppData', 'certs', 'notes.md'])
  expect(root.changed).toEqual(['notes.md'])
  expect((await filesList($, ask({ path: 'certs' }))).entries).toEqual([])
  expect((await filesList($, ask({ query: 'config', showHidden: true }))).entries.map(e => e.path)).toEqual(['.config'])
  for (const query of ['id_', 'adc', 'cookies', 'credentials', 'kdbx', 'pem', 'netrc']) {
    expect([query, (await filesList($, ask({ query, showHidden: true }))).entries.map(e => e.path)]).toEqual([query, []])
  }
  for (const path of secrets.map(p => p.replace(/\\/g, '/'))) {
    const out: Message[] = []
    await sendFile($, { v: 1, type: 'file.get', sessionId: 'one', fileId: ID, path }, m => out.push(m))
    expect([path, out.map(m => m.type === 'file.refused' ? m.reason : m.type)]).toEqual([path, ['denied']])
  }
  // .env is the person's rules' to decide: allowed, it is listed.
  expect((await filesList(host(disk, { home: ROOT }), ask())).entries.map(e => e.name)).toContain('.env')
})

test('in the home folder dot folders show and are searched only when asked, and the panel is told it is home', async () => {
  const disk = fakeDisk()
  for (const path of ['.vscode\\settings.json', '.cache\\big.bin', 'Documents\\plan.md', '.bashrc']) disk.put(`${ROOT}\\${path}`, text('x'))
  const $ = host(disk, { home: ROOT })
  const home = await filesList($, ask())
  expect([home.entries.map(e => e.name), home.isHome]).toEqual([['Documents', '.bashrc'], true])
  expect((await filesList($, ask({ showHidden: true }))).entries.map(e => e.name)).toEqual(['.cache', '.vscode', 'Documents', '.bashrc'])
  expect((await filesList($, ask({ query: 'settings' }))).entries).toEqual([])
  expect((await filesList($, ask({ query: 'settings', showHidden: true }))).entries.map(e => e.path)).toEqual(['.vscode/settings.json'])
  // A project folder elsewhere shows its dot folders as before.
  const project = await filesList(host(disk, { home: 'C:\\Users\\someone' }), ask())
  expect([project.entries.map(e => e.name).includes('.vscode'), project.isHome]).toEqual([true, undefined])
})

test('each file a device opens leaves a line on the computer naming the device, the reads of a minute in one line', async () => {
  const disk = project()
  const lines: string[] = []
  const timers: (() => void)[] = []
  const base = host(disk) as unknown as { session: object }
  const $ = { ...base,
    session: { ...base.session, append: async ({ message }: { message: { content: { text: string }[] } }) => { lines.push(message.content[0]!.text) } },
    clock: { after: (_ms: number, run: () => void) => { timers.push(run) } } } as unknown as EngineInterface
  const summary = { sessionId: 'one', title: '', status: 'idle' }
  const identity = { devices: async () => [{ deviceId: 'phone', ticketId: 'pair', label: 'Pixel 9 · Chrome' }] } as unknown as Identity
  const commands = sessionCommands($, identity, 'owner', {
    summary: () => summary, turn: () => undefined, ended: () => false, active() {}, ping() {}, answer() {},
    send() {}, controls: phoneControls($), mode: () => 'default', setMode() {}, expireIfIdle: async () => false,
  })
  await registry($).write('owner', summary, Date.now(), true)
  const get = async (path: string) => {
    await commands.receive('phone', { v: 1, type: 'file.get', sessionId: 'one', fileId: ID, path }, 'pair')
    for (let i = 0; i < 400; i++) await Promise.resolve()
  }
  await get('README.md')
  await get('docs/brief.md')
  await get('docs/data.csv')
  await get('escape/private.txt')
  expect(lines).toEqual(['afar: Pixel 9 opened README.md'])
  timers.shift()!()
  for (let i = 0; i < 20; i++) await Promise.resolve()
  expect(lines).toEqual(['afar: Pixel 9 opened README.md', 'afar: Pixel 9 opened 2 files: docs/brief.md, docs/data.csv'])
})

test("the panel shows the session's project root, wherever a shell cd took the working folder", async () => {
  const $ = host(project(), { cwd: `${ROOT}\docs` })
  expect((await filesList($, ask())).entries.map(e => e.name)).toContain('README.md')
  const out: Message[] = []
  await sendFile($, { v: 1, type: 'file.get', sessionId: 'one', fileId: ID, path: 'docs/brief.md' }, m => out.push(m))
  expect(out.map(m => m.type)).toEqual(['file.chunk'])
})

test('a file that changes between the ranges read stops with why, so no part of another file goes', async () => {
  const disk = project()
  disk.put(`${ROOT}\\docs\\big.pdf`, new Uint8Array(FILE_PART_BYTES * 3))
  const base = host(disk) as unknown as { fs: typeof disk.fs }
  let reads = 0
  const fs = { ...base.fs, read: async (path: string, options?: { as: 'bytes'; offset?: number; length?: number }) => {
    const answer = await base.fs.read(path, options)
    // Swapped after the first range: another file, of another size, under the same name.
    if (++reads === 1) disk.put(`${ROOT}\\docs\\big.pdf`, new Uint8Array(10))
    return answer
  } }
  const out: Message[] = []
  await sendFile({ ...base, fs } as unknown as EngineInterface, { v: 1, type: 'file.get', sessionId: 'one', fileId: ID, path: 'docs/big.pdf' }, m => out.push(m))
  expect(out.map(m => m.type === 'file.refused' ? m.reason : m.type)).toEqual(['changed'])
})

test('an upload is created and written through one exclusive handle, and one led out of the project by a swapped folder goes again', async () => {
  const disk = project()
  const store = localStore()
  const base = host(disk, { store }) as unknown as { fs: typeof disk.fs }
  // The uploads folder becomes a link out of the project between the folder checks and the write.
  const $ = { ...base, fs: { ...base.fs, list: async (path: string, ...rest: unknown[]) => {
    if (path === `${ROOT}\\uploads`) disk.links.set(`${ROOT}\\uploads`, 'C:\\outside')
    return (base.fs.list as (...a: unknown[]) => Promise<unknown>)(path, ...rest)
  } } } as unknown as EngineInterface
  const csv = text('a,b\n')
  for (const part of uploadParts(ID, csv)) await receiveFilePart($, part)
  expect(await saveUploads($, [{ fileId: ID, name: 'a.csv', size: csv.length }])).toBe('file-not-saved')
  expect([...disk.files.keys()].filter(p => p.startsWith('C:\\outside\\'))).toEqual(['C:\\outside\\private.txt'])

  // Past 4 MiB the OS writes it: the shell opens the file once, exclusively, and writes through that descriptor.
  const scripts: string[] = []
  const posix = { ...host(fakeDisk(), { store: localStore() }), env: { get: async (name: string) => (name === 'TEMP' ? '/tmp' : undefined) },
    process: { run: async (argv: string[]) => { scripts.push(argv[2]!); return { exitCode: 0, stdout: '', stderr: '' } } } } as unknown as EngineInterface
  await createFromBase64Files(posix, '/tmp/afar-x/uploads/' + ID + '.', 50, '/p/uploads/a.bin', 4_800_000)
  const join = scripts.at(-1)!
  expect(join).toContain('set -C; exec 3>"$to"')
  expect(join.match(/> "\$to"|-out "\$to"|-o "\$to"/g)).toEqual(null)
})

test('a device gets two files at once, a third is refused as busy; a busy relay pauses a download', async () => {
  const disk = project()
  let release: () => void = () => {}
  const gate = new Promise<void>(resolve => { release = resolve })
  const base = host(disk) as unknown as { fs: typeof disk.fs }
  const fs = { ...base.fs, read: async (path: string, options?: { as: 'bytes'; offset?: number; length?: number }) => {
    await gate
    return base.fs.read(path, options)
  } }
  const $ = { ...base, fs } as unknown as EngineInterface
  const out: Message[] = []
  const summary = { sessionId: 'one', title: '', status: 'idle' }
  const identity = { devices: async () => [{ deviceId: 'phone', ticketId: 'pair', label: 'Pixel' }] } as unknown as Identity
  const commands = sessionCommands($, identity, 'owner', {
    summary: () => summary, turn: () => undefined, ended: () => false, active() {}, ping() {}, answer() {},
    send: m => { out.push(m) }, controls: phoneControls($), mode: () => 'default', setMode() {}, expireIfIdle: async () => false,
  })
  await registry($).write('owner', summary, Date.now(), true)
  for (const fileId of [ID, OTHER, 'CCCCCCCCCCCCCCCCCCCCCC']) {
    await commands.receive('phone', { v: 1, type: 'file.get', sessionId: 'one', fileId, path: 'README.md' }, 'pair')
  }
  for (let i = 0; i < 400; i++) await Promise.resolve()
  expect(out.map(m => m.type === 'file.refused' ? [m.fileId[0], m.reason] : m.type)).toEqual([['C', 'busy']])
  release()
  for (let i = 0; i < 400; i++) await Promise.resolve()
  expect(out.filter(m => m.type === 'file.chunk').length).toBe(2)

  // While the relay is busy the next part waits, looking again every few seconds, and gives up after a while.
  const slept: number[] = []
  let busy = 3
  expect(await waitWhileBusy(async () => busy-- > 0, async ms => { slept.push(ms) })).toBe(true)
  expect(slept).toEqual([5000, 5000, 5000])
  expect(await waitWhileBusy(async () => true, async () => {}, 20_000)).toBe(false)
  const refused: Message[] = []
  await sendFile(host(project()), { v: 1, type: 'file.get', sessionId: 'one', fileId: ID, path: 'README.md' }, m => refused.push(m), async () => false)
  expect(refused.map(m => m.type === 'file.refused' && m.reason)).toEqual(['busy'])
})

test("a project's uploads folder holds at most its cap; a prompt past it is refused", async () => {
  const disk = project()
  disk.put(`${ROOT}\\uploads\\2026-01-02\\old.bin`, new Uint8Array(900))
  const $ = host(disk)
  const csv = text('a,b\n')
  for (const part of uploadParts(ID, csv)) await receiveFilePart($, part)
  expect(await saveUploads($, [{ fileId: ID, name: 'a.csv', size: csv.length }], new Date(), 902)).toBe('uploads-full')
  expect(await saveUploads($, [{ fileId: ID, name: 'a.csv', size: csv.length }], new Date(), 904)).toEqual([`${ROOT}\\uploads\\${DAY}\\a.csv`])
})

test('an upload name with a control, a reversing mark or a Windows device name is refused, and saves nothing', async () => {
  for (const name of ['COM¹.txt', 'com²', 'LPT³.log', 'CONIN$', 'conout$.txt', 'CON.txt', 'con .txt', 'nul.tar.gz', 'AUX', 'prn.',
    'a\u202Egpj.exe', 'a\u2066b.pdf', 'a\u0085b', 'tab\there', 'bell\u0007.txt', 'del\u007f.txt']) {
    expect([name, safeFileName(name)]).toEqual([name, undefined])
  }
  expect([safeFileName('  '), safeFileName('console.log'), safeFileName('com10.txt'), safeFileName('auxiliary.md'), safeFileName('Bản kế hoạch.docx')])
    .toEqual(['file', 'console.log', 'com10.txt', 'auxiliary.md', 'Bản kế hoạch.docx'])
  const disk = project()
  const $ = host(disk)
  const csv = text('a,b\n')
  for (const part of uploadParts(ID, csv)) await receiveFilePart($, part)
  expect(await saveUploads($, [{ fileId: ID, name: 'invoice\u202Efdp.exe', size: csv.length }])).toBe('file-name')
  expect([...disk.files.keys()].some(p => p.startsWith(`${ROOT}\\uploads`))).toBe(false)
})

/** A transcript's API form in which Claude delivered these files with SendUserFile. */
const sending = (...files: string[]) => [
  { role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_x', name: 'SendUserFile', input: { files, status: 'normal', display: 'render' } }] },
  { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_x', content: `${files.length} files delivered to user.` }] },
]

/** What a phone gets for `path`: the file's text, or why it was refused. */
async function fetched($: EngineInterface, path: string): Promise<string> {
  const out: Message[] = []
  await sendFile($, { v: 1, type: 'file.get', sessionId: 'one', fileId: ID, path }, m => out.push(m))
  const [first] = out
  return first?.type === 'file.refused' ? first.reason : new TextDecoder().decode(b64urlDecode(first?.type === 'file.chunk' ? first.data : ''))
}

test('a file the session sent opens from outside the project by the path it was sent by, and no other outside path does', async () => {
  const disk = project()
  disk.put('C:\\scratch\\checkout.png', text('png bytes'))
  disk.put('C:\\scratch\\other.png', text('not sent'))
  disk.put('C:\\scratch\\private.png', text('refused by the person'))
  disk.put(`${ROOT}\\out\\report.zip`, text('zip bytes'))
  // Another name that lands on the sent file is that file.
  disk.links.set('C:\\scratch\\alias.png', 'C:\\scratch\\checkout.png')
  const $ = host(disk, { messages: sentTranscript().messages })
  expect(await fetched($, SHOT)).toBe('png bytes')
  expect(await fetched($, 'C:\\scratch\\checkout.png')).toBe('png bytes')
  expect(await fetched($, `${ROOT}\\out\\report.zip`)).toBe('zip bytes')
  expect(await fetched($, 'C:/scratch/alias.png')).toBe('png bytes')
  // Beside it, its folder, a refused call's file, one never sent, dot-dot out of it: outside, whether or not it exists.
  for (const path of ['C:/scratch/other.png', 'C:/scratch', 'C:/scratch/private.png', 'C:\\outside\\private.txt',
    'C:/scratch/../outside/private.txt', 'C:/scratch/never.png', 'C:scratch/checkout.png', '\\\\server\\scratch\\checkout.png']) {
    expect([path, await fetched($, path)]).toEqual([path, 'outside'])
  }
  // A session that sent nothing opens nothing outside.
  expect(await fetched(host(disk), SHOT)).toBe('outside')
  // A sent file gone since is missing.
  disk.files.delete('C:\\scratch\\checkout.png')
  expect(await fetched($, SHOT)).toBe('missing')
})

test('a sent file that is a built-in secret, lands on one, or a deny rule names stays back; an ask rule does not, the call was allowed', async () => {
  const disk = fakeDisk()
  const home = 'C:\\Users\\dev'
  disk.put('C:\\scratch\\server.pem', text('key'))
  disk.put(`${home}\\.ssh\\id_ed25519`, text('key'))
  disk.put(`${home}\\.aws\\notes.md`, text('creds'))
  disk.links.set('C:\\scratch\\shot.png', `${home}\\.ssh\\id_ed25519`)
  disk.put('C:\\scratch\\notes.txt', text('denied'))
  disk.put('C:\\scratch\\plan.md', text('# plan'))
  const files = ['C:/scratch/server.pem', 'C:/Users/dev/.ssh/id_ed25519', 'C:/Users/dev/.aws/notes.md', 'C:/scratch/shot.png',
    'C:/scratch/notes.txt', 'C:/scratch/plan.md']
  // Rules that allow everything but notes.txt, and ask about plan.md.
  const $ = host(disk, { home, messages: sending(...files), denied: /notes\.txt$/, asks: /plan\.md$/ })
  expect(await Promise.all(files.map(path => fetched($, path)))).toEqual(['denied', 'denied', 'denied', 'denied', 'denied', '# plan'])
  // Never sent, the same file stays outside.
  expect(await fetched(host(disk, { asks: /plan\.md$/ }), 'C:/scratch/plan.md')).toBe('outside')
})
