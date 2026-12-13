#!/usr/bin/env node
// Voice typing's pinned downloads on the machine this runs on: fetches the program and the model as
// src/voice/fetch.ts does, checks every pin, and turns some of the model's own recordings into text.
// .github/workflows/voice-check.yml runs it on each OS and CPU Afar offers voice typing on.
//   node plugin/scripts/voice-check.mjs [folder]   about 1 GB is fetched into the folder and kept there

import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { cpus, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { ENGINES, MODEL, MODEL_FILES } from '../src/voice/release.ts'

const TARGETS = {
  'win32 x64': 'x86_64-pc-windows-msvc', 'win32 arm64': 'aarch64-pc-windows-msvc',
  'darwin x64': 'x86_64-apple-darwin', 'darwin arm64': 'aarch64-apple-darwin',
  'linux x64': 'x86_64-unknown-linux-musl', 'linux arm64': 'aarch64-unknown-linux-musl',
}
/** Short recordings that come with the model; what is said in them is in its `test_wavs/transcript.txt`. */
const CLIPS = ['ar1.wav', 'de.wav', 'es1.wav', 'fr1.wav', 'ja1.wav', 'ru1.wav']
/** Letters wrong in a hundred, over all of them: 2 or 3 on every system when it was pinned. */
const WRONG_MOST = 10

const dir = resolve(process.argv[2] ?? join(tmpdir(), 'afar-voice-check'))
const engine = ENGINES[TARGETS[`${process.platform} ${process.arch}`]]
if (!engine) fail(`no build for ${process.platform} ${process.arch}`)
/** On Windows the system's own, as Afar uses: another curl there cannot write to a path with letters outside ASCII. */
const tool = name => (process.platform === 'win32' ? join(process.env.SystemRoot, 'System32', name + '.exe') : name)

function fail(why) {
  console.error(`voice-check: ${why}`)
  process.exit(1)
}

function run(argv, options = {}) {
  const ran = spawnSync(argv[0], argv.slice(1), { encoding: 'utf8', maxBuffer: 1 << 26, ...options })
  if (ran.status !== 0) fail(`${argv[0]} ended with ${ran.status ?? ran.error}\n${(ran.stderr ?? '').slice(-800)}`)
  return ran.stdout
}

async function sha256(path) {
  const hash = createHash('sha256')
  for await (const part of createReadStream(path)) hash.update(part)
  return hash.digest('hex')
}

async function expectPin(path, pinned) {
  const found = await sha256(path)
  if (found !== pinned) fail(`${path} is ${found}, pinned ${pinned}`)
}

async function obtain(archive, files) {
  const name = archive.folder + '.part'
  const path = join(dir, name)
  if (!existsSync(path)) run([tool('curl'), '--fail', '--silent', '--show-error', '--location', '--retry', '3', '--output', path, archive.url])
  if (statSync(path).size !== archive.bytes) fail(`${path} is ${statSync(path).size} bytes, pinned ${archive.bytes}`)
  await expectPin(path, archive.sha256)
  run([tool('tar'), '-xjf', name, ...files.map(file => `${archive.folder}/${file}`)], { cwd: dir })
}

mkdirSync(dir, { recursive: true })
const program = join(dir, engine.folder, engine.program)
await obtain(engine, [engine.program, engine.library])
await expectPin(program, engine.programSha256)
await expectPin(join(dir, engine.folder, engine.library), engine.librarySha256)
run([program, '--help'])
console.log(`the program starts on ${cpus()[0]?.model || process.arch}`)

await obtain(MODEL, [...Object.values(MODEL_FILES), 'test_wavs'])
const from = Date.now()
const heard = run([program, ...Object.entries(MODEL_FILES).map(([option, file]) => `--qwen3-asr-${option}=${MODEL.folder}/${file}`),
  '--num-threads=4', ...CLIPS.map(clip => `${MODEL.folder}/test_wavs/${clip}`)], { cwd: dir })
  .split(/\r?\n/).filter(line => line.startsWith('{')).map(line => JSON.parse(line).text)
console.log(`${heard.length} recordings in ${((Date.now() - from) / 1000).toFixed(1)} s`)

const said = new Map(readFileSync(join(dir, MODEL.folder, 'test_wavs', 'transcript.txt'), 'utf8').split(/\r?\n/)
  .map(line => [line.slice(0, line.indexOf(' ')), line.slice(line.indexOf(' ') + 1)]))
const letters = text => [...text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')]

/** How many letters to add, drop or change to make one out of the other. */
function distance(a, b) {
  let row = b.map((_, i) => i + 1)
  a.forEach((letter, i) => {
    let left = i + 1
    row = row.map((above, j) => {
      const corner = j ? row[j - 1] : i
      return left = Math.min(above + 1, left + 1, corner + (letter === b[j] ? 0 : 1))
    })
  })
  return row.at(-1) ?? a.length
}

let wrong = 0
let all = 0
CLIPS.forEach((clip, i) => {
  const [expected, got] = [letters(said.get(clip) ?? fail(`no transcript of ${clip}`)), letters(heard[i] ?? '')]
  const off = distance(expected, got)
  wrong += off
  all += expected.length
  console.log(`${clip}: ${off} of ${expected.length} letters wrong: ${heard[i]}`)
})
const share = Math.round(wrong * 100 / all)
console.log(`${share}% of letters wrong`)
if (share > WRONG_MOST) fail(`more than ${WRONG_MOST}% of letters wrong`)
