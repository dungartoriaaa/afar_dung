import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Identity } from '../src/contracts/identity'
import { sessionCommands } from '../src/mirror/commands'
import { phoneControls } from '../src/mirror/controls'
import { MEDIA_PART_BYTES, photoFolders, photoPaths, receivePart, withPhotos } from '../src/mirror/media'
import { registry } from '../src/mirror/registry'
import { b64urlEncode, type Message } from '../src/vendor/deps.js'
import { localStore } from './mirror-store'

const TEMP = 'C:\\Temp'
const ID = 'AAAAAAAAAAAAAAAAAAAAAA'
const OTHER = 'BBBBBBBBBBBBBBBBBBBBBB'
const DAY = 24 * 60 * 60 * 1000

/** Files dated by the real clock, `ago` milliseconds back while set. */
function fakeFs() {
  let ago = 0
  const files = new Map<string, { data: string | { base64: string }; mtimeMs: number }>()
  const inside = (dir: string) => [...files].filter(([path]) => path.startsWith(dir + '\\') && !path.slice(dir.length + 1).includes('\\'))
  const fs = {
    write: async (path: string, data: string | { base64: string }) => { files.set(path, { data, mtimeMs: Date.now() - ago }) },
    read: async (path: string) => {
      const file = files.get(path)
      if (!file || typeof file.data !== 'string') throw Error('ENOENT')
      return file.data
    },
    remove: async (path: string) => { if (!files.delete(path)) throw Error('ENOENT') },
    exists: async (path: string) => files.has(path),
    list: async (dir: string) => inside(dir).map(([path, f]) =>
      ({ name: path.slice(dir.length + 1), kind: 'file', size: 0, mtimeMs: f.mtimeMs, isLink: false })),
  }
  return { files, fs, writeAgo: (ms: number) => { ago = ms } }
}

function host(fs: ReturnType<typeof fakeFs>['fs'], submitted: string[] = [], store = localStore(), temp = TEMP + '\\') {
  return {
    store,
    fs,
    env: { get: async (name: string) => (name === 'TEMP' ? temp : undefined) },
    prompt: { submit: async (args: { text: string }) => { submitted.push(args.text); return { text: args.text } } },
  } as unknown as EngineInterface
}

function standardBase64(bytes: Uint8Array) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

/** A JPEG's first bytes, then filler: by default two parts, the second short. */
function jpeg(length = MEDIA_PART_BYTES + 500) {
  const bytes = new Uint8Array(length)
  for (let i = 0; i < length; i++) bytes[i] = (i * 7) % 251
  bytes.set([0xff, 0xd8, 0xff, 0xe0])
  return bytes
}

function parts(id: string, bytes: Uint8Array): Extract<Message, { type: 'media.chunk' }>[] {
  const total = Math.ceil(bytes.length / MEDIA_PART_BYTES)
  return Array.from({ length: total }, (_, index) => ({
    v: 1, type: 'media.chunk', sessionId: 'one', mediaId: id, index, total,
    data: b64urlEncode(bytes.subarray(index * MEDIA_PART_BYTES, (index + 1) * MEDIA_PART_BYTES)),
  }))
}

test('the parts of a photo, in any order, make one file in this install\'s folder, and the parts go', async () => {
  const { files, fs } = fakeFs()
  const store = localStore()
  const $ = host(fs, [], store)
  const bytes = jpeg()
  const [first, second] = parts(ID, bytes)
  await receivePart($, second!)
  expect(await photoPaths($, [ID])).toBe(undefined)
  await receivePart($, first!)
  const { photos } = (await photoFolders($))!
  // Under TEMP, with a name no one else can guess.
  expect(photos.startsWith(TEMP + '\\afar-')).toBe(true)
  expect(/^[A-Za-z0-9_-]{12}$/.test(photos.slice((TEMP + '\\afar-').length))).toBe(true)
  const path = `${photos}\\${ID}.jpg`
  expect(files.get(path)?.data).toEqual({ base64: standardBase64(bytes) })
  expect([...files.keys()]).toEqual([path])
  expect(await photoPaths($, [ID])).toEqual([path])
  // Another process, whose TEMP differs, finds it in the same place.
  expect(await photoPaths(host(fs, [], store, 'D:\\Other'), [ID])).toEqual([path])
})

test('a part that could not be one, or bytes that are not a JPEG or PNG, leave no photo', async () => {
  const { files, fs } = fakeFs()
  const $ = host(fs)
  const [first, second] = parts(ID, jpeg())
  for (const bad of [
    { ...first!, mediaId: '../../evil' },
    { ...first!, index: 2 },
    // More parts than one 4 MiB write takes.
    { ...first!, total: 44, index: 0 },
    // An inner part must be whole, or the parts would not join.
    { ...first!, data: first!.data.slice(4) },
    { ...second!, data: '' },
  ]) await receivePart($, bad)
  expect(files.size).toBe(0)

  const text = new TextEncoder().encode('#!/bin/sh\necho not a photo\n')
  await receivePart($, parts(OTHER, text)[0]!)
  expect(files.size).toBe(0)
  expect(await photoPaths($, [OTHER])).toBe(undefined)
})

