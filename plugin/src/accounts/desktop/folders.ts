import type { EngineInterface } from 'claude-code'

// Where Claude Desktop keeps its data, and the folders set aside next to it
// for the person's other accounts (docs/accounts.md, "Claude Desktop"). Desktop
// keeps its sign-in and its list of sessions in one data folder, and Claude
// Code runs from a copy it keeps inside that folder
// (`<data>/claude-code/<version>/.../claude`), which CLAUDE_CODE_EXECPATH names
// in every Desktop session: the data folder is the one that holds `claude-code`,
// on every system, whatever Desktop calls it. The sidebar reads session ids
// under claude-code-sessions only (launch/desktop-priors.ts).

export type DesktopPaths = {
  /** Desktop's data folder, in full. */
  data: string
  /** The folder it sits in, where the other accounts' folders are kept. */
  parent: string
  /** Its own name. */
  name: string
  separator: '\\' | '/'
  isWindows: boolean
  /**
   * Whether the parent holds Claude's data only (Windows: `Claude-Data`). Then
   * any Desktop data folder in it is one of the person's; elsewhere
   * (`Application Support`, `.config`) only those named after Desktop's own.
   */
  isOwnParent: boolean
}

/** Files every Desktop data folder holds, whatever its account: what tells one apart from other folders. */
export const DATA_MARKS = ['config.json', 'Local State'] as const

export function desktopPathsOf(execPath: string | undefined, isWindows: boolean): DesktopPaths | undefined {
  if (!execPath) return undefined
  const separator = isWindows ? '\\' : '/'
  const parts = execPath.split(isWindows ? /[\\/]+/ : /\/+/)
  const at = parts.map(p => (isWindows ? p.toLowerCase() : p)).lastIndexOf('claude-code')
  // The data folder and its parent both have to be there: never a drive or the file system's root.
  if (at < 3) return undefined
  const name = parts[at - 1]!
  const parentParts = parts.slice(0, at - 1)
  const parent = parentParts.join(separator) || separator
  return {
    data: parent + separator + name, parent, name, separator, isWindows,
    isOwnParent: /claude/i.test(parentParts[parentParts.length - 1] ?? ''),
  }
}

/** A label as a folder name: lowercase letters, digits and hyphens. */
export function slugOf(text: string): string {
  const slug = text.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '')
  return slug || 'account'
}

/** The name the folder of the account `slug` is kept under while another account uses Desktop. */
export function asideName(paths: DesktopPaths, slug: string): string {
  return paths.isOwnParent ? 'saved-' + slug : paths.name + '.saved-' + slug
}

/** The label a folder found next to Desktop's gets before its account is known. */
export function labelOfFolder(paths: DesktopPaths, folder: string): string {
  const own = paths.name + '.'
  const bare = folder.startsWith(own) ? folder.slice(own.length) : folder
  return bare.replace(/^saved-/, '') || folder
}

/** Whether `folder`, a name in the parent, may hold another account's Desktop data. */
export function mayBeDesktopFolder(paths: DesktopPaths, folder: string): boolean {
  if (folder === paths.name || folder.startsWith('.')) return false
  return paths.isOwnParent || folder.startsWith(paths.name + '.')
}

/** The folders next to Desktop's that hold another account's Desktop data, by name. */
export async function foldersBeside($: EngineInterface, paths: DesktopPaths): Promise<string[]> {
  const entries = await $.fs.list(paths.parent).catch(() => [])
  const candidates = entries.filter(e => e.kind === 'dir' && !e.isLink && mayBeDesktopFolder(paths, e.name)).map(e => e.name)
  const checked = await Promise.all(candidates.map(async name => {
    const marks = await Promise.all(DATA_MARKS.map(mark => $.fs.exists(paths.parent + paths.separator + name + paths.separator + mark)
      .catch(() => false)))
    return marks.every(Boolean) ? name : undefined
  }))
  return checked.filter((name): name is string => name !== undefined).sort()
}

/** `name` if no folder has it in the parent, else the first of `name-2`, `name-3`… that is free. */
export async function freeName($: EngineInterface, paths: DesktopPaths, name: string, taken: readonly string[] = []): Promise<string> {
  for (let n = 1; n < 100; n++) {
    const candidate = n === 1 ? name : `${name}-${n}`
    if (taken.includes(candidate)) continue
    if (!(await $.fs.exists(paths.parent + paths.separator + candidate).catch(() => true))) return candidate
  }
  return `${name}-${Date.now()}`
}
