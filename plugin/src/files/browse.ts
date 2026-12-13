import type { EngineInterface } from 'claude-code'
import type { Message } from '../vendor/deps.js'
import { recentApi } from '../compat/session'
import { isHiddenName, isHiddenPath, joinPath, relativeTo } from './paths'
import { fileVerdict, place, refusalOf, sessionProject, type Project } from './project'

// The Files panel's lists (docs/phone-app.md): one folder of the session's
// project at a time, or the names that match a search, each entry checked
// against Claude Code's Read rules. Files Claude changed in the session are
// marked, read from the session's own transcript.

type Ask = Extract<Message, { type: 'files.get' }>
type List = Extract<Message, { type: 'files.list' }>
type Entry = List['entries'][number]
type Listed = { name: string; kind: string; size: number; mtimeMs?: number; isLink?: boolean }

/** Entries one folder lists; a larger folder says it was cut. */
export const LIST_MOST = 500
/** What one search may look through, how deep, and how many it answers. */
export const FIND_VISITS = 20_000
export const FIND_DEPTH = 16
export const FIND_MOST = 200
/** Changed files named in one answer. */
const CHANGED_MOST = 200
/** How far back the transcript is read for changed files: as far as a phone's history reads. */
const CHANGED_MESSAGES = 450
const EDIT_TOOLS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit'])

type Block = { type: string; name?: unknown; input?: unknown }

/** Files Claude's edits named in these messages, inside the folder, newest first. */
export function changedIn(messages: readonly { role: string; content: Block[] }[], project: Project): string[] {
  const found = new Set<string>()
  for (let m = messages.length - 1; m >= 0; m--) {
    const message = messages[m]!
    if (message.role !== 'assistant') continue
    for (const block of message.content) {
      if (block.type !== 'tool_use' || !EDIT_TOOLS.has(String(block.name))) continue
      const input = (block.input ?? {}) as { file_path?: unknown; notebook_path?: unknown }
      const path = typeof input.file_path === 'string' ? input.file_path : input.notebook_path
      if (typeof path !== 'string') continue
      const rel = relativeTo(project.root, path) ?? relativeTo(project.real, path)
      if (rel) found.add(rel)
    }
  }
  return [...found].slice(0, CHANGED_MOST)
}

/** Whether `rel` is a changed file or a folder that holds one. */
function isChanged(rel: string, changed: readonly string[]): boolean {
  return changed.some(path => path === rel || path.startsWith(rel + '/'))
}

function order(a: Entry, b: Entry): number {
  if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1
  return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
}

/**
 * An entry as a phone sees it, or undefined for one it may not: a link whose
 * target leaves the folder or is gone, a file the Read rules refuse, anything
 * that is neither a file nor a folder.
 */
/** Whether a name shows only with "show hidden": Git's files and packages, and in the home folder or a drive's root any dot folder. */
function isHiddenItem(project: Project, item: Listed): boolean {
  return isHiddenName(item.name) || (project.isWide === true && item.name.startsWith('.') && item.kind !== 'file')
}

async function entryOf($: EngineInterface, project: Project, dir: string, item: Listed, changed: readonly string[]): Promise<Entry | undefined> {
  const rel = dir ? `${dir}/${item.name}` : item.name
  let kind = item.kind
  let size = item.size
  let mtimeMs = item.mtimeMs
  if (item.isLink || kind === 'other') {
    const placed = await place($, project, rel)
    if (typeof placed === 'string') return undefined
    ;({ kind, size, mtimeMs } = placed.stat)
    if (await fileVerdict($, project, [placed.path, placed.real]) === 'deny') return undefined
  } else if (await fileVerdict($, project, [joinPath(project.root, rel)]) === 'deny') return undefined
  if (kind !== 'file' && kind !== 'dir') return undefined
  return {
    name: item.name, path: rel, kind: kind === 'dir' ? 'folder' : 'file',
    ...(kind === 'file' && { size }),
    ...(mtimeMs && { mtimeMs: Math.floor(mtimeMs) }),
    ...(isChanged(rel, changed) && { isChanged: true }),
    ...(isHiddenItem(project, item) && { isHidden: true }),
  }
}

