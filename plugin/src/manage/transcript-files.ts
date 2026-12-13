import type { EngineInterface } from 'claude-code'
import { inside, laterFacts, readRange, SESSION_ID, transcriptFacts } from '../accounts/transcripts'
import { removeEmptyFolder, removeFile } from '../compat/files'
import { exitCode, powershell, shell } from '../compat/host'
import { features } from '../compat/features'
import type { ClaudeHome } from '../launch/projects'

// A closed session's own files, as Claude Code keeps them: its transcript
// `<config>/projects/<project>/<id>.jsonl` and, beside it, a folder named by
// its id (subagents' transcripts, large tool results). Renamed the way
// Claude Code's `/rename` does it, by appending a `custom-title` row to the
// transcript (the lists read the newest one), and deleted as Claude Code
// removes a session: the folder's files, its folders, the folder, then the
// transcript last. Only inside the projects folder of this Claude Code's
// configuration, found by real path: no link or junction is followed out of
// it, and a folder holding one is left whole.

export type Located = {
  /** The transcript, by the path it was found at. */
  file: string
  /** The session's own folder beside it, which may not be there. */
  folder: string
  /** When the transcript was last written (epoch ms). */
  usedAt: number
}

export type FileRefusal = 'missing' | 'unsafe'

const isInside = (path: string, root: string, where: ClaudeHome) => {
  const [a, b] = where.isWindows ? [path.toLowerCase(), root.toLowerCase()] : [path, root]
  return a.startsWith(b + where.separator) && !a.slice(b.length + 1).split(where.separator).includes('..')
}

/** Where a path really lands, or undefined where it leads nowhere or cannot be told. */
async function realPathOf($: EngineInterface, path: string): Promise<{ realPath?: string; isLink: boolean; kind: string } | undefined> {
  const stat = await $.fs.stat(path, { resolve: true }).catch(() => undefined) as
    { realPath?: string; isLink?: boolean; kind?: string } | undefined
  return stat && { ...(stat.realPath && { realPath: stat.realPath }), isLink: stat.isLink === true, kind: stat.kind ?? 'other' }
}

/**
 * The session's transcript in this configuration's projects folder, checked:
 * a plain file, no link, whose real path is inside the real projects folder,
 * in a project folder that is no link either. `missing` where there is none,
 * `unsafe` where one is there but leads elsewhere.
 */
export async function locateChecked($: EngineInterface, where: ClaudeHome, sessionId: string): Promise<Located | { reason: FileRefusal }> {
  if (!SESSION_ID.test(sessionId)) return { reason: 'missing' }
  const sep = where.separator
  const projects = where.config + sep + 'projects'
  const root = (await realPathOf($, projects))?.realPath
  if (!root) return { reason: 'missing' }
  const names = (await $.fs.list(projects).catch(() => [])).filter(e => e.kind === 'dir' && !e.isLink).map(e => e.name)
  for (const name of names) {
    const file = projects + sep + name + sep + sessionId + '.jsonl'
    const own = await realPathOf($, file)
    if (!own) continue
    const project = await realPathOf($, projects + sep + name)
    const isSafe = own.kind === 'file' && !own.isLink && !!own.realPath && isInside(own.realPath, root, where) &&
      !!project && !project.isLink && !!project.realPath && isInside(project.realPath, root, where)
    if (!isSafe) return { reason: 'unsafe' }
    const stat = await $.fs.stat(file).catch(() => undefined)
    return { file, folder: projects + sep + name + sep + sessionId, usedAt: Math.floor(stat?.mtimeMs ?? 0) }
  }
  return { reason: 'missing' }
}

/** How much of a transcript's start and end is read to tell where it ran and its name. */
const EDGE = 64 * 1024
/** The largest transcript read whole on a build without ranged reads. */
const WHOLE_MOST = 4_000_000
/** Claude Code started by Claude Desktop writes this on its rows. */
const DESKTOP_ROW = /"entrypoint"\s*:\s*"claude-desktop"/
const TIMESTAMP = /"timestamp"\s*:\s*"([^"]+)"/g

/**
 * What the transcript says of its session: whether it ran under Claude
 * Desktop (any row of its start or end says so), its folder, its name as the
 * lists show it, and when its last row was written. Undefined where it cannot
 * be read: nothing is changed then.
 */
