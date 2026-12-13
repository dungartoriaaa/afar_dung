import { expect, test } from 'claude-code/testing'
import type { Message } from '../src/vendor/deps.js'
import { receiveFilePart } from '../src/files/uploads'
import { totalBytes } from '../src/voice/fetch'
import { refreshVoice, voiceCommand, voiceFromPhone, voiceNow } from '../src/voice/index'
import { voicePlace } from '../src/voice/place'
import { MODEL } from '../src/voice/release'
import { SETUP_KEY, turnOff, turnOn, type Progress } from '../src/voice/setup'
import { joined, textsOf } from '../src/voice/transcribe'
import { ENGINE, ENGINE_PART, MODEL_PART, piece, PROGRAM, VOICE, voiceComputer, type VoiceOptions } from './voice-fakes'

// Voice typing (docs/dev/architecture.md): nothing is fetched before the
// person turns it on, nothing unchecked is unpacked or run, and a recording
// never outlives its transcription.

const A = 'a'.repeat(22)
const B = 'b'.repeat(22)
const line = (text: string) => JSON.stringify({ lang: '', text }) + '\r\n'

async function ready(options: VoiceOptions = {}) {
  const c = voiceComputer(options)
  const place = (await voicePlace(c.$))!
  expect(await turnOn(c.$, place)).toEqual({ step: 'ready' })
  c.ran.length = c.cwds.length = 0
  return { ...c, place }
}

/** Sends a recording's pieces and asks for its text, as a phone does. */
async function say(c: ReturnType<typeof voiceComputer>, pieces: ReturnType<typeof piece>[], requestId = 'r') {
  const out: Message[] = []
  for (const part of pieces.flatMap(p => p.parts)) await receiveFilePart(c.$, part)
  await voiceFromPhone(c.$, { v: 1, type: 'voice.send', requestId, files: pieces.map(p => p.named) }, 'iPhone', m => { out.push(m) })
  return out
}

