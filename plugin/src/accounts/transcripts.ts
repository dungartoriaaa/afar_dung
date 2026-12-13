import type { EngineInterface } from 'claude-code'
import { features } from '../compat/features'
import { copyFile, createNew, removeEmptyFolder, removeFile, sameFiles } from '../compat/files'
import { transcriptFolderName } from '../launch/places'
import { lastName } from '../launch/projects'
import { registry } from '../mirror/registry'
import { unframed } from '../views/prompt'
import type { Profile } from './profiles'
import type { AccountRoots } from './roots'

// Conversations kept by other profiles, and bringing one over: Claude Code
// keeps each as `<profile>/projects/<project folder>/<session id>.jsonl`, with
// its subagents and saved tool output in a folder of the same id beside it.

/** A session id as Claude Code names its transcript. */
export const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TRANSCRIPT = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/i
/** How many conversations `/afar sessions` lists, and how many project folders it looks in per profile. */
const MOST = 30
const FOLDERS_MOST = 400
const TITLE_MOST = 80
/** The largest transcript read whole; past it, its first and last MiB where the build reads ranges. */
const WHOLE_MOST = 4_000_000
const EDGE = 1024 * 1024
/** How deep and how many files a session's own folder may hold before it is not copied. */
const DEPTH_MOST = 4
const FILES_MOST = 2000

/** `$.fs.read` with a range, as 2.1.328 declares it. */
type RangedText = { read(path: string, options: { offset: number; length: number }): Promise<string> }

/** Where conversations are kept: a profile, or any Claude Code folder with its settings file. */
export type Holder = Pick<Profile, 'config' | 'settingsFile'>

export type Conversation<P extends Holder = Profile> = {
  profile: P
  sessionId: string
  /** Its project's transcript folder, `<profile>/projects/<name>`. */
  folder: string
  file: string
  usedAt: number
  size: number
}

/** `entrypoint`: how its Claude Code was started, as the transcript says (`cli`, `sdk-cli` for `-p`, `claude-desktop`). */
export type Listed<P extends Holder = Profile> = Conversation<P> & { title: string; cwd?: string; entrypoint?: string }

