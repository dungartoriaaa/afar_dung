import type { EngineInterface } from 'claude-code'
import type { Message } from '../vendor/deps.js'
import { features } from '../compat/features'
import { isPlainRelative } from './paths'
import { fileVerdict, place, refusalOf, sessionProject } from './project'
import { placeSent } from './sent'
import { FILE_BYTES_MAX, FILE_PART_BYTES } from './uploads'

// A file of the project folder to a phone (docs/phone-app.md): read in parts
// as large as a phone's photos travel in, each sealed like every other message.

type Ask = Extract<Message, { type: 'file.get' }>
type Reply = Extract<Message, { type: 'file.chunk' | 'file.refused' }>
type RangedRead = { read(path: string, options: { as: 'bytes'; offset: number; length: number }): Promise<{ base64: string }> }

/** Without ranged reads (before 2.1.328) a file is read whole, and one read takes 4 MiB. */
const WHOLE_MOST = 4 * 1024 * 1024
/** Files one device may be sent at once; another asked meanwhile is refused as busy. */
export const SENDING_MOST = 2
/** How long a download waits on a busy relay before giving up, and how often it looks again. */
const BUSY_WAIT_MOST_MS = 10 * 60_000
const BUSY_LOOK_MS = 5_000

/**
 * Waits while the relay's day or this computer's share is busy, as live rows
 * pause then; false when it stayed busy past the most a download waits.
 */
export async function waitWhileBusy(isBusy: () => Promise<boolean>, sleep: (ms: number) => Promise<void>, most = BUSY_WAIT_MOST_MS): Promise<boolean> {
  for (let waited = 0; await isBusy(); waited += BUSY_LOOK_MS) {
    if (waited >= most) return false
    await sleep(BUSY_LOOK_MS)
  }
  return true
}

function urlSafe(base64: string): string {
  return base64.replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
}

/**
 * Answers a phone's `file.get`, part by part as each is read, so a large file
 * never waits whole in memory: a file inside the folder that the Read rules
 * allow, or one this session sent the person (files/sent.ts) that no deny rule
 * keeps back, up to the most a phone takes; anything else is refused with why.
 */
export async function sendFile($: EngineInterface, m: Ask, send: (reply: Reply) => void,
  mayGo: () => Promise<boolean> = async () => true): Promise<boolean> {
  const refuse = (reason: string) => {
    send({ v: 1, type: 'file.refused', sessionId: m.sessionId, fileId: m.fileId, reason })
    return false
  }
  const project = await sessionProject($)
  // A relative path names a file of the project; an absolute one, only a file the session sent.
  const isSent = !isPlainRelative(m.path)
  const placed = isSent ? await placeSent($, m.path) : await place($, project, m.path)
  if (typeof placed === 'string') return refuse(placed)
  if (placed.stat.kind !== 'file') return refuse('missing')
  // Only a file Claude Code would read without asking: an ask rule is a refusal here, as no one is there to answer.
  // A file Claude sent is the person's already, by a call Claude Code allowed: a deny rule or a built-in secret still keeps it.
  const verdict = await fileVerdict($, project, [placed.path, placed.real])
  const refused = isSent ? (verdict === 'deny' ? 'denied' : undefined) : refusalOf(verdict)
  if (refused) return refuse(refused)
  const size = placed.stat.size
  const { rangedRead } = await features($)
  if (size > FILE_BYTES_MAX || (!rangedRead && size > WHOLE_MOST)) return refuse('too-large')
  const total = Math.max(1, Math.ceil(size / FILE_PART_BYTES))
  const part = (index: number, data: string): Reply =>
    ({ v: 1, type: 'file.chunk', sessionId: m.sessionId, fileId: m.fileId, index, total, data })
  // The engine reads by name, with no handle kept between ranges: after each read the file must still
  // be the one checked, at the same place, size and time, or what was read could be another file's.
  const isSame = async () => {
    const now = await $.fs.stat(placed.path, { resolve: true }).catch(() => undefined)
    return now?.kind === 'file' && now.realPath === placed.real && now.size === size && now.mtimeMs === placed.stat.mtimeMs
  }
  try {
    if (!rangedRead) {
      const { base64 } = await $.fs.read(placed.real, { as: 'bytes' })
      if (!(await isSame())) return refuse('changed')
      const url = urlSafe(base64)
      const chars = (FILE_PART_BYTES / 3) * 4
      for (let index = 0; index < total; index++) {
        if (!(await mayGo())) return refuse('busy')
        send(part(index, url.slice(index * chars, (index + 1) * chars)))
      }
      return true
    }
    for (let index = 0; index < total; index++) {
      if (!(await mayGo())) return refuse('busy')
      const { base64 } = await ($.fs as unknown as RangedRead).read(placed.real,
        { as: 'bytes', offset: index * FILE_PART_BYTES, length: FILE_PART_BYTES })
      if (!(await isSame())) return refuse('changed')
      send(part(index, urlSafe(base64)))
    }
    return true
  } catch {
    return refuse('unreadable')
  }
}