export type SessionFacts = { isDesktop: boolean; cwd?: string; title: string; lastAt: number }

export async function sessionFacts($: EngineInterface, found: Located): Promise<SessionFacts | undefined> {
  const size = (await $.fs.stat(found.file).catch(() => undefined))?.size
  if (size === undefined) return undefined
  let head: string
  let tail: string
  if (size <= EDGE * 2) head = tail = await $.fs.read(found.file).catch(() => '\u0000')
  else if ((await features($)).rangedRead) {
    [head, tail] = await Promise.all([readRange($, found.file, 0, EDGE), readRange($, found.file, size - EDGE, EDGE)])
  } else if (size <= WHOLE_MOST) head = tail = await $.fs.read(found.file).catch(() => '\u0000')
  else return undefined
  if (head === '\u0000' || (size > 0 && !head)) return undefined
  const facts = laterFacts(transcriptFacts(head), transcriptFacts(tail))
  return {
    isDesktop: DESKTOP_ROW.test(head) || DESKTOP_ROW.test(tail), ...(facts.cwd && { cwd: facts.cwd }), title: facts.title,
    lastAt: lastRowAt(tail) ?? found.usedAt,
  }
}

/** The newest row time in a transcript's end (epoch ms). */
export function lastRowAt(text: string): number | undefined {
  let newest: number | undefined
  for (const match of text.matchAll(TIMESTAMP)) {
    const at = Date.parse(match[1]!)
    if (Number.isFinite(at) && (newest === undefined || at > newest)) newest = at
  }
  return newest
}

/** The row Claude Code's `/rename` appends: the newest one names the session. */
export function titleRow(sessionId: string, title: string): string {
  return JSON.stringify({ type: 'custom-title', customTitle: title, sessionId })
}

/**
 * Appends the rename row to the transcript, on a line of its own, by the OS
 * (no `$.fs` call appends): a large transcript is never read or written whole.
 */
export async function appendTitle($: EngineInterface, where: ClaudeHome, found: Located, sessionId: string, title: string): Promise<boolean> {
  const size = (await $.fs.stat(found.file).catch(() => undefined))?.size ?? 0
  // A transcript whose last row has no line end yet gets one first, so the row is read on its own.
  const last = size > 0 && (await features($)).rangedRead ? await readRange($, found.file, size - 1, 1) : '\n'
  const line = (last === '\n' || size === 0 ? '' : '\n') + titleRow(sessionId, title) + '\n'
  if (where.isWindows) {
    return (await powershell($, '[System.IO.File]::AppendAllText($env:AFAR_FILE, $env:AFAR_LINE)',
      { AFAR_FILE: found.file, AFAR_LINE: line })) === 0
  }
  return (await exitCode($, shell('printf "%s" "$1" >> "$2"', line, found.file))) === 0
}

/**
 * Removes the session's folder and then its transcript. Refused (`unsafe`),
 * with nothing removed, where the folder is a link, leads out of the projects
 * folder, or holds a link, or more than a transcript's folder holds. True once
 * the transcript is gone.
 */
export async function removeSession($: EngineInterface, where: ClaudeHome, found: Located): Promise<true | { reason: FileRefusal | 'failed' }> {
  const sep = where.separator
  const root = (await realPathOf($, where.config + sep + 'projects'))?.realPath
  if (!root) return { reason: 'missing' }
  let own: { files: string[]; folders: string[] } | undefined = { files: [], folders: [] }
  if (await $.fs.exists(found.folder).catch(() => true)) {
    const folder = await realPathOf($, found.folder)
    if (!folder || folder.isLink || folder.kind !== 'dir' || !folder.realPath || !isInside(folder.realPath, root, where)) return { reason: 'unsafe' }
    own = await inside($, found.folder, sep)
    if (!own) return { reason: 'unsafe' }
    for (const file of own.files) await removeFile($, found.folder + sep + file)
    for (const sub of [...own.folders, '']) await removeEmptyFolder($, found.folder + (sub ? sep + sub : ''))
  }
  await removeFile($, found.file)
  return (await $.fs.exists(found.file).catch(() => true)) ? { reason: 'failed' } : true
}
