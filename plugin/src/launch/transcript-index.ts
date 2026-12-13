import type { EngineInterface } from 'claude-code'
import { dataFolder } from '../browser/folders'
import { laterFacts, readRange, transcriptFacts, transcripts, type Conversation, type Facts } from '../accounts/transcripts'
import { features } from '../compat/features'
import { privateFolder } from '../compat/files'
import { contentHash } from '../compat/session'
import { lastActivity } from '../mirror/activity'
import { isOfProject, pathKey, projectOf, transcriptFolderName } from './places'
import type { ClaudeHome } from './projects'

// Every conversation of this session's profile with what a phone's list shows
// of it, kept by transcript file with the size and time the file had when it
// was read, and when the conversation last had real activity: the file's time
// moves when Claude Code starts or resumes a session, with no prompt or answer. A refresh reads only files that are new or changed, and of those
// only the start and the end (of one that grew, only what was added): the
// folder and the first prompt sit near the start, Claude Code's latest title
// near the end. Kept in this process and in a file in Afar's data folder, so a
// hub that moves to another session starts warm.

/** How much of a transcript's start and end is read. */
const HEAD = 64 * 1024
const TAIL = 64 * 1024
/** The largest transcript read whole on a build without ranged reads; a larger one is listed unread. */
const WHOLE_MOST = 4_000_000
/** Transcripts read at once. */
const BATCH = 16
/** How many entries the saved index keeps, the newest: one read of it stays well under 4 MiB. */
const SAVED_MOST = 6000
/** A refresh that ended this recently answers the next ask too, so a search typed letter by letter lists the folders once. */
const FRESH_MS = 3000
/** The saved index's shape: 2 added `activeAt`, so an index saved before is read again whole. */
const SAVED_VERSION = 2

export type Indexed = {
  sessionId: string
  file: string
  size: number
  /** The file's time when it was read, which tells whether it changed since. */
  usedAt: number
  /** When its newest prompt or answer was written (mirror/activity.ts); absent where the part read holds none. */
  activeAt?: number
  cwd?: string
  /** How its Claude Code was started (`cli`, `claude-desktop`, `sdk-cli` for `-p`). */
  entrypoint?: string
  title: string
  /** TITLE_RANK of the title. */
  rank: number
  /** Too large for this build to read: listed with no title, its folder from Claude Code's settings. */
  isUnread?: true
}

/** A refresh under way: `next` settles after each batch of files is read, `finished` when it is over. */
export type Refresh = { done: boolean; next: Promise<void>; finished: Promise<void> }

type Held = { refresh: Refresh; endedAt?: number }

/** The index of each profile this process answered for, by its Claude Code folder. */
const indexes = new Map<string, Map<string, Indexed>>()
/** A saved index being read, so refreshes that start together fill one index. */
const loads = new Map<string, Promise<Map<string, Indexed>>>()
/** Refreshes under way or fresh: a full one by the profile's Claude Code folder, a narrowed one by its transcript folders too. */
const refreshes = new Map<string, Held>()

/** The index as it stands now, entries read so far included. */
export function indexed(where: ClaudeHome): Indexed[] {
  return [...(indexes.get(where.config)?.values() ?? [])]
}

/**
 * Brings the index up to date with the profile's transcripts; one refresh at
 * a time, and a fresh one stands. With `paths`, only the transcripts of those
 * projects: a phone that narrowed its list to a few is not kept waiting on
 * every other one. A full refresh just over stands for a narrowed one, never
 * the other way round, and one still under way does not: it reads every
 * project before it is over.
 */
export function refreshIndex($: EngineInterface, where: ClaudeHome, paths?: readonly string[], now = Date.now()): Refresh {
  const scope = paths && transcriptFolders(paths, where.isWindows)
  const full = refreshes.get(where.config)
  if (scope && full?.refresh.done && isRecent(full, now)) return full.refresh
  const key = scope ? where.config + '\n' + [...scope].sort().join('\n') : where.config
  const known = refreshes.get(key)
  if (known && (!known.refresh.done || isRecent(known, now))) return known.refresh
  // Only those under way or fresh are kept: a phone may narrow its list many ways in one hub's life.
  for (const [other, old] of refreshes) if (old.refresh.done && !isRecent(old, now)) refreshes.delete(other)
  const refresh = startRefresh($, where, scope)
  const held: Held = { refresh }
  refreshes.set(key, held)
  void refresh.finished.then(() => { held.endedAt = Date.now() })
  return refresh
}