/** Text Claude Code wraps in its own tags (a slash command, its output, a note, a task's report), or an interruption: never a prompt. */
const NOT_ASKED = /^\s*(<(command-|local-command|system-reminder|bash-|user-memory-input|task-notification|cross-session)|\[Request interrupted)/

/** A prompt's text, unless it is a slash command, its output, or Claude Code's own note; a phone's prompt without Afar's frame. */
function promptText(content: unknown): string | undefined {
  const text = typeof content === 'string' ? content
    : Array.isArray(content) ? content.filter(b => b?.type === 'text' && typeof b.text === 'string').map(b => b.text as string).join(' ')
    : ''
  return text.trim() && !NOT_ASKED.test(text) ? unframed(text) : undefined
}

/** A row the person typed: not Claude Code's own note, a subagent's, a compaction's summary, a tool's result, nor another session's or plugin's message. */
function isPrompt(row: Record<string, unknown>): boolean {
  if (row.type !== 'user' || row.isMeta || row.isSidechain || row.isCompactSummary || row.isVisibleInTranscriptOnly) return false
  if (row.toolUseResult !== undefined) return false
  const origin = row.origin as { kind?: unknown; name?: unknown } | undefined
  return origin === undefined || origin.kind === 'human' || (origin.kind === 'plugin' && origin.name === 'afar')
}

/**
 * Where a title came from, the higher the better: the name the person gave the
 * conversation, Claude Code's own title (what Claude Desktop shows), a
 * summary, its first prompt, else the last prompt Claude Code noted.
 */
export const TITLE_RANK = { custom: 4, ai: 3, summary: 2, first: 1, last: 0, none: -1 } as const

/** What a part of a transcript says of its conversation; `rank` is TITLE_RANK.none where it names no title. */
export type Facts = { cwd?: string; entrypoint?: string; title: string; rank: number }

/** Rows worth parsing once the folder is known: titles, summaries and the last prompt (a first prompt is looked for in user rows). */
const TITLED = /custom-title|ai-title|"summary"|last-prompt/

/** Whitespace made single spaces, and at most TITLE_MOST characters, never cutting a character in two. */
function shortTitle(text: string): string {
  const title = text.replace(/\s+/g, ' ').trim()
  if (title.length <= TITLE_MOST) return title
  const end = /[\ud800-\udbff]/.test(title[TITLE_MOST - 2]!) ? TITLE_MOST - 2 : TITLE_MOST - 1
  return title.slice(0, end) + '…'
}

/**
 * What a transcript, or the part of one that was read, says: where the
 * conversation ran, how its Claude Code was started, and its best title.
 * Only rows that can say something are parsed, so a large tool output costs a
 * substring test, not a parse.
 */
export function transcriptFacts(text: string): Facts {
  let cwd: string | undefined
  let entrypoint: string | undefined
  let title = ''
  let rank: number = TITLE_RANK.none
  // A later title replaces an earlier one of its kind; the first prompt stays the first.
  const offer = (candidate: unknown, at: number) => {
    const shown = typeof candidate === 'string' ? shortTitle(candidate) : ''
    if (shown && (at > rank || (at === rank && at !== TITLE_RANK.first))) { title = shown; rank = at }
  }
  for (const line of text.split('\n')) {
    if (cwd && !TITLED.test(line) && !(rank < TITLE_RANK.first && line.includes('"user"'))) continue
    let row: Record<string, unknown>
    try {
      row = JSON.parse(line) as Record<string, unknown>
    } catch {
      continue // A blank line, or one cut at a range's edge.
    }
    if (!row || typeof row !== 'object') continue
    if (!cwd && typeof row.cwd === 'string' && row.cwd) cwd = row.cwd
    if (!entrypoint && typeof row.entrypoint === 'string' && row.entrypoint) entrypoint = row.entrypoint
    if (row.type === 'custom-title') offer(row.customTitle, TITLE_RANK.custom)
    else if (row.type === 'ai-title') offer(row.aiTitle, TITLE_RANK.ai)
    else if (row.type === 'summary') offer(row.summary, TITLE_RANK.summary)
    else if (row.type === 'last-prompt') offer(promptText(row.lastPrompt), TITLE_RANK.last)
    else if (rank < TITLE_RANK.first && isPrompt(row)) offer(promptText((row.message as { content?: unknown } | undefined)?.content), TITLE_RANK.first)
  }
  return { ...(cwd && { cwd }), ...(entrypoint && { entrypoint }), title, rank }
}

/**
 * The facts of an earlier part and a later one together: the folder and how
 * it started from the earlier, a title of Claude Code's from the later when it
 * ranks as high, and a prompt only where the earlier part had none.
 */
export function laterFacts(earlier: Facts, later: Facts): Facts {
  const cwd = earlier.cwd ?? later.cwd
  const entrypoint = earlier.entrypoint ?? later.entrypoint
  const takes = later.rank >= TITLE_RANK.summary ? later.rank >= earlier.rank
    : later.rank === TITLE_RANK.first ? earlier.rank < TITLE_RANK.first
    : later.rank === TITLE_RANK.last && earlier.rank <= TITLE_RANK.last
  const { title, rank } = takes ? later : earlier
  return { ...(cwd && { cwd }), ...(entrypoint && { entrypoint }), title, rank }
}

/**
 * Where the conversation ran and what to call it: the name the person gave
 * it, else Claude Code's, else a summary, else its first prompt.
 */
export function conversationInfo(text: string): { title: string; cwd?: string; entrypoint?: string } {
  const { cwd, entrypoint, title } = transcriptFacts(text)
  return { title, ...(cwd && { cwd }), ...(entrypoint && { entrypoint }) }
}

/**
 * The conversations a profile holds: one per transcript, any project, in the
 * FOLDERS_MOST project folders changed last. With `isStrict`, a projects
 * folder that is there but cannot be listed throws rather than reading as empty.
 * With `isWanted`, only the project folders it takes by name are listed.
 */
export async function transcripts<P extends Holder>($: EngineInterface, profile: P, separator: string,
  isStrict = false, isWanted: (folder: string) => boolean = () => true): Promise<Conversation<P>[]> {
  const projects = profile.config + separator + 'projects'
  const listing = $.fs.list(projects).catch(async (error: unknown) => {
    if (isStrict && await $.fs.exists(projects).catch(() => true)) throw error
    return []
  })
  const folders = (await listing).filter(e => e.kind === 'dir' && isWanted(e.name))
    .sort((a, b) => (b.mtimeMs ?? 0) - (a.mtimeMs ?? 0)).slice(0, FOLDERS_MOST)
  const found = await Promise.all(folders.map(async ({ name }) => {
    const folder = projects + separator + name
    return (await $.fs.list(folder).catch(() => [])).flatMap((e): Conversation<P>[] => {
      const id = e.kind === 'file' ? TRANSCRIPT.exec(e.name)?.[1] : undefined
      return id ? [{ profile, sessionId: id, folder, file: folder + separator + e.name, usedAt: Math.floor(e.mtimeMs ?? 0), size: e.size ?? 0 }] : []
    })
  }))
  return found.flat()
}

/** Its title and folder, from as much of the transcript as one read takes. */
async function describe<P extends Holder>($: EngineInterface, conversation: Conversation<P>): Promise<Listed<P>> {
  let text = ''
  if (conversation.size <= WHOLE_MOST) text = await $.fs.read(conversation.file).catch(() => '')
  else if ((await features($)).rangedRead) {
    const tail = Math.max(0, conversation.size - EDGE)
    text = await readRange($, conversation.file, 0, EDGE) + '\n' + await readRange($, conversation.file, tail, EDGE)
  }
  return { ...conversation, ...conversationInfo(text) }
}

/** `length` bytes of a file from `offset`, as text ('' where it cannot be read), on a build with ranged reads (features.rangedRead). */
export function readRange($: EngineInterface, file: string, offset: number, length: number): Promise<string> {
  return ($.fs as unknown as RangedText).read(file, { offset, length }).catch(() => '')
}

/** The folder a project's transcripts belong to, by its name in the profile's settings, for a transcript too large to read. */
async function recordedFolder($: EngineInterface, conversation: Conversation<Holder>, isWindows: boolean): Promise<string | undefined> {
  try {
    const settings = JSON.parse(await $.fs.read(conversation.profile.settingsFile)) as { projects?: Record<string, unknown> }
    const name = lastName(conversation.folder, isWindows)
    return Object.keys(settings.projects ?? {}).find(path => transcriptFolderName(path) === name)
  } catch {
    return undefined
  }
}

/**
 * Each conversation with its title and folder, the folder from the profile's
 * settings for one too large to read. A transcript with nothing asked in it
 * yet is no conversation; one too large to read still is.
 */
export async function described<P extends Holder>($: EngineInterface, conversations: readonly Conversation<P>[],
  isWindows: boolean): Promise<Listed<P>[]> {
  const listed = await Promise.all(conversations.map(async c => {
    const shown = await describe($, c)
    if (shown.cwd || c.size <= WHOLE_MOST) return shown
    const cwd = await recordedFolder($, c, isWindows)
    return cwd ? { ...shown, cwd } : shown
  }))
  return listed.filter(c => c.title || c.size > WHOLE_MOST)
}

/** The newest conversations of every profile but this one, each with a title or a first prompt. */
export async function otherConversations($: EngineInterface, roots: AccountRoots, profiles: readonly Profile[]): Promise<Listed[]> {
  const { separator } = roots.current
  const all = (await Promise.all(profiles.filter(p => !p.isCurrent).map(p => transcripts($, p, separator)))).flat()
  const newest = all.sort((a, b) => b.usedAt - a.usedAt).slice(0, MOST)
  return described($, newest, roots.current.isWindows)
}

/** The transcript of `sessionId` in `profile`, not read yet; an id that is not a session id is never looked for. */
export async function locate<P extends Holder>($: EngineInterface, profile: P, separator: string,
  sessionId: string): Promise<Conversation<P> | undefined> {
  if (!SESSION_ID.test(sessionId)) return undefined
  const projects = profile.config + separator + 'projects'
  const folders = (await $.fs.list(projects).catch(() => [])).filter(e => e.kind === 'dir').map(e => projects + separator + e.name)
  // Every project folder looked in at once, a batch at a time: one by one, each engine call waited
  // its turn on a busy session's main thread, and a profile with many projects took seconds.
  for (let at = 0; at < folders.length; at += LOCATE_BATCH) {
    const found = await Promise.all(folders.slice(at, at + LOCATE_BATCH).map(async folder => {
      const file = folder + separator + sessionId + '.jsonl'
      const stat = await $.fs.stat(file).catch(() => undefined)
      return stat?.kind === 'file' ? { profile, sessionId, folder, file, usedAt: Math.floor(stat.mtimeMs), size: stat.size } : undefined
    }))
    const first = found.find(c => c !== undefined)
    if (first) return first
  }
  return undefined
}

/** Project folders looked in at once for a conversation's transcript. */
const LOCATE_BATCH = 32

/** The conversation `sessionId` in a profile other than `exceptId`, the current one first if it holds it. */
export async function findConversation($: EngineInterface, roots: AccountRoots, profiles: readonly Profile[], sessionId: string,
  exceptId?: string): Promise<Listed | undefined> {
  const order = [...profiles].sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent)).filter(p => p.id !== exceptId)
  for (const profile of order) {
    const found = await locate($, profile, roots.current.separator, sessionId)
    if (found) return describe($, found)
  }
  return undefined
}

