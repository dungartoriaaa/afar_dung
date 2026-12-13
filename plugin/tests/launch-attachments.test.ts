import { expect, test } from 'claude-code/testing'
import { openSession } from '../src/launch'
import { POSIX_PROMPT_FILE } from '../src/launch/terminal'
import { receivePart } from '../src/mirror/media'
import { receiveFilePart } from '../src/files/uploads'
import { dayFolder } from '../src/files/paths'
import { fakeComputer, HOME } from './accounts-fakes'

const photoId = 'AAAAAAAAAAAAAAAAAAAAAA'
const file = { fileId: 'BBBBBBBBBBBBBBBBBBBBBB', name: 'notes.txt', size: 4 }
const ask = { v: 1 as const, type: 'session.new' as const, requestId: 'start', path: HOME, trust: true,
  mediaIds: [photoId], files: [file] }

function computer() {
  return fakeComputer({ version: '2.1.335', writeTime: Date.now(), files: { [HOME + '/.claude.json']: '{}' } })
}

const sendPhoto = (pc: ReturnType<typeof computer>) =>
  receivePart(pc.$, { v: 1, type: 'media.chunk', sessionId: 'none-yet', mediaId: photoId,
    index: 0, total: 1, data: '_9j_eA' })

const sendFile = (pc: ReturnType<typeof computer>) =>
  receiveFilePart(pc.$, { v: 1, type: 'file.chunk', sessionId: 'none-yet', fileId: file.fileId,
    index: 0, total: 1, data: 'bm90ZQ' })

test('a new project starts with just a photo and file, named in its first prompt and readable at those paths', async () => {
  const pc = computer()
  await sendPhoto(pc)
  await sendFile(pc)
  const opened = await openSession(pc.$, { ...ask, name: 'inbox' })
  const words = pc.runs.find(argv => argv.includes(POSIX_PROMPT_FILE))?.at(-1) ?? ''
  const paths = /^\[Photo from my phone: ([^\n]+)\]\n\n\[Attached file: ([^\n]+)\]$/.exec(words)
  expect(opened && 'hasPrompt' in opened && opened.hasPrompt).toBe(true)
  expect(paths?.[2]).toMatch(/^\/home\/me\/inbox\/uploads\/\d{4}-\d{2}-\d{2}\/notes\.txt$/)
  expect(pc.text(paths![1]!)).toBe(atob('/9j/eA=='))
  expect(pc.text(paths![2]!)).toBe('note')
})

test('a trusted home-folder session takes its attachments in its first input and keeps files in its own uploads folder', async () => {
  const pc = computer()
  await sendPhoto(pc)
  await sendFile(pc)
  const opened = await openSession(pc.$, { ...ask, prompt: 'Read both' })
  expect(opened && 'hasPrompt' in opened && opened.hasPrompt).toBe(true)
  const input = pc.runs.find(argv => argv.includes(POSIX_PROMPT_FILE))?.at(-1)
  const words = JSON.parse(input!).message.content
  const paths = /^Read both\n\n\[Photo from my phone: ([^\n]+)\]\n\n\[Attached file: ([^\n]+)\]$/.exec(words)
  expect(paths?.[2]).toMatch(/^\/home\/me\/\.afar-uploads\/\d{4}-\d{2}-\d{2}\/notes\.txt$/)
  expect(pc.text(paths![1]!)).toBe(atob('/9j/eA=='))
  expect(pc.text(paths![2]!)).toBe('note')
})

test('a terminal refuses before starting when the photo and file references put the first prompt over its limit', async () => {
  const pc = computer()
  await sendPhoto(pc)
  await sendFile(pc)
  const result = await openSession(pc.$, { ...ask, name: 'inbox', prompt: 'a'.repeat(9_999) })
  expect(result).toEqual({ reason: 'prompt-too-long' })
  expect(pc.launched()).toBeUndefined()
  expect(pc.folders.has(HOME + '/inbox')).toBe(false)
})

test('a windowless start refuses an attached prompt that cannot fit its encoded first input', async () => {
  const pc = computer()
  await sendPhoto(pc)
  expect(await openSession(pc.$, { ...ask, files: [], prompt: '語'.repeat(5_000) })).toEqual({ reason: 'prompt-too-long' })
  expect(pc.runs.some(argv => argv.includes('--input-format'))).toBe(false)
})

test('a missing photo refuses the start, removes a newly made empty project, and leaves existing folders alone', async () => {
  const pc = computer()
  await sendFile(pc)
  for (const name of ['inbox', undefined]) {
    const result = await openSession(pc.$, { ...ask, ...(name && { name }), prompt: 'Read both' })
    expect(result).toEqual({ reason: 'failed' })
  }
  expect(pc.folders.has(HOME + '/inbox')).toBe(false)
  expect(pc.folders.has(HOME)).toBe(true)
  expect(pc.runs.some(argv => argv.includes('--session-id') || argv.includes(POSIX_PROMPT_FILE))).toBe(false)
  // The good file was not consumed. Completing the same request can now start the project.
  await sendPhoto(pc)
  const opened = await openSession(pc.$, { ...ask, name: 'inbox' })
  expect(opened && 'hasPrompt' in opened && opened.hasPrompt).toBe(true)
})