const sound = (c: ReturnType<typeof voiceComputer>) => [...c.files.keys()].filter(path => path.endsWith('.wav') || /\/uploads\//.test(path))

test('off until it is turned on: the phones hear what it would fetch, and nothing is fetched', async () => {
  const c = voiceComputer()
  expect(await refreshVoice(c.$)).toBe(true)
  expect(voiceNow()).toEqual({ isOn: false, download: ENGINE.bytes + MODEL.bytes })
  expect(await refreshVoice(c.$)).toBe(false)
  expect(await voiceCommand(c.$, 'status')).toContain('Voice typing is off. /afar voice on fetches 921 MB once')
  expect(c.ran).toEqual([])
})

test('turning it on fetches the program, checks and tries it, then the model, and unpacks only what matched its pin', async () => {
  const c = voiceComputer()
  const place = (await voicePlace(c.$))!
  expect(await turnOn(c.$, place)).toEqual({ step: 'ready' })
  expect(c.ran.filter(argv => argv[0]!.endsWith('curl')).map(argv => argv.at(-1))).toEqual([ENGINE.url, MODEL.url])
  const order = c.commands().filter(word => /^(curl|tar|sherpa)/.test(word))
  expect(order).toEqual(['curl --fail', 'tar -xjf', 'sherpa-onnx-offline --help', 'curl --fail', 'tar -xjf'])
  // Only over https, and only the files that run or are read are unpacked.
  expect(c.ran.find(argv => argv[0]!.endsWith('curl'))!.join(' ')).toContain('--proto =https --proto-redir =https --continue-at -')
  // From voice typing's own folder: Windows' tar opens no path with letters outside the system's code page.
  expect(c.ran.find(argv => argv[0] === 'tar')!.slice(2)).toEqual([`${ENGINE.folder}.part`, `${ENGINE.folder}/bin/sherpa-onnx-offline`, `${ENGINE.folder}/lib/libonnxruntime.so`])
  expect([...c.files.keys()].some(path => path.endsWith('.part'))).toBe(false)
  expect(await refreshVoice(c.$)).toBe(true)
  expect(voiceNow()).toEqual({ isOn: true })
  expect(await c.$.store.get(SETUP_KEY)).toBe(undefined)
})

test('a cut download goes on from where it stopped, and gives up as offline once nothing more comes', async () => {
  const c = voiceComputer({ curls: [{}, { bytes: 1000, code: 56 }, { bytes: 0, code: 6 }, {}] })
  const place = (await voicePlace(c.$))!
  expect(await turnOn(c.$, place)).toEqual({ step: 'ready' })
  const cut = voiceComputer({ curls: [{}, { bytes: 1000, code: 56 }, { bytes: 0, code: 6 }, { bytes: 0, code: 6 }, { bytes: 0, code: 6 }] })
  expect(await turnOn(cut.$, place)).toEqual({ step: 'failed', reason: 'offline' })
  expect(cut.files.get(MODEL_PART)?.size).toBe(1000)
  // Asked again it needs the rest alone: the program is here and checked.
  cut.ran.length = 0
  expect(await turnOn(cut.$, place)).toEqual({ step: 'ready' })
  expect(cut.ran.filter(argv => argv[0]!.endsWith('curl')).map(argv => argv.at(-1))).toEqual([MODEL.url])
})

test('an archive that does not match its pin is removed, never unpacked or run', async () => {
  const c = voiceComputer({ curls: [{ sha256: 'f'.repeat(64) }] })
  expect(await turnOn(c.$, (await voicePlace(c.$))!)).toEqual({ step: 'failed', reason: 'failed' })
  expect(c.files.has(ENGINE_PART)).toBe(false)
  expect(c.commands().some(word => /^(tar|sherpa)/.test(word))).toBe(false)
})

test('a computer it cannot work on says why before the gigabyte is fetched', async () => {
  for (const [options, reason] of [[{ check: 8 }, 'no-unpacker'], [{ check: 7 }, 'no-space'], [{ help: 127 }, 'unsupported'],
    [{ curls: [{ code: 23, bytes: 5 }] }, 'no-space'], [{ curls: [{ code: 22, bytes: 0 }] }, 'failed']] as const) {
    const c = voiceComputer(options as VoiceOptions)
    expect(await turnOn(c.$, (await voicePlace(c.$))!)).toEqual({ step: 'failed', reason })
    expect(c.ran.some(argv => argv.at(-1) === MODEL.url)).toBe(false)
  }
})

test('a phone hears how far it is, and one that asks meanwhile follows the session already at it', async () => {
  const c = voiceComputer()
  const place = (await voicePlace(c.$))!
  c.files.set(ENGINE_PART, { size: 5_000_000 })
  await c.$.store.set(SETUP_KEY, { owner: 'other', until: Date.now() + 15_000, step: 'getting' })
  const heard: Progress[] = []
  const following = turnOn(c.$, place, now => {
    heard.push(now)
    // The other session finished.
    c.files.set(`${VOICE}/ready`, { size: 1, text: `${ENGINE.sha256}\n${MODEL.sha256}` })
    void c.$.store.delete(SETUP_KEY)
  })
  expect(await following).toEqual({ step: 'ready' })
  expect(heard[0]).toEqual({ step: 'getting', received: 5_000_000, total: totalBytes(place) })
  expect(c.commands().some(word => word.startsWith('curl'))).toBe(false)
})

test('off ends a setup under way and removes every file', async () => {
  const { $, files, place } = await ready()
  expect(await turnOff($, place)).toBe(true)
  expect([...files.keys()].filter(path => path.startsWith(VOICE))).toEqual([])
  const c = voiceComputer({ curls: [{}, { bytes: 1000, code: 56 }] })
  await c.$.store.set(SETUP_KEY, { owner: 'other', until: Date.now() + 15_000, step: 'getting' })
  expect(await voiceCommand(c.$, 'off')).toBe('Voice typing is off and its files are gone from this computer.')
  expect(await c.$.store.get(SETUP_KEY)).toBe(undefined)
})

test('a setup whose place in the store was taken away stops at its next beat', async () => {
  const c = voiceComputer()
  const place = (await voicePlace(c.$))!
  const spawn = c.$.process.spawn as unknown as (request: { argv: string[] }) => AsyncGenerator<unknown, unknown>
  Object.assign(c.$.process, { spawn: async function* (request: { argv: string[] }) {
    await c.$.store.delete(SETUP_KEY)
    for (const beat of [...c.beats]) beat()
    for (let i = 0; i < 20; i++) await Promise.resolve()
    return yield* spawn(request)
  } })
  expect((await turnOn(c.$, place)).step).toBe('failed')
  expect(c.ran.some(argv => argv.at(-1) === MODEL.url)).toBe(false)
})

test('a recording comes back as text to the phone that sent it, and nothing of it stays', async () => {
  const c = await ready({ says: wavs => ({ stdout: wavs.map((_, i) => line(i ? ' Và gửi đi. ' : 'Chào bạn.')).join('') }) })
  const out = await say(c, [piece(A, 200_044), piece(B, 50_044)])
  expect(out).toEqual([{ v: 1, type: 'voice.text', requestId: 'r', text: 'Chào bạn. Và gửi đi.' }])
  const run = c.ran.find(argv => argv[0] === PROGRAM)!
  // The pieces in order, named from the program's own folder, with room in the model for half a minute each.
  expect(run.slice(-2)).toEqual([`heard/${A}.wav`, `heard/${B}.wav`])
  expect(run).toContain('--qwen3-asr-max-total-len=1024')
  expect(run).toContain(`--qwen3-asr-encoder=${MODEL.folder}/encoder.int8.onnx`)
  expect(c.cwds[c.ran.indexOf(run)]).toBe(VOICE)
  expect(sound(c)).toEqual([])
  expect(c.notes.join(' ')).not.toContain('Chào')
})

test('a recording goes too when it fails, when a piece is missing and when voice typing is off', async () => {
  const c = await ready({ says: () => ({ exitCode: 1 }) })
  expect(await say(c, [piece(A, 100_044)])).toEqual([{ v: 1, type: 'voice.text', requestId: 'r', reason: 'failed' }])
  expect(sound(c)).toEqual([])
  const cut = piece(A, 200_044)
  cut.parts.pop()
  expect(await say(c, [cut])).toEqual([{ v: 1, type: 'voice.text', requestId: 'r', reason: 'missing' }])
  expect(sound(c)).toEqual([])
  const off = voiceComputer()
  expect(await say(off, [piece(A, 100_044)])).toEqual([{ v: 1, type: 'voice.text', requestId: 'r', reason: 'off' }])
  expect(off.ran.some(argv => argv[0] === PROGRAM)).toBe(false)
  expect(sound(off)).toEqual([])
})

test('a name or size no recording has reaches no file', async () => {
  const c = await ready()
  const out: Message[] = []
  for (const files of [[], [{ fileId: '../../x', size: 44 }], [{ fileId: A, size: 50_000_000 }], Array.from({ length: 9 }, () => ({ fileId: A, size: 44 }))]) {
    await voiceFromPhone(c.$, { v: 1, type: 'voice.send', requestId: 'r', files }, 'iPhone', m => { out.push(m) })
  }
  expect(out.every(m => m.type === 'voice.text' && m.reason === 'missing')).toBe(true)
  expect(c.ran.some(argv => argv[0] === PROGRAM)).toBe(false)
})

test('the program is checked again before each run: one changed since is never run', async () => {
  const c = await ready({ says: () => ({ stdout: line('hello') }) })
  c.files.set(PROGRAM, { size: 1, sha256: 'e'.repeat(64) })
  expect(await say(c, [piece(A, 100_044)])).toEqual([{ v: 1, type: 'voice.text', requestId: 'r', reason: 'failed' }])
  expect(c.ran.some(argv => argv[0] === PROGRAM)).toBe(false)
})

test('one recording at a time: the next waits, a third hears busy', async () => {
  let release: () => void = () => {}
  const gate = new Promise<void>(resolve => { release = resolve })
  const runs: string[] = []
  const c = await ready({ says: async wavs => { runs.push(wavs[0]!); await gate; return { stdout: line('one') } } })
  const first = say(c, [piece(A, 60_044)], '1')
  const second = say(c, [piece(B, 60_044)], '2')
  for (let i = 0; i < 400; i++) await Promise.resolve()
  expect(runs).toEqual([`heard/${A}.wav`])
  expect(await say(c, [piece('c'.repeat(22), 60_044)], '3')).toEqual([{ v: 1, type: 'voice.text', requestId: '3', reason: 'busy' }])
  release()
  expect((await first)[0]).toMatchObject({ requestId: '1', text: 'one' })
  expect((await second)[0]).toMatchObject({ requestId: '2', text: 'one' })
  expect(runs).toEqual([`heard/${A}.wav`, `heard/${B}.wav`])
})

test('turned on at a phone, it is said on the computer, step by step to that phone', async () => {
  const c = voiceComputer()
  const out: Message[] = []
  await voiceFromPhone(c.$, { v: 1, type: 'voice.on', requestId: 'v' }, 'iPhone', m => { out.push(m) })
  expect(out.at(-1)).toEqual({ v: 1, type: 'voice.step', requestId: 'v', step: 'ready' })
  expect(c.notes).toEqual(['getting voice typing ready (921 MB, once), as asked on iPhone', 'voice typing is on. Tap the microphone in the phone app.'])
  // Asked again it is simply on.
  out.length = 0
  await voiceFromPhone(c.$, { v: 1, type: 'voice.on', requestId: 'w' }, 'iPhone', m => { out.push(m) })
  expect(out).toEqual([{ v: 1, type: 'voice.step', requestId: 'w', step: 'ready' }])
})

test('the program prints one JSON line a file among its own lines; pieces join as their script is written', () => {
  expect(textsOf('Started\r\n' + line('a "quoted" one') + '----\r\n' + line('two'))).toEqual(['a "quoted" one', 'two'])
  expect(joined(['Xin chào.', '', 'Tạm biệt.'])).toBe('Xin chào. Tạm biệt.')
  expect(joined(['今日は', '晴れです。', '明日も。'])).toBe('今日は晴れです。明日も。')
  expect(joined(['안녕하세요.', '반갑습니다.'])).toBe('안녕하세요. 반갑습니다.')
  expect(joined([])).toBe('')
})
