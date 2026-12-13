// Which files Claude may attach to a page (browser_upload). Never a secret:
// keys, sign-ins, `.env` files, a browser's own data or Afar's connection
// files, whatever the person answers. The extension checks the same list on
// its own (extension/src/background/files.ts); keep the two alike.

/** Folders whose files are keys, sign-ins or a browser's own data. */
const SECRET_FOLDERS = new Set(['.ssh', '.gnupg', '.aws', '.azure', '.kube', '.docker', '.password-store', 'user data'])
/** File names that hold secrets wherever they are. */
const SECRET_NAMES =
  /^(?:\.env(?:\..*)?|.*\.(?:pem|key|p12|pfx|jks|keystore|kdbx|ppk|asc|gpg)|id_(?:rsa|dsa|ecdsa|ed25519)(?:\.pub)?|\.npmrc|\.pypirc|\.netrc|_netrc|\.pgpass|\.git-credentials|credentials(?:\.json)?|known_hosts|authorized_keys)$/i

/** Why the path may not be uploaded, or undefined. Read as Windows opens it, whatever the computer. */
export function secretPathReason(path: string): string | undefined {
  const isAbsolute = /^[A-Za-z]:[\\/]/.test(path) || path.startsWith('/')
  if (!isAbsolute) return 'Give the full path of the file, from the drive or the root.'
  // C:\proj\.env::$DATA opens .env: a colon after the drive names a data stream.
  if (path.includes(':', 2)) return 'Give the file path without a colon after the drive.'
  const raw = path.split(/[\\/]+/).filter(Boolean)
  // Only dots and spaces: "..", and ".. " or "..." that Windows may read as it.
  if (raw.some(part => part !== '.' && /^[. ]+$/.test(part))) return 'Give the file path without "..".'
  // Windows drops trailing dots and spaces from each name: "id_rsa." opens id_rsa.
  const parts = raw.map(part => part.replace(/[. ]+$/, ''))
  // KUBE~1 may be the short name of .kube; only the long name can be checked.
  if (parts.some(part => /~\d/.test(part))) return 'Give the file path with full names, not short 8.3 names like PROGRA~1.'
  if (SECRET_NAMES.test(parts.at(-1) ?? '')) return 'That file holds keys or secrets, so Afar never uploads it.'
  if (parts.some(part => SECRET_FOLDERS.has(part.toLowerCase()))) return 'That folder holds keys, sign-ins or browser data, so Afar never uploads from it.'
  const lower = parts.map(part => part.toLowerCase())
  const afar = lower.indexOf('afar')
  if (afar >= 0 && lower[afar + 1] === 'chrome') return "Afar's own connection files are never uploaded."
  return undefined
}

/** A resolved path as a person reads it: Windows' `\\?\` prefix dropped. */
export function plainPath(path: string): string {
  if (/^\\\\\?\\UNC\\/i.test(path)) return '\\\\' + path.slice(8)
  return path.startsWith('\\\\?\\') ? path.slice(4) : path
}

/** A size as a person reads it. */
export function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
