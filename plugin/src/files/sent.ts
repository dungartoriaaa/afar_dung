import type { EngineInterface } from 'claude-code'
import type { Message } from '../vendor/deps.js'
import { recentApi } from '../compat/session'
import { separatorOf } from './paths'
import type { Placed, Refusal } from './project'

// Files Claude sent the person with Claude Desktop's SendUserFile tool, which a
// phone shows as a card under their caption, each opened by its absolute path.
// Such a file often lies outside the project (a scratchpad, another folder):
// a path outside is served only when it lands, exactly, where a file this
// session's SendUserFile calls named and delivered lands (download.ts).

type Step = Extract<Message, { type: 'step.update' }>
export type Sent = NonNullable<Step['sent']>
type Block = { type: string; id?: unknown; name?: unknown; input?: unknown; tool_use_id?: unknown; is_error?: unknown }

/** Claude Desktop's tool that hands the person files: `{ files: string[], caption?: string }`. */
export const SEND_TOOL = 'SendUserFile'
/** Files one card names. */
const CARD_MOST = 20
/** Files of the session a download is matched against, newest first. */
const SENT_MOST = 200
/** How far back the transcript is read for files the session sent: as far as a phone's history reads. */
const SENT_MESSAGES = 450

/** The paths a SendUserFile call's input names, as given: absolute, or relative to the session's folder. */
export function namedFiles(input: unknown): string[] {
  const files = input && typeof input === 'object' ? (input as { files?: unknown }).files : undefined
  if (!Array.isArray(files)) return []
  return files.filter((path): path is string => typeof path === 'string' && path.trim() !== '').slice(0, CARD_MOST)
}

export function fileName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path
}

/** A network share or device path (`\\server\share`, `//server/x`, `\\.\pipe`): never looked up, so no look leaves the computer. */
export function isNetwork(path: string): boolean {
  return /^[\\/]{2}/.test(path)
}

/** A drive or a root: a path that names its place without the session's folder. */
export function isAbsolute(path: string): boolean {
  return !isNetwork(path) && (/^[A-Za-z]:[\\/]/.test(path) || path.startsWith('/'))
}

/** `path` as given when absolute (or a network path), else joined to `cwd` with the cwd's separator. */
export function absolutePath(path: string, cwd: string): string {
  if (isAbsolute(path) || isNetwork(path) || !cwd) return path
  const sep = separatorOf(cwd)
  const rel = path.replace(/^\.[\\/]+/, '').replace(/[\\/]+/g, sep)
  return (cwd.endsWith(sep) ? cwd : cwd + sep) + rel
}

/** What a finished call's row carries before the disk is read: its caption, and each file by the path given and its name. */
export function sentOf(input: unknown): Sent | undefined {
  const files = namedFiles(input)
  if (!files.length) return undefined
  const caption = (input as { caption?: unknown }).caption
  return {
    files: files.map(path => ({ path, name: fileName(path) })),
    ...(typeof caption === 'string' && caption.trim() && { caption: caption.trim() }),
  }
}

/** A row's card with each file's absolute path, and its size where the disk says; any other row as it is. */
export async function withSentFiles<T extends Message>($: EngineInterface, row: T): Promise<T> {
  if (row.type !== 'step.update' || !row.sent) return row
  const cwd = await $.session.cwd().catch(() => '')
  const files = await Promise.all(row.sent.files.map(async file => {
    const path = absolutePath(file.path, cwd)
    const stat = isNetwork(path) ? undefined : await $.fs.stat(path, { resolve: true }).catch(() => undefined)
    return { ...file, path, ...(stat?.kind === 'file' && { size: stat.size }) }
  }))
  return { ...row, sent: { ...row.sent, files } }
}

/**
 * Files this session's SendUserFile calls named and delivered (answered, and
 * not with an error), absolute, newest first. A refused or failed call sent nothing.
 */
export function deliveredIn(messages: readonly { role: string; content: Block[] }[], cwd: string): string[] {
  const answered = new Set<string>()
  for (const message of messages) {
    if (message.role !== 'user') continue
    for (const block of message.content) {
      if (block.type === 'tool_result' && typeof block.tool_use_id === 'string' && block.is_error !== true) answered.add(block.tool_use_id)
    }
  }
  const found = new Set<string>()
  for (let m = messages.length - 1; m >= 0 && found.size < SENT_MOST; m--) {
    const message = messages[m]!
    if (message.role !== 'assistant') continue
    for (const block of message.content) {
      if (block.type !== 'tool_use' || block.name !== SEND_TOOL || typeof block.id !== 'string' || !answered.has(block.id)) continue
      for (const path of namedFiles(block.input)) if (!isNetwork(path)) found.add(absolutePath(path, cwd))
    }
  }
  return [...found]
}

type Stat = Placed['stat']

/** Where a path lands on disk, or undefined when it does not, or the rules hid where. */
async function landing($: EngineInterface, path: string): Promise<(Stat & { realPath: string }) | undefined> {
  const stat = await $.fs.stat(path, { resolve: true }).catch(() => undefined) as Stat | undefined
  return stat?.realPath ? { ...stat, realPath: stat.realPath } : undefined
}

/**
 * Where an absolute path a phone asked for lands, when that is exactly where a
 * file this session sent lands: both canonical paths compared whole, never a
 * folder that holds one. Anything else is outside, whether or not it exists; a
 * sent file gone since is missing.
 */
export async function placeSent($: EngineInterface, path: string): Promise<Placed | Refusal> {
  if (!isAbsolute(path) || /[\u0000-\u001f]/.test(path)) return 'outside'
  const cwd = await $.session.cwd().catch(() => '')
  const sent = deliveredIn(await recentApi($, SENT_MESSAGES).catch(() => []) as { role: string; content: Block[] }[], cwd)
  if (!sent.length) return 'outside'
  const asked = await landing($, path)
  if (asked) {
    for (const file of sent) {
      if ((await landing($, file))?.realPath === asked.realPath) return { path, real: asked.realPath, stat: asked }
    }
  }
  return !asked && sent.includes(path) ? 'missing' : 'outside'
}