test('a file someone else put in the folder is never named, and parts past a few photos are dropped', async () => {
  const { files, fs } = fakeFs()
  const $ = host(fs)
  const { photos, parts: waiting } = (await photoFolders($))!
  await fs.write(`${photos}\\${OTHER}.jpg`, { base64: '/9j/4AAQ' })
  expect(await photoPaths($, [OTHER])).toBe(undefined)
  for (let i = 0; i < 4 * 43; i++) await fs.write(`${waiting}\\${'D'.repeat(19)}${String(i).padStart(3, '0')}.0`, 'x')
  const before = files.size
  await receivePart($, parts(ID, jpeg(3000))[0]!)
  expect(files.size).toBe(before)
})

test('parts left for an hour and photos a week old are cleared when the next photo lands; other files stay', async () => {
  const { files, fs, writeAgo } = fakeFs()
  const $ = host(fs)
  const { photos } = (await photoFolders($))!
  writeAgo(8 * DAY)
  await receivePart($, parts(OTHER, jpeg())[0]!)
  await fs.write(`${photos}\\${'C'.repeat(22)}.png`, { base64: 'iVBORw0KGgo=' })
  await fs.write(`${photos}\\notes.txt`, 'not ours to clear')
  writeAgo(0)
  for (const part of parts(ID, jpeg(3000))) await receivePart($, part)
  expect([...files.keys()].sort()).toEqual([`${photos}\\${ID}.jpg`, `${photos}\\notes.txt`])
})

test('a prompt with photos names each saved file after the words; one not arrived refuses it', async () => {
  const { fs } = fakeFs()
  const submitted: string[] = []
  const $ = host(fs, submitted)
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

  for (const part of parts(ID, jpeg(2000))) await receive(part)
  await receive({ v: 1, type: 'prompt.send', sessionId: 'one', promptId: 'p1', text: ' Why is this red? ', mediaIds: [ID] })
  await receive({ v: 1, type: 'prompt.send', sessionId: 'one', promptId: 'p2', text: '', mediaIds: [ID] })
  await receive({ v: 1, type: 'prompt.send', sessionId: 'one', promptId: 'p3', text: 'and this', mediaIds: [ID, OTHER] })
  const path = `${(await photoFolders($))!.photos}\\${ID}.jpg`
  expect(submitted).toEqual([
    `Why is this red?\n\n[Photo from my phone: ${path}]`,
    `[Photo from my phone: ${path}]`,
  ])
  expect(out.map(m => m.type === 'prompt.failed' ? [m.promptId, m.reason] : m.type))
    .toEqual(['prompt.queued', 'prompt.queued', ['p3', 'photo-missing']])
})

test('the photo lines follow the words, one per photo', () => {
  expect(withPhotos('look', ['/tmp/afar/a.jpg', '/tmp/afar/b.png']))
    .toBe('look\n\n[Photo from my phone: /tmp/afar/a.jpg]\n[Photo from my phone: /tmp/afar/b.png]')
})

test('in a POSIX temp folder the photo folder is for this user alone, and one that is not theirs gets a new name', async () => {
  const { files, fs } = fakeFs()
  const checked: string[][] = []
  let refusals = 1
  const posix = (store = localStore()) => ({
    ...host(fs, [], store, '/tmp'),
    process: { run: async (argv: string[]) => { checked.push(argv); return { exitCode: refusals-- > 0 ? 1 : 0, stdout: '', stderr: '' } } },
  }) as unknown as EngineInterface
  const $ = posix()
  const first = await photoFolders($)
  // The first name was someone else's folder or a link: a second name, made private, is kept.
  const [taken, kept] = checked.map(argv => argv.at(-1)!)
  expect([checked.length, taken === kept, first?.photos]).toEqual([2, false, kept])
  expect(checked[1]!.slice(0, 2)).toEqual(['sh', '-c'])
  expect(checked[1]![2]).toContain('mkdir -m 700')
  expect(checked[1]![2]).toContain('[ -O "$1" ]')
  expect(first?.parts).toBe(kept + '/parts')
  // Checked once per process.
  expect((await photoFolders($))?.photos).toBe(kept)
  expect(checked.length).toBe(2)

  // No folder of this user's own to be had: the part is dropped, nothing written.
  refusals = 99
  const refused = posix()
  expect(await photoFolders(refused)).toBe(undefined)
  await receivePart(refused, parts(ID, jpeg())[0]!)
  expect(files.size).toBe(0)
})
