import type { EngineInterface } from 'claude-code'

import { isPlainRelative, joinPath, relativeTo } from './paths'
import { isBuiltInSecret } from './secrets'

// The session's project folder, the only place a phone may look or save, and
// whether Claude Code's own rules let Read open a file. A path counts by where
// it lands on disk: a link inside the folder that leads out is refused.

/** `isWide`: the folder is the home folder or a drive's root, where dot folders show only when asked. */
export type Project = { root: string; real: string; home?: string; isHome?: boolean; isWide?: boolean }
type Stat = { kind: 'file' | 'dir' | 'other'; size: number; mtimeMs: number; isLink: boolean; realPath?: string }
export type Placed = { path: string; real: string; stat: Stat }
export type Refusal = 'outside' | 'missing' | 'denied' | 'asks' | 'unreadable'
export type Verdict = 'allow' | 'ask' | 'deny'

/**
 * The session's project root, and where it lands on disk: where it started,
 * or where `/cd` or a worktree move took it. A shell `cd` does not move it.
 */
export async function sessionProject($: EngineInterface): Promise<Project> {
  return folderProject($, await $.session.root())
}

/** The project a session in `root` has, before one runs there: a new session's folder its first files go into. */
export async function folderProject($: EngineInterface, root: string): Promise<Project> {
  const [stat, home] = await Promise.all([
    $.fs.stat(root, { resolve: true }).catch(() => undefined),
    homeFolder($),
  ])
  const real = stat?.realPath ?? root
  const isHome = home !== undefined && (relativeTo(home, real) === '' || relativeTo(home, root) === '')
  const isRoot = /^[A-Za-z]:[\\/]?$/.test(real) || real === '/'
  return { root, real, ...(home && { home }), ...(isHome && { isHome }), ...((isHome || isRoot) && { isWide: true }) }
}

async function homeFolder($: EngineInterface): Promise<string | undefined> {
  try {
    const [home, profile] = await Promise.all([
      $.env.get('HOME').catch(() => undefined),
      $.env.get('USERPROFILE').catch(() => undefined),
    ])
    return profile || home || undefined
  } catch {
    // A host without environment access: no home folder is known, and the built-in names still hold.
    return undefined
  }
}

/**
 * Whether each part of the path is a name its folder lists, exactly as
 * listed. Windows and macOS open other spellings of a name too (a case
 * alias, a trailing dot or space, a short name like ENV~1), which a rule
 * written for the real name would not match: only the listed one is served.
 */
async function isListedSpelling($: EngineInterface, project: Project, rel: string): Promise<boolean> {
  let dir = ''
  for (const part of rel.split('/')) {
    const names = await $.fs.list(joinPath(project.root, dir)).catch(() => [] as { name: string }[])
    if (!names.some(entry => entry.name === part)) return false
    dir = dir ? `${dir}/${part}` : part
  }
  return true
}

/**
 * Where a relative path lands, when that is inside the folder: a link is
 * followed and judged by its target. Refused by spelling first, then by the
 * names the disk lists, then by where it lands.
 */
export async function place($: EngineInterface, project: Project, rel: string): Promise<Placed | Refusal> {
  if (!isPlainRelative(rel)) return 'outside'
  if (rel && !(await isListedSpelling($, project, rel))) return 'missing'
  const path = joinPath(project.root, rel)
  let stat: Stat
  try {
    stat = await $.fs.stat(path, { resolve: true }) as Stat
  } catch (error) {
    return / failed: ENOENT$/.test(String((error as Error)?.message)) ? 'missing' : 'unreadable'
  }
  // A look the rules refused answers as a link that leads nowhere known.
  if (stat.realPath === undefined) return stat.isLink ? 'outside' : 'unreadable'
  if (relativeTo(project.real, stat.realPath) === undefined) return 'outside'
  return { path, real: stat.realPath, stat }
}

/**
 * Claude Code's verdict on Read of this file, asked of the engine itself so
 * every rule counts as it would for Claude: the strictest over the spellings
 * given. A check that fails is a deny: nothing then says the rules allow it.
 */
export async function readVerdict($: EngineInterface, paths: readonly string[]): Promise<Verdict> {
  let worst: Verdict = 'allow'
  for (const file_path of new Set(paths)) {
    const verdict = await $.tool.check({ tool: 'Read', input: { file_path } }).catch(() => undefined)
    const decision = verdict?.decision ?? 'deny'
    if (decision === 'deny' || verdict?.ceiling === 'deny') return 'deny'
    if (decision !== 'allow' || verdict?.ceiling === 'ask') worst = 'ask'
  }
  return worst
}

/**
 * The verdict for a file of the project: a built-in secret is a deny in every
 * mode, whatever the rules say; anything else is Claude Code's own verdict.
 */
export async function fileVerdict($: EngineInterface, project: Project, paths: readonly string[]): Promise<Verdict> {
  if (paths.some(path => isBuiltInSecret(path, project.home))) return 'deny'
  return readVerdict($, paths)
}

/** Why a file the rules do not allow is refused: Claude Code would ask first, or never reads it. */
export function refusalOf(verdict: Verdict): Refusal | undefined {
  return verdict === 'allow' ? undefined : verdict === 'ask' ? 'asks' : 'denied'
}