async function listFolder($: EngineInterface, project: Project, m: Ask, changed: readonly string[]): Promise<Omit<List, 'v' | 'type' | 'sessionId' | 'requestId'>> {
  const path = m.path ?? ''
  const placed = await place($, project, path)
  if (typeof placed === 'string') return { path, entries: [], reason: placed }
  if (placed.stat.kind !== 'dir') return { path, entries: [], reason: 'missing' }
  // A folder the rules do not allow is not opened: Claude Code would refuse it, or ask first.
  const refused = path ? refusalOf(await fileVerdict($, project, [placed.path, placed.real])) : undefined
  if (refused) return { path, entries: [], reason: refused }
  const items = await $.fs.list(placed.real).catch(() => undefined) as Listed[] | undefined
  if (!items) return { path, entries: [], reason: 'unreadable' }
  const shown = items.filter(item => m.showHidden || !isHiddenItem(project, item))
  const entries: Entry[] = []
  for (const item of shown) {
    const entry = await entryOf($, project, path, item, changed)
    if (entry) entries.push(entry)
  }
  entries.sort(order)
  return { path, entries: entries.slice(0, LIST_MOST), ...(entries.length > LIST_MOST && { truncated: true }) }
}

/**
 * Names holding the query anywhere in the folder, breadth first so the
 * nearest come first. Links are not followed into, so a loop cannot hold it.
 */
async function findNames($: EngineInterface, project: Project, m: Ask, changed: readonly string[]): Promise<Omit<List, 'v' | 'type' | 'sessionId' | 'requestId'>> {
  const query = (m.query ?? '').trim().toLowerCase()
  const found: Entry[] = []
  const queue: { rel: string; depth: number }[] = [{ rel: '', depth: 0 }]
  let visits = 0
  let isCut = false
  while (queue.length && !isCut) {
    const { rel, depth } = queue.shift()!
    // A folder the rules do not allow hides what is in it too.
    if (rel && await fileVerdict($, project, [joinPath(project.root, rel)]) !== 'allow') continue
    const items = await $.fs.list(joinPath(project.real, rel)).catch(() => [] as Listed[]) as Listed[]
    for (const item of items) {
      if (++visits > FIND_VISITS) { isCut = true; break }
      if (!m.showHidden && isHiddenItem(project, item)) continue
      const path = rel ? `${rel}/${item.name}` : item.name
      if (item.kind === 'dir' && !item.isLink && depth < FIND_DEPTH) queue.push({ rel: path, depth: depth + 1 })
      if (!item.name.toLowerCase().includes(query)) continue
      const entry = await entryOf($, project, rel, item, changed)
      if (!entry) continue
      found.push(entry)
      if (found.length >= FIND_MOST) { isCut = true; break }
    }
  }
  return { path: '', query: m.query ?? '', entries: found, ...(isCut && { truncated: true }) }
}

/** The answer to a phone's `files.get`: a folder's entries, or the names matching a search. */
export async function filesList($: EngineInterface, m: Ask): Promise<List> {
  const project = await sessionProject($)
  const edited = changedIn(await recentApi($, CHANGED_MESSAGES).catch(() => []) as { role: string; content: Block[] }[], project)
    .filter(rel => m.showHidden || !(isHiddenPath(rel) || (project.isWide && rel.split('/').slice(0, -1).some(part => part.startsWith('.')))))
  // A changed file the rules or the built-in list refuse is not named either.
  const changed: string[] = []
  for (const rel of edited) if (await fileVerdict($, project, [joinPath(project.root, rel)]) !== 'deny') changed.push(rel)
  const listed = m.query?.trim() ? await findNames($, project, m, changed) : await listFolder($, project, m, changed)
  return { v: 1, type: 'files.list', sessionId: m.sessionId, requestId: m.requestId, ...listed, changed,
    ...(project.isHome && { isHome: true }) }
}
