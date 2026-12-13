import type { EngineInterface } from 'claude-code'
import type { Message } from '../vendor/deps.js'

import { createFromBase64Files, privateFolder, removeFile } from '../compat/files'
import { FILE_PART_BYTES, partsFolder } from '../files/uploads'
import { programIsPinned, programPath, type Place } from './place'
import { MODEL, MODEL_FILES } from './release'

// A recording from a phone to text, on this computer. Its pieces arrived as
// the parts of files do (files/uploads.ts); each is put together beside the
// program, all go to one run of it, and every file goes when it ends. What was
// said goes to the phone alone: never to a log, a note or the store.

type Piece = Extract<Message, { type: 'voice.send' }>['files'][number]
export type Heard = { text: string } | { reason: 'off' | 'busy' | 'missing' | 'failed' }

/** Two minutes in pieces of half a minute at most (web `model/recording.ts`), each a WAV of 32,000 bytes a second. */
const PIECES_MOST = 8
const PIECE_BYTES_MOST = 1_200_000
/** Recordings at once: the one being read and one waiting for it. */
const AT_ONCE = 2
const RUN_MS = 240_000
/** Half a minute is about 400 tokens of sound and, spoken fast, 250 of text: the model keeps both. */
const LIMITS = ['--qwen3-asr-max-total-len=1024', '--qwen3-asr-max-new-tokens=400']
/** Four threads: near the fastest a laptop does it, and the computer stays usable meanwhile. */
const THREADS = '--num-threads=4'

let queue: Promise<unknown> = Promise.resolve()
let waiting = 0

/** The recording's text, or why there is none; without a `place` (voice typing is off) its pieces only go. */
export async function transcribe($: EngineInterface, place: Place | undefined, pieces: readonly Piece[]): Promise<Heard> {
  // Names and sizes a phone made up reach no file but a recording's.
  if (!pieces.length || pieces.length > PIECES_MOST || pieces.some(p => p.size > PIECE_BYTES_MOST || !/^[\w-]{22}$/.test(p.fileId))) return { reason: 'missing' }
  const parts = await partsFolder($)
  if (!parts) return { reason: 'failed' }
  const made: string[] = []
  try {
    if (!place) return { reason: 'off' }
    if (waiting >= AT_ONCE) return { reason: 'busy' }
    if (!(await privateFolder($, place.at('heard')))) return { reason: 'failed' }
    for (const p of pieces) {
      const wav = place.at('heard', p.fileId + '.wav')
      made.push(wav)
      if (await createFromBase64Files($, parts.at(p.fileId + '.'), partsOf(p), wav, p.size) !== 'written') return { reason: 'missing' }
    }
    waiting++
    const turn = queue.then(() => run($, place, pieces)).finally(() => { waiting-- })
    queue = turn.catch(() => {})
    return await turn
  } catch {
    return { reason: 'failed' }
  } finally {
    for (const path of made) await removeFile($, path)
    for (const p of pieces) {
      for (let index = 0; index < partsOf(p); index++) await removeFile($, parts.at(`${p.fileId}.${index}`))
    }
  }
}

/** Recordings a session that died in the middle of one left behind. */
export async function sweepHeard($: EngineInterface, place: Place): Promise<void> {
  for (const { name, mtimeMs } of await $.fs.list(place.at('heard')).catch(() => [])) {
    if (Date.now() - mtimeMs > 2 * RUN_MS) await removeFile($, place.at('heard', name))
  }
}

const partsOf = (p: Piece) => Math.ceil(p.size / FILE_PART_BYTES)

async function run($: EngineInterface, place: Place, pieces: readonly Piece[]): Promise<Heard> {
  if (!(await programIsPinned($, place))) return { reason: 'failed' }
  // Named from its own folder: the program cannot read a path with letters outside the system's code page.
  const argv = [programPath(place), ...Object.entries(MODEL_FILES).map(([option, file]) => `--qwen3-asr-${option}=${MODEL.folder}/${file}`),
    ...LIMITS, THREADS, ...pieces.map(p => `heard/${p.fileId}.wav`)]
  const ran = await $.process.run(argv, { cwd: place.dir, timeoutMs: RUN_MS }).catch(() => undefined)
  const said = ran?.exitCode === 0 ? textsOf(ran.stdout) : []
  return said.length === pieces.length ? { text: joined(said) } : { reason: 'failed' }
}

/** The program prints one JSON line per file, in the order they were given. */
export function textsOf(stdout: string): string[] {
  return stdout.split(/\r?\n/).filter(line => line.startsWith('{')).map(line => String((JSON.parse(line) as { text?: unknown }).text ?? '').trim())
}

/** Pieces as one text: a space between them, none after a script written without any. */
export function joined(texts: readonly string[]): string {
  return texts.filter(Boolean).reduce((all, text) => all + (!all || /[\u3000-\u30ff\u4e00-\u9fff\uff00-\uffef]$/.test(all) ? '' : ' ') + text, '')
}