/** The files and folders inside `folder`, by path relative to it, deepest folders first (each listed after its own); undefined past the limits or on a link. */
export async function inside($: EngineInterface, folder: string, separator: string): Promise<{ files: string[]; folders: string[] } | undefined> {
  const files: string[] = []
  const folders: string[] = []
  async function walk(relative: string, depth: number): Promise<boolean> {
    const entries = await $.fs.list(relative ? folder + separator + relative : folder).catch(() => [])
    for (const entry of entries) {
      const path = relative ? relative + separator + entry.name : entry.name
      if (entry.isLink || entry.kind === 'other') return false
      if (entry.kind === 'file') files.push(path)
      else if (depth >= DEPTH_MOST || !(await walk(path, depth + 1))) return false
      else folders.push(path)
      if (files.length > FILES_MOST) return false
    }
    return true
  }
  if (!(await $.fs.stat(folder).then(s => s.kind === 'dir', () => false))) return { files, folders }
  return (await walk('', 1)) ? { files, folders } : undefined
}

export type Outcome = 'copied' | 'moved' | 'kept'
export type BringRefusal = 'exists' | 'running' | 'failed'

/**
 * Whether the session may be running: Afar's registry lists its process alive,
 * or cannot be read. A running session keeps writing its transcript.
 */
