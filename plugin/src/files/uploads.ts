import type { EngineInterface } from 'claude-code'
import type { Message } from '../vendor/deps.js'
import { createFromBase64Files, removeFile } from '../compat/files'
import { photoFolders } from '../mirror/media'
import { createFolder, type CreatedPath } from './created'
import { dayFolder, joinPath, numberedName, relativeTo, safeFileName } from './paths'
import { place, sessionProject, type Project } from './project'

// Files a phone attaches to a prompt (docs/phone-app.md). They travel as
// photos do, in parts written to disk at once by whichever process holds the
// inbox, in this install's private temp folder. The prompt's own session then
// saves each in its project folder, under `uploads/<day>/`, never over a file
// already there, and names the saved paths in the prompt for Claude.

type Chunk = Extract<Message, { type: 'file.chunk' }>
type Upload = NonNullable<Extract<Message, { type: 'prompt.send' }>['files']>[number]
type Entry = { name: string; kind: string; size: number; mtimeMs: number }

/** Bytes per part, as photos travel (mirror/media.ts). */
export const FILE_PART_BYTES = 96_000
/** The most one file and one prompt's files may weigh, and how many files one prompt carries. */
export const FILE_BYTES_MAX = 25_000_000
export const PROMPT_FILES_BYTES_MAX = 100_000_000
export const PROMPT_FILES_MAX = 20
const FILE_PARTS_MAX = Math.ceil(FILE_BYTES_MAX / FILE_PART_BYTES)
/** The most a project's uploads folder may hold; a prompt whose files would pass it is refused. */
export const UPLOADS_BYTES_MAX = 2_000_000_000
/** Names looked at when the uploads folder is weighed; past this it counts as full. */
const WEIGH_MOST = 20_000
/** Parts waiting at once: two prompts' worth; past it new parts are dropped. */
const PARTS_WAITING_MAX = 2 * Math.ceil(PROMPT_FILES_BYTES_MAX / FILE_PART_BYTES)
const PART_AGE_MS = 60 * 60 * 1000
const FILE_ID = /^[A-Za-z0-9_-]{22}$/
const PART_NAME = /^([A-Za-z0-9_-]{22})\.(\d{1,3})$/
/** Base64 characters of a whole part. */
const PART_CHARS = (FILE_PART_BYTES / 3) * 4
/** Under `uploads/` a numbered name is tried this many times before giving up. */
const NAME_TRIES = 50

function standard(base64url: string): string {
  const plain = base64url.replace(/-/g, '+').replace(/_/g, '/')
  return plain + '='.repeat((4 - (plain.length % 4)) % 4)
}

/** Whether a part could be one of a file: a known id, in range, inner parts whole; an empty file is one empty part. */
export function isFilePart(m: Pick<Chunk, 'fileId' | 'index' | 'total' | 'data'>): boolean {
  if (!FILE_ID.test(m.fileId) || m.total < 1 || m.total > FILE_PARTS_MAX || m.index >= m.total) return false
  const length = m.data.length
  if (length > PART_CHARS || (!length && m.total !== 1)) return false
  return m.index === m.total - 1 || length === PART_CHARS
}

export async function partsFolder($: EngineInterface): Promise<{ dir: string; at(name: string): string } | undefined> {
  const folders = await photoFolders($)
  if (!folders) return undefined
  const dir = folders.at(folders.photos, 'uploads')
  return { dir, at: name => folders.at(dir, name) }
}

/** Keeps one part of a file on disk; one that could not be one, or past the room left, is dropped. */
export async function receiveFilePart($: EngineInterface, m: Chunk): Promise<void> {
  if (!isFilePart(m)) return
  const folder = await partsFolder($)
  if (!folder) return
  if (await clearStale($, folder) >= PARTS_WAITING_MAX) return
  await $.fs.write(folder.at(m.fileId + '.' + m.index), standard(m.data))
  // A cut send (a recording's, a file's) does not wait for the next one to be cleared away.
  if (isSweepDue) return
  isSweepDue = true
  $.clock.after(PART_AGE_MS + 60_000, () => {
    isSweepDue = false
    void clearStale($, folder).catch(() => {})
  })
}

let isSweepDue = false

/** Removes parts no message took within the hour; how many still wait. */
async function clearStale($: EngineInterface, folder: { dir: string; at(name: string): string }): Promise<number> {
  const listed = (await $.fs.list(folder.dir).catch(() => [] as Entry[])).filter(e => e.kind === 'file' && PART_NAME.test(e.name))
  const now = Date.now()
  const stale = listed.filter(e => e.mtimeMs && now - e.mtimeMs > PART_AGE_MS)
  for (const e of stale) await removeFile($, folder.at(e.name))
  return listed.length - stale.length
}

/** Bytes a part's standard base64 spells. */
function decodedBytes(base64: string): number {
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0
  return Math.max(0, (base64.length / 4) * 3 - padding)
}

/** Whether a prompt's files are within the limits: each, all together, and how many. */
export function isWithinLimits(files: readonly Upload[]): boolean {
  const sum = files.reduce((all, f) => all + f.size, 0)
  return files.length <= PROMPT_FILES_MAX && sum <= PROMPT_FILES_BYTES_MAX &&
    files.every(f => FILE_ID.test(f.fileId) && f.size <= FILE_BYTES_MAX)
}

/**
 * Saves a prompt's files in the session's project folder, in order, and
 * answers their paths; or why not: `file-missing` when a part has not arrived
 * whole, `file-not-saved` when the folder could not take it. Files saved
 * before one that failed stay; their parts are gone, so a retry sends again.
 */