function isRecent(held: Held, now: number): boolean {
  return now - (held.endedAt ?? 0) < FRESH_MS
}

/** The transcript folders of these projects, by the name they compare by: Windows ignores case. */
function transcriptFolders(paths: readonly string[], isWindows: boolean): Set<string> {
  return new Set(paths.map(path => folderKey(transcriptFolderName(projectOf(path, isWindows)), isWindows)))
}

function folderKey(name: string, isWindows: boolean): string {
  return isWindows ? name.toLowerCase() : name
}

/** Forgets this process's refreshes, so the next ask refreshes at once, and with `entries` its indexes (not the saved files): for tests. */
export function forgetIndexes(entries = true): void {
  if (entries) {
    indexes.clear()
    loads.clear()
  }
  refreshes.clear()
}

/** The profile's index, read from its saved file once however many refreshes start together. */
function loadedIndex($: EngineInterface, where: ClaudeHome): Promise<Map<string, Indexed>> {
  const index = indexes.get(where.config)
  if (index) return Promise.resolve(index)
  let loading = loads.get(where.config)
  if (!loading) {
    loading = loadIndex($, where).then(loaded => {
      indexes.set(where.config, loaded)
      return loaded
    }).finally(() => loads.delete(where.config))
    loads.set(where.config, loading)
  }
  return loading
}

/** With `scope`, a refresh of the transcript folders it names alone, which forgets no conversation kept anywhere else. */
function startRefresh($: EngineInterface, where: ClaudeHome, scope?: ReadonlySet<string>): Refresh {
  let wake = () => {}
  const waiting = () => new Promise<void>(resolve => { wake = resolve })
  const refresh = { done: false, next: waiting() } as Refresh
  const batchRead = () => {
    const woken = wake
    refresh.next = waiting()
    woken()
  }
  const projects = scope && [...scope]
  const isWanted = (folder: string) => !projects || projects.some(project => isOfProject(folderKey(folder, where.isWindows), project))
  refresh.finished = (async () => {
    const index = await loadedIndex($, where)
    // A projects folder that could not be listed is no reason to forget every conversation: the index stays as it was.
    const [found, { rangedRead }] = await Promise.all([transcripts($, where, where.separator, true, isWanted), features($)])
    const present = new Set(found.map(c => c.file))
    let isChanged = false
    for (const file of index.keys()) {
      if (!present.has(file) && isWanted(folderOf(file, where.separator))) { index.delete(file); isChanged = true }
    }
    // The newest first: an answer given before the refresh ends holds those the person most likely wants.
    const stale = found.filter(c => { const e = index.get(c.file); return !e || e.size !== c.size || e.usedAt !== c.usedAt })
      .sort((a, b) => b.usedAt - a.usedAt)
    for (let i = 0; i < stale.length; i += BATCH) {
      await Promise.all(stale.slice(i, i + BATCH).map(async c => { index.set(c.file, await readEntry($, c, index.get(c.file), rangedRead)) }))
      isChanged = true
      batchRead()
    }
    if (isChanged) await saveIndex($, where, index)
  })().catch(() => {}).finally(() => {
    refresh.done = true
    wake()
  })
  return refresh
}

/** The name of the project folder a transcript is kept in. */
function folderOf(file: string, separator: string): string {
  const parts = file.split(separator)
  return parts[parts.length - 2] ?? ''
}

/** What a transcript says of its conversation, reading as little of it as can tell. */
async function readEntry($: EngineInterface, c: Conversation<ClaudeHome>, old: Indexed | undefined, rangedRead: boolean): Promise<Indexed> {
  const base = { sessionId: c.sessionId, file: c.file, size: c.size, usedAt: c.usedAt }
  // Grown since it was read: only what was added, whose title outranks the old one when Claude Code wrote it. Rows a
  // restart added hold no prompt or answer: the activity read before stands.
  if (old && !old.isUnread && rangedRead && c.size > old.size) {
    const from = Math.max(old.size, c.size - TAIL)
    const added = await readRange($, c.file, from, c.size - from)
    return entryOf(base, laterFacts(old, transcriptFacts(added)), lastActivity(added) ?? old.activeAt)
  }
  if (c.size <= HEAD + TAIL || (!rangedRead && c.size <= WHOLE_MOST)) {
    const whole = await $.fs.read(c.file).catch(() => '')
    return entryOf(base, transcriptFacts(whole), lastActivity(whole))
  }
  if (!rangedRead) return { ...base, title: '', rank: -1, isUnread: true }
  const [head, tail] = await Promise.all([readRange($, c.file, 0, HEAD), readRange($, c.file, c.size - TAIL, TAIL)])
  return entryOf(base, laterFacts(transcriptFacts(head), transcriptFacts(tail)), lastActivity(tail))
}

