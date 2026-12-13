// Paths in a session's project folder as a phone names them: relative and
// `/`-separated, checked by spelling before the disk is touched. Where a path
// lands is checked again on disk (files/project.ts), since a link can lead out.

/** Names a phone sees only with "show hidden": Git's own files and installed packages. */
const HIDDEN = new Set(['.git', 'node_modules'])
/** Characters Windows refuses in a name: replaced. */
const UNSAFE = /[<>:"/\\|?*]/g
/** Controls (C0, DEL, C1) and the marks that reverse how a name reads (`a‮gpj.exe` shows as `aexe.jpg`): refused. */
const REFUSED = /[\u0000-\u001f\u007f-\u009f‪-‮⁦-⁩]/
/** Windows' device names, whatever follows them after a dot or space, superscript digits included: refused. */
const DEVICE = /^(con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³])(?=$|[. ])/i
const NAME_MOST = 120

/** Whether `rel` names a place in the folder by spelling alone: no `..`, no root, no drive, no backslash. */
export function isPlainRelative(rel: string): boolean {
  if (rel === '') return true
  if (rel.length > 1024 || /[\\:\u0000-\u001f]/.test(rel) || rel.startsWith('/') || rel.endsWith('/')) return false
  return rel.split('/').every(part => part !== '' && part !== '.' && part !== '..' && part.length <= 255)
}

export function isHiddenName(name: string): boolean {
  return HIDDEN.has(name)
}

/** Whether a relative path passes through a hidden folder or names one. */
export function isHiddenPath(rel: string): boolean {
  return rel !== '' && rel.split('/').some(isHiddenName)
}

/** The separator a path spells: a drive or a backslash is Windows. */
export function separatorOf(path: string): '\\' | '/' {
  return /^[A-Za-z]:/.test(path) || path.includes('\\') ? '\\' : '/'
}

/** `root` and a relative path joined with the root's separator. */
export function joinPath(root: string, rel: string): string {
  if (rel === '') return root
  const sep = separatorOf(root)
  return (root.endsWith(sep) ? root : root + sep) + rel.split('/').join(sep)
}

function comparable(path: string, sep: string): string {
  const plain = sep === '\\' ? path.replace(/\//g, '\\').toLowerCase() : path
  return plain.length > 1 && plain.endsWith(sep) && !/^[a-z]:\\$/i.test(plain) ? plain.slice(0, -1) : plain
}

/**
 * `path` relative to `root`, `/`-separated ('' for the root itself), or
 * undefined when it lies outside. Windows paths compare without case.
 */
export function relativeTo(root: string, path: string): string | undefined {
  const sep = separatorOf(root)
  const base = comparable(root, sep)
  const full = comparable(path, sep)
  if (full === base) return ''
  const prefix = base.endsWith(sep) ? base : base + sep
  if (!full.startsWith(prefix)) return undefined
  const plain = sep === '\\' ? path.replace(/\//g, '\\') : path
  return plain.slice(prefix.length).split(sep).filter(Boolean).join('/')
}

/**
 * A name an uploaded file may be saved under: the last part of what the phone
 * said, characters Windows refuses replaced, trailing dots and spaces gone,
 * and short enough to number; never empty. Undefined for a name refused
 * outright: one with a control or a reversing mark, or a Windows device name.
 */
export function safeFileName(name: string): string | undefined {
  const last = name.split(/[\\/]/).pop() ?? ''
  if (REFUSED.test(last)) return undefined
  let safe = last.replace(UNSAFE, '_').replace(/[. ]+$/, '').replace(/^\s+/, '')
  if (!safe || /^\.+$/.test(safe)) safe = 'file'
  if (DEVICE.test(safe)) return undefined
  if (safe.length > NAME_MOST) {
    const dot = safe.lastIndexOf('.')
    const ext = dot > 0 && safe.length - dot <= 16 ? safe.slice(dot) : ''
    safe = safe.slice(0, NAME_MOST - ext.length) + ext
  }
  return safe
}

/** The `n`th name tried for a file when the first is taken: `report.pdf`, `report (2).pdf`, ... */
export function numberedName(name: string, n: number): string {
  if (n <= 1) return name
  const dot = name.lastIndexOf('.')
  return dot > 0 ? `${name.slice(0, dot)} (${n})${name.slice(dot)}` : `${name} (${n})`
}

/** The day's folder under `uploads/`, by the computer's own calendar: `2026-12-09`. */
export function dayFolder(at: Date): string {
  const two = (n: number) => String(n).padStart(2, '0')
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`
}
