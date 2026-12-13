import type { EngineInterface } from 'claude-code'
import type { Message } from '../src/vendor/deps.js'
import { b64urlEncode } from '../src/vendor/deps.js'
import { FILE_PART_BYTES } from '../src/files/uploads'
import { ENGINES, MODEL } from '../src/voice/release'
import { localStore } from './mirror-store'

// A Linux computer for voice typing's tests: its files by path with their
// size and SHA-256, curl writing what GitHub would send, tar laying down what
// the archive holds, and the program answering with made-up words. The place
// (voice/place.ts) is kept per process, so every test shares this one folder.

export const VOICE = '/home/me/.claude/plugins/data/afar/voice'
export const ENGINE = ENGINES['x86_64-unknown-linux-musl']
export const PROGRAM = `${VOICE}/${ENGINE.folder}/${ENGINE.program}`
const LIBRARY = `${VOICE}/${ENGINE.folder}/${ENGINE.library}`
export const ENGINE_PART = `${VOICE}/${ENGINE.folder}.part`
export const MODEL_PART = `${VOICE}/${MODEL.folder}.part`

type File = { size: number; sha256?: string; text?: string }
/** One run of curl: how many more bytes it brings (all of them when left out), and how it exits. */
export type Curl = { bytes?: number; code?: number; sha256?: string }

export type VoiceOptions = {
  /** Each run of curl in turn; whole downloads once they run out. */
  curls?: Curl[]
  /** The check before anything is fetched: 7 no space, 8 no tar. */
  check?: number
  /** `--help`'s exit code: 127 where the program cannot start. */
  help?: number
  machine?: { sysname: string; machine: string }
  /** What the program prints for a run on these WAV files. */
  says?: (wavs: string[]) => { exitCode?: number; stdout?: string } | Promise<{ exitCode?: number; stdout?: string }>
}

export function voiceComputer(options: VoiceOptions = {}) {
  const files = new Map<string, File>()
  const ran: string[][] = []
  const cwds: (string | undefined)[] = []
  const notes: string[] = []
  const slept: number[] = []
  const beats: (() => void)[] = []
  const curls = [...(options.curls ?? [])]
  const ok = (stdout = '') => ({ exitCode: 0, stdout, stderr: '' })
  const fail = (exitCode: number) => ({ exitCode, stdout: '', stderr: '' })
  const archiveOf = (url: string) => (url === MODEL.url ? MODEL : ENGINE)

  async function run(argv: readonly string[], init: { cwd?: string } = {}) {
    ran.push([...argv])
    cwds.push(init.cwd)
    const [program, ...args] = argv
    if (program === 'sh') {
      const [, script, , path] = args as string[]
      if (script!.startsWith('command -v tar')) return fail(options.check ?? 0)
      if (script!.includes('sha256sum')) {
        const file = files.get(path!)
        return file ? ok(`${file.sha256 ?? '0'.repeat(64)}  ${path}\n`) : fail(1)
      }
      return ok()
    }
    if (program === 'tar') {
      const part = `${init.cwd}/${args[1]}`
      if (part === ENGINE_PART) {
        files.set(PROGRAM, { size: 1, sha256: ENGINE.programSha256 })
        files.set(LIBRARY, { size: 1, sha256: ENGINE.librarySha256 })
      } else files.set(`${VOICE}/${MODEL.folder}/decoder.int8.onnx`, { size: 1 })
      return ok()
    }
    if (program === 'rm') {
      for (const path of [...files.keys()]) if (path === args.at(-1) || path.startsWith(args.at(-1) + '/')) files.delete(path)
      return ok()
    }
    if (program === PROGRAM && args[0] === '--help') return fail(options.help ?? 0)
    if (program === PROGRAM) return { ...ok(), ...await options.says?.(args.filter(a => a.endsWith('.wav'))) }
    return ok()
  }

  async function* spawn({ argv }: { argv: string[] }) {
    ran.push(argv)
    const path = argv[argv.indexOf('--output') + 1]!
    const archive = archiveOf(argv.at(-1)!)
    const next = curls.shift() ?? {}
    const before = files.get(path)?.size ?? 0
    const size = Math.min(archive.bytes, before + (next.bytes ?? archive.bytes))
    if (size > before) files.set(path, { size, sha256: next.sha256 ?? (size === archive.bytes ? archive.sha256 : '1'.repeat(64)) })
    yield { stream: 'stderr', text: '' }
    return { code: next.code ?? 0, signal: null }
  }

  const $ = {
    env: { get: async (name: string) => (name === 'HOME' ? '/home/me' : undefined) },
    fs: {
      read: async (path: string) => {
        const text = files.get(path)?.text
        if (text === undefined) throw new Error('ENOENT ' + path)
        return text
      },
      write: async (path: string, data: string | { base64: string }, how?: { ifVersion: number }) => {
        if (how && files.has(path)) return { isSet: false }
        files.set(path, typeof data === 'string' ? { size: data.length, text: data } : { size: atob(data.base64).length })
        return { isSet: true }
      },
      stat: async (path: string) => {
        const file = files.get(path)
        if (!file) throw new Error('ENOENT')
        return { kind: 'file', size: file.size, mtimeMs: Date.now() }
      },
      exists: async (path: string) => [...files.keys()].some(p => p === path || p.startsWith(path + '/')),
      list: async (dir: string) => [...files].filter(([p]) => p.startsWith(dir + '/') && !p.slice(dir.length + 1).includes('/'))
        .map(([p, file]) => ({ name: p.slice(dir.length + 1), kind: 'file', size: file.size, mtimeMs: Date.now() })),
      remove: async (path: string) => { if (!files.delete(path)) throw new Error('ENOENT') },
    },
    process: { run, spawn, hookEnv: async () => ({ CLAUDE_PLUGIN_DATA: VOICE.slice(0, -'/voice'.length) }) },
    session: {
      version: async () => ({ version: '2.1.346' }),
      machine: async () => options.machine ?? { sysname: 'Linux', machine: 'x86_64' },
    },
    store: localStore(),
    clock: {
      sleep: async (ms: number) => { slept.push(ms) },
      after: () => ({ cancel() {} }),
      every: (_ms: number, beat: () => void) => {
        beats.push(beat)
        return { cancel: () => { beats.splice(beats.indexOf(beat), 1) } }
      },
    },
    ui: { log: (text: string) => { notes.push(text) } },
  } as unknown as EngineInterface

  const commands = () => ran.map(([program, ...args]) => `${program!.split('/').at(-1)} ${args[0]}`)
  return { $, files, ran, cwds, notes, slept, beats, commands }
}

/** A recording's piece as a phone sends it: the parts, then what names it. */
export function piece(fileId: string, size: number) {
  const bytes = new Uint8Array(size).fill(7)
  const total = Math.ceil(size / FILE_PART_BYTES)
  const parts = Array.from({ length: total }, (_, index): Extract<Message, { type: 'file.chunk' }> => ({
    v: 1, type: 'file.chunk', sessionId: 's', fileId, index, total,
    data: b64urlEncode(bytes.slice(index * FILE_PART_BYTES, (index + 1) * FILE_PART_BYTES)),
  }))
  return { parts, named: { fileId, size } }
}
