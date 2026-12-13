import type { EngineInterface } from 'claude-code'
import type { Message, Project } from '../vendor/deps.js'
import { shortenFolder } from '../mirror/registry'
import { isInside, isPlainAbsolute, isRoot, normalPath, parentOf, pathKey } from './places'
import { claudeHome, knownFolder, lastName, projectPlaces, type ClaudeHome } from './projects'

// Any folder on this computer, one level at a time, for a phone picking where
// to start a session: the folders inside one, or with none named, where to start.

type FoldersGet = Extract<Message, { type: 'folders.get' }>
type FoldersList = Extract<Message, { type: 'folders.list' }>
type Entry = { name: string; kind: string; isLink?: boolean }

/** How many folders one answer lists, and about how many characters they take: one relay message holds 256 KiB. */
const MOST = 500
const BUDGET = 120_000
/** Drive letters looked for; A and B were floppy drives, slow to answer when empty. */
const DRIVES = 'CDEFGHIJKLMNOPQRSTUVWXYZ'

type Closed = 'root' | 'home-folder'

/**
 * Why no session may start in `path`, as spelled: a root holds everything, as
 * does a folder holding the home folder (a phone never trusts `C:\Users` or
 * `/home`). Claude Code asks about the home folder at every start, keeping no
 * yes, so no terminal opens there: a session there has no window (launch/headless.ts).
 */
export function closedReason(path: string, where: ClaudeHome): Closed | undefined {
  const p = normalPath(path, where.isWindows)
  if (isRoot(p, where.isWindows)) return 'root'
  if (!where.home) return undefined
  if (pathKey(p, where.isWindows) === pathKey(where.home, where.isWindows)) return 'home-folder'
  return isInside(where.home, p, where.isWindows) ? 'root' : undefined
}

/**
 * The same for where `path` lands, so a link, a junction or another spelling
 * of a root or the home folder is closed too; missing where the engine cannot
 * say where it lands.
 */
export async function closedLanding($: EngineInterface, path: string, where: ClaudeHome): Promise<Closed | 'missing' | undefined> {
  const spelled = closedReason(path, where)
  if (spelled) return spelled
  const [real, home] = await Promise.all([realPath($, path), where.home ? realPath($, where.home) : undefined])
  if (real === undefined) return 'missing'
  return closedReason(real, where) ?? (home ? closedReason(real, { ...where, home }) : undefined)
}

async function realPath($: EngineInterface, path: string): Promise<string | undefined> {
  return (await $.fs.stat(path, { resolve: true }).catch(() => undefined))?.realPath
}

export async function foldersList($: EngineInterface, m: FoldersGet): Promise<FoldersList> {
  const where = await claudeHome($)
  if (!where) return unreadable(m)
  const answer = { v: 1 as const, type: 'folders.list' as const, requestId: m.requestId }
  if (m.path === undefined) return { ...answer, path: '', folder: '', folders: [], places: await places($, where) }
  if (!isPlainAbsolute(m.path, where.isWindows)) return unreadable(m, 'bad-path')
  const path = normalPath(m.path, where.isWindows)
  const parent = parentOf(path, where.isWindows)
  const shown = { ...answer, path, folder: shortenFolder(path, where.home), ...(parent && { parent }) }
  const entries = await $.fs.list(path).catch(() => undefined)
  if (!entries) return { ...shown, folders: [], reason: 'unreadable' }
  const { folders, truncated } = subFolders(entries, path, where)
  const closed = await closedLanding($, path, where)
  return {
    ...shown, folders, isTrusted: (await knownFolder($, where, path)).isTrusted,
    // The home folder opens with no window (launch/headless.ts).
    canOpen: closed === undefined || closed === 'home-folder', ...(truncated && { truncated }),
  }
}

/** The answer when the folder cannot be listed at all. */
export function unreadable(m: FoldersGet, reason: 'unreadable' | 'bad-path' = 'unreadable'): FoldersList {
  return { v: 1, type: 'folders.list', requestId: m.requestId, path: m.path ?? '', folder: m.path ?? '', folders: [], reason }
}

/** Folders only, by name whatever the case, without hidden ones, Windows' own, or links. */
function subFolders(entries: readonly Entry[], path: string, where: ClaudeHome) {
  const join = path.endsWith(where.separator) ? path : path + where.separator
  const names = entries.filter(e => e.kind === 'dir' && !e.isLink && isShown(e.name, where.isWindows)).map(e => e.name)
    .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()) || a.localeCompare(b))
  const folders: { name: string; path: string }[] = []
  let size = 0
  for (const name of names) {
    size += name.length * 2 + join.length + 24
    if (folders.length === MOST || size > BUDGET) return { folders, truncated: true }
    folders.push({ name, path: join + name })
  }
  return { folders, truncated: false }
}

function isShown(name: string, isWindows: boolean): boolean {
  if (!name || name.startsWith('.')) return false
  // `$Recycle.Bin`, `$WinREAgent` and the like, and the drive's own records: Windows keeps them, nobody opens them.
  return !isWindows || !(name.startsWith('$') || name.toLowerCase() === 'system volume information')
}

/** Where picking starts: the home folder, the folders the computer already offers for a new project, and the drives. */
async function places($: EngineInterface, where: ClaudeHome): Promise<Project[]> {
  const [{ parents }, drives] = await Promise.all([
    projectPlaces($).catch(() => ({ parents: [] as Project[] })),
    where.isWindows ? driveRoots($) : Promise.resolve([]),
  ])
  const place = (path: string): Project => ({ path, folder: shortenFolder(path, where.home), name: lastName(path, where.isWindows) })
  // Without their last use: a place is gone into, not sorted by it.
  const offered = parents.map(({ usedAt: _, ...parent }) => parent)
  const all = [...(where.home ? [place(normalPath(where.home, where.isWindows))] : []), ...offered, ...drives.map(place)]
  const seen = new Set<string>()
  return all.filter(p => !seen.has(pathKey(p.path, where.isWindows)) && !!seen.add(pathKey(p.path, where.isWindows)))
}

async function driveRoots($: EngineInterface): Promise<string[]> {
  const found = await Promise.all([...DRIVES].map(async letter => {
    const root = letter + ':\\'
    return (await $.fs.exists(root).catch(() => false)) ? root : undefined
  }))
  return found.filter((root): root is string => root !== undefined)
}