export async function mayBeRunning($: EngineInterface, sessionId: string): Promise<boolean> {
  const live = await registry($).read().catch(() => undefined)
  return !live || live.some(m => m.summary.sessionId === sessionId)
}

/**
 * Copies the conversation into `target`'s same project folder, every file
 * checked byte for byte. A move then keeps a backup, checked the same way,
 * and removes the original: its own folder first, its transcript last, so a
 * removal that fails leaves the conversation whole where it was ("kept").
 * A running session is never moved, only copied: its process still writes
 * the transcript. The target's transcript name is taken first, by one run
 * alone, so two runs at once never copy over or take back each other's files.
 */
export async function bringOver($: EngineInterface, roots: AccountRoots, conversation: Conversation, target: Profile,
  mode: 'copy' | 'move', now = Date.now()): Promise<{ outcome: Outcome; backup?: string } | { reason: BringRefusal }> {
  const { separator } = roots.current
  const { sessionId } = conversation
  if (mode === 'move' && await mayBeRunning($, sessionId)) return { reason: 'running' }
  const into = target.config + separator + 'projects' + separator + lastName(conversation.folder, separator === '\\')
  const claim = into + separator + sessionId + '.jsonl'
  if (!(await createNew($, claim))) return { reason: await $.fs.exists(claim).catch(() => false) ? 'exists' : 'failed' }
  // What this run made, and only that, is taken back when it fails.
  const made = [claim]
  const fail = async (reason: BringRefusal) => {
    for (const path of made) await removeFile($, path)
    return { reason }
  }
  const own = await inside($, conversation.folder + separator + sessionId, separator)
  if (!own) return fail('failed')
  const relative = [...own.files.map(f => sessionId + separator + f), sessionId + '.jsonl']
  for (const path of relative) {
    const from = conversation.folder + separator + path
    const to = into + separator + path
    if (to !== claim) {
      // A file already there is not this run's: the target holds part of the conversation, which is not copied over.
      if (await $.fs.exists(to).catch(() => true)) return fail('exists')
      made.push(to)
    }
    if (!(await copyFile($, from, to)) || !(await sameFiles($, from, to))) return fail('failed')
  }
  if (mode === 'copy') return { outcome: 'copied' }
  const backup = roots.backups + separator + new Date(now).toISOString().replace(/[:.]/g, '-') + '-' + sessionId
  for (const path of relative) {
    const from = conversation.folder + separator + path
    if (!(await copyFile($, from, backup + separator + path)) || !(await sameFiles($, from, backup + separator + path))) {
      return { outcome: 'kept' }
    }
  }
  for (const path of relative.slice(0, -1)) await removeFile($, conversation.folder + separator + path)
  for (const folder of [...own.folders, '']) {
    await removeEmptyFolder($, conversation.folder + separator + sessionId + (folder ? separator + folder : ''))
  }
  await removeFile($, conversation.file)
  const isGone = !(await $.fs.exists(conversation.file).catch(() => true))
  return { outcome: isGone ? 'moved' : 'kept', backup }
}