/** Bytes the uploads folder holds, links not followed; past what can be looked at, more than any cap. */
async function weigh($: EngineInterface, dir: string): Promise<number> {
  let bytes = 0
  let seen = 0
  const queue = [dir]
  while (queue.length) {
    const folder = queue.shift()!
    for (const entry of await $.fs.list(folder).catch(() => [] as (Entry & { isLink?: boolean })[]) as (Entry & { isLink?: boolean })[]) {
      if (++seen > WEIGH_MOST) return Number.MAX_SAFE_INTEGER
      if (entry.kind === 'file') bytes += entry.size
      else if (entry.kind === 'dir' && !entry.isLink) queue.push(joinPath(folder, entry.name))
    }
  }
  return bytes
}

/** Where a project's uploads go: `uploads`, or `.afar-uploads` in the home folder or a drive's root, so they never mix with the person's own. */
export function uploadsFolder(project: { isWide?: boolean }): string {
  return project.isWide ? '.afar-uploads' : 'uploads'
}

export async function saveUploads($: EngineInterface, files: readonly Upload[], now = new Date(), most = UPLOADS_BYTES_MAX): Promise<string[] | 'file-missing' | 'file-not-saved' | 'uploads-full' | 'file-name'> {
  return saveUploadsIn($, () => sessionProject($), files, { now, most })
}

/** As saveUploads, into the project `projectOf` names: a new session's folder for the files sent with its first message. */
export async function saveUploadsIn($: EngineInterface, projectOf: () => Promise<Project>, files: readonly Upload[],
  { now = new Date(), most = UPLOADS_BYTES_MAX, created }: { now?: Date; most?: number; created?: CreatedPath[] } = {}
): Promise<string[] | 'file-missing' | 'file-not-saved' | 'uploads-full' | 'file-name'> {
  if (!isWithinLimits(files)) return 'file-missing'
  const names = files.map(f => safeFileName(f.name))
  if (names.some(name => name === undefined)) return 'file-name'
  const folder = await partsFolder($)
  if (!folder) return 'file-missing'
  const sizes = new Map((await $.fs.list(folder.dir).catch(() => [] as Entry[])).map(e => [e.name, e.size]))
  const totals = files.map(f => Math.max(1, Math.ceil(f.size / FILE_PART_BYTES)))
  // Every part there, each as long as the size the phone named says, the last to the byte.
  for (const [n, file] of files.entries()) {
    const total = totals[n]!
    for (let index = 0; index < total - 1; index++) {
      if (sizes.get(file.fileId + '.' + index) !== PART_CHARS) return 'file-missing'
    }
    const last = await $.fs.read(folder.at(file.fileId + '.' + (total - 1))).catch(() => undefined)
    if (last === undefined || decodedBytes(last) !== file.size - (total - 1) * FILE_PART_BYTES) return 'file-missing'
  }
  const project = await projectOf()
  // In the home folder or a drive's root the person's own `uploads` may be there: Afar keeps a folder of its own.
  const base = uploadsFolder(project)
  const day = base + '/' + dayFolder(now)
  // The folders, where they are there already, must be folders inside the project.
  for (const rel of [base, day]) {
    let placed = await place($, project, rel)
    if (placed === 'missing') {
      if (!created) continue
      await createFolder($, joinPath(project.root, rel), created)
      // Another writer can win mkdir. Its directory may be used, but is never taken back.
      placed = await place($, project, rel)
    }
    if (typeof placed === 'string' || placed.stat.kind !== 'dir') return 'file-not-saved'
  }
  // Each project's uploads stay under a cap, so a phone cannot fill the disk.
  const incoming = files.reduce((sum, f) => sum + f.size, 0)
  if (await weigh($, joinPath(project.root, base)) + incoming > most) return 'uploads-full'
  const saved: string[] = []
  for (const [n, file] of files.entries()) {
    const name = names[n]!
    let path: string | undefined
    for (let tries = 1; tries <= NAME_TRIES && !path; tries++) {
      const target = joinPath(project.root, `${day}/${numberedName(name, tries)}`)
      // Saved in every permission mode, whatever the rules: they say what Claude may do, and this is
      // the person's own file, sent from a device they paired, into the uploads folder Afar keeps in
      // the project. The folder checks above and below keep it inside the project.
      const made = await createFromBase64Files($, folder.at(file.fileId + '.'), totals[n]!, target, file.size)
      if (made === 'failed') return 'file-not-saved'
      if (made !== 'written') continue
      // A folder swapped for a link after the check above leads the new file out of the project: it goes again.
      const landed = await $.fs.stat(target, { resolve: true }).catch(() => undefined)
      if (landed?.isLink || (landed && landed.kind !== 'file')) return 'file-not-saved'
      if (landed?.realPath === undefined || relativeTo(project.real, landed.realPath) === undefined) {
        await removeFile($, target)
        return 'file-not-saved'
      }
      path = target
      created?.push({ real: landed.realPath, file: landed })
    }
    if (!path) return 'file-not-saved'
    for (let index = 0; index < totals[n]!; index++) await removeFile($, folder.at(file.fileId + '.' + index))
    saved.push(path)
  }
  return saved
}

/** The prompt Claude reads: the words (and photo lines), then one line per saved file; the phone draws these as files. */
export function withFiles(text: string, paths: readonly string[]): string {
  const lines = paths.map(path => `[Attached file: ${path}]`)
  return [text.trim(), lines.join('\n')].filter(Boolean).join('\n\n')
}