test('a missing file keeps the start retryable after its photo has already arrived', async () => {
  const pc = computer()
  await sendPhoto(pc)
  const request = { ...ask, name: 'inbox' }
  expect(await openSession(pc.$, request)).toEqual({ reason: 'failed' })
  expect(pc.folders.has(HOME + '/inbox')).toBe(false)
  expect(pc.runs.some(argv => argv.includes(POSIX_PROMPT_FILE))).toBe(false)
  await sendFile(pc)
  const opened = await openSession(pc.$, request)
  expect(opened && 'hasPrompt' in opened && opened.hasPrompt).toBe(true)
})

const isTerminalStart = (argv: readonly string[]) => argv.some(arg => arg.includes('exec tmux'))

function terminalResult(pc: ReturnType<typeof computer>, outcome: () => Promise<number>) {
  const run = pc.$.process.run.bind(pc.$.process)
  Object.assign(pc.$.process, { run: async (argv: string[], init?: object) =>
    isTerminalStart(argv) ? { exitCode: await outcome(), stdout: '', stderr: '' } : run(argv, init) })
}

test('project and attachment files survive a pending start and are taken back on its failure', async () => {
  const pc = computer()
  await sendPhoto(pc)
  await sendFile(pc)
  let starting!: () => void
  const reached = new Promise<void>(resolve => { starting = resolve })
  let finish!: (code: number) => void
  const result = new Promise<number>(resolve => { finish = resolve })
  terminalResult(pc, () => { starting(); return result })
  const opening = openSession(pc.$, { ...ask, name: 'inbox' })
  await reached
  const folder = HOME + '/inbox'
  const filePath = [...pc.files.keys()].find(p => p.startsWith(folder + '/uploads/'))!
  expect(pc.text(filePath)).toBe('note')
  finish(1)
  expect(await opening).toEqual({ reason: 'failed' })
  expect(pc.text(filePath)).toBeUndefined()
  expect(pc.folders.has(folder)).toBe(false)
  expect([...pc.files.keys()].some(p => p.endsWith(photoId + '.jpg'))).toBe(true)
})

test('a failed start removes only its numbered upload, preserving existing files and directories', async () => {
  const pc = computer()
  const project = HOME + '/inbox'
  const day = project + '/uploads/' + dayFolder(new Date())
  pc.put(day + '/notes.txt', 'original')
  await sendFile(pc)
  terminalResult(pc, async () => {
    pc.put(day + '/other.txt', 'another writer')
    return 1
  })
  expect(await openSession(pc.$, { ...ask, mediaIds: [], name: 'inbox' })).toEqual({ reason: 'failed' })
  expect(pc.text(day + '/notes (2).txt')).toBeUndefined()
  expect(pc.text(day + '/notes.txt')).toBe('original')
  expect(pc.text(day + '/other.txt')).toBe('another writer')
  expect(pc.folders.has(day)).toBe(true)
})

test('a terminal with an unknown start outcome keeps the files it may already be reading', async () => {
  const pc = computer()
  await sendFile(pc)
  terminalResult(pc, async () => { throw Error('launcher stopped answering') })
  expect(await openSession(pc.$, { ...ask, mediaIds: [], name: 'inbox' })).toEqual({ reason: 'no-answer' })
  expect([...pc.files.keys()].some(p => p.startsWith(HOME + '/inbox/uploads/') && pc.text(p) === 'note')).toBe(true)
})

test('a failed windowless launch leaves existing empty upload directories in place', async () => {
  const pc = computer()
  const base = HOME + '/.afar-uploads'
  const day = base + '/' + dayFolder(new Date())
  pc.folders.add(base)
  pc.folders.add(day)
  await sendFile(pc)
  const read = pc.$.fs.read.bind(pc.$.fs)
  Object.assign(pc.$.fs, { read: async (path: string) => path.includes('/afar-start-') ? 'exit sign in' : read(path) })
  expect(await openSession(pc.$, { ...ask, mediaIds: [] })).toEqual({ reason: 'signed-out' })
  expect(pc.text(day + '/notes.txt')).toBeUndefined()
  expect(pc.folders.has(day)).toBe(true)
  expect(pc.folders.has(base)).toBe(true)
})

test('when a later attachment cannot be saved, the first file and the new project go back too', async () => {
  const pc = computer()
  await sendFile(pc)
  const second = { ...file, fileId: 'CCCCCCCCCCCCCCCCCCCCCC', name: 'second.txt' }
  await receiveFilePart(pc.$, { v: 1, type: 'file.chunk', sessionId: 'none-yet', fileId: second.fileId,
    index: 0, total: 1, data: 'bm90ZQ' })
  const write = pc.$.fs.write.bind(pc.$.fs)
  Object.assign(pc.$.fs, { write: (...args: Parameters<typeof write>) => {
    if (args[0].endsWith('/second.txt')) throw Error('disk full')
    return write(...args)
  } })
  expect(await openSession(pc.$, { ...ask, mediaIds: [], files: [file, second], name: 'inbox' })).toEqual({ reason: 'failed' })
  expect(pc.folders.has(HOME + '/inbox')).toBe(false)
  expect(pc.launched()).toBeUndefined()
})