function entryOf(base: Pick<Indexed, 'sessionId' | 'file' | 'size' | 'usedAt'>, facts: Facts, activeAt: number | undefined): Indexed {
  return { ...base, ...(activeAt && { activeAt }), ...(facts.cwd && { cwd: facts.cwd }), ...(facts.entrypoint && { entrypoint: facts.entrypoint }),
    title: facts.title, rank: facts.rank }
}

/** The index as this process holds it, else as last saved: for a read that must not wait on a refresh. */
export async function knownIndex($: EngineInterface, where: ClaudeHome): Promise<ReadonlyMap<string, Indexed>> {
  return indexes.get(where.config) ?? await loadIndex($, where)
}

/**
 * When the newest of these conversations last had real activity: each as the
 * index read it where its file has not changed since, else from the file's end
 * now; a file with no prompt or answer there by its time. The newest files
 * first, and no further than a file older than what was found, as a row is
 * written before its file's time.
 */
export async function newestActivity($: EngineInterface, index: ReadonlyMap<string, Indexed>,
  files: readonly { file: string; size: number; usedAt: number }[]): Promise<number | undefined> {
  let newest: number | undefined
  for (const f of [...files].sort((a, b) => b.usedAt - a.usedAt)) {
    if (newest !== undefined && f.usedAt <= newest) break
    const known = index.get(f.file)
    const isCurrent = known !== undefined && !known.isUnread && known.size === f.size && known.usedAt === f.usedAt
    const at = (isCurrent ? known.activeAt : await tailActivity($, f.file, f.size)) ?? f.usedAt
    newest = Math.max(newest ?? 0, at)
  }
  return newest
}

/** The newest prompt or answer in a file's end: TAIL of it, or the whole of a small one where the build reads no ranges. */
async function tailActivity($: EngineInterface, file: string, size: number): Promise<number | undefined> {
  if ((await features($)).rangedRead) return lastActivity(await readRange($, file, Math.max(0, size - TAIL), Math.min(size, TAIL)))
  return size <= WHOLE_MOST ? lastActivity(await $.fs.read(file).catch(() => '')) : undefined
}

/** The saved index's file: in a folder only this user can open, one per profile. */
async function indexFile($: EngineInterface, where: ClaudeHome): Promise<string | undefined> {
  const data = await dataFolder($).catch(() => undefined)
  if (!data) return undefined
  const folder = data + where.separator + 'conversations'
  if (!(await privateFolder($, folder).catch(() => false))) return undefined
  return folder + where.separator + 'index-' + contentHash(pathKey(where.config, where.isWindows)) + '.json'
}

async function loadIndex($: EngineInterface, where: ClaudeHome): Promise<Map<string, Indexed>> {
  const index = new Map<string, Indexed>()
  const file = await indexFile($, where)
  if (!file) return index
  try {
    const saved = JSON.parse(await $.fs.read(file)) as { v?: unknown; entries?: unknown }
    if (saved?.v !== SAVED_VERSION || !Array.isArray(saved.entries)) return index
    for (const entry of saved.entries) if (isIndexed(entry)) index.set(entry.file, entry)
  } catch { /* None yet, or cut short by a write in another process: read again. */ }
  return index
}

async function saveIndex($: EngineInterface, where: ClaudeHome, index: Map<string, Indexed>): Promise<void> {
  const file = await indexFile($, where)
  if (!file) return
  const entries = [...index.values()].sort((a, b) => b.usedAt - a.usedAt).slice(0, SAVED_MOST)
  await $.fs.write(file, JSON.stringify({ v: SAVED_VERSION, entries })).catch(() => {})
}

function isIndexed(value: unknown): value is Indexed {
  const e = value as Partial<Indexed> | null
  const text = (v: unknown) => v === undefined || typeof v === 'string'
  return !!e && typeof e === 'object' && typeof e.sessionId === 'string' && typeof e.file === 'string' &&
    Number.isSafeInteger(e.size) && Number.isSafeInteger(e.usedAt) && typeof e.title === 'string' && Number.isInteger(e.rank) &&
    (e.activeAt === undefined || Number.isSafeInteger(e.activeAt)) &&
    text(e.cwd) && text(e.entrypoint) && (e.isUnread === undefined || e.isUnread === true)
}
