import { relativeTo } from './paths'

// What the Files panel never lists, sends or searches, whatever the person's
// own rules say and in every permission mode: sign-in keys and tokens, private
// keys, browser profiles and the OS keychains. `.env` is not here: it follows
// the person's rules, as it does for Claude.

/** Folders under the home folder, `/`-separated; everything inside them too. */
const HOME_FOLDERS = [
  '.ssh', '.aws', '.azure', '.gnupg', '.kube', '.config/gcloud',
  // Browser profiles: Chrome, Edge, Firefox and Chromium, on Windows, macOS and Linux.
  'AppData/Local/Google/Chrome/User Data', 'AppData/Local/Microsoft/Edge/User Data', 'AppData/Local/Chromium/User Data',
  'AppData/Roaming/Mozilla/Firefox', 'AppData/Local/Mozilla/Firefox',
  'Library/Application Support/Google/Chrome', 'Library/Application Support/Microsoft Edge',
  'Library/Application Support/Chromium', 'Library/Application Support/Firefox',
  '.config/google-chrome', '.config/chromium', '.config/microsoft-edge', '.mozilla/firefox', 'snap/firefox',
  // Keychains and credential stores.
  'Library/Keychains', '.local/share/keyrings', '.password-store',
  'AppData/Roaming/Microsoft/Credentials', 'AppData/Local/Microsoft/Credentials', 'AppData/Roaming/Microsoft/Protect',
  'AppData/Roaming/Microsoft/Crypto', 'AppData/Roaming/Microsoft/Vault', 'AppData/Local/Microsoft/Vault',
]
/** Single files under the home folder. */
const HOME_FILES = ['.docker/config.json']
/** Folders anywhere on the computer. */
const SYSTEM_FOLDERS = ['/Library/Keychains', '/etc/ssh']
/** Names that are secrets wherever they lie; `.credentials.json` is where Claude Code keeps its sign-in. */
const NAMES = new Set(['.credentials.json', '.netrc', '_netrc', '.git-credentials', '.pgpass', 'id_rsa', 'id_ed25519', 'id_ecdsa', 'id_dsa'])
const EXTENSIONS = ['.pem', '.key', '.p12', '.pfx', '.kdbx', '.keychain', '.keychain-db']

const under = (rel: string, folder: string) => rel === folder || rel.startsWith(folder + '/')

/**
 * Whether a path on disk is one of the built-in secrets, by every spelling
 * a case-insensitive disk would also open (names compare without case).
 */
export function isBuiltInSecret(path: string, home: string | undefined): boolean {
  const plain = path.replace(/\\/g, '/').toLowerCase()
  const name = plain.split('/').filter(Boolean).pop() ?? ''
  if (NAMES.has(name) || EXTENSIONS.some(ext => name.endsWith(ext))) return true
  if (SYSTEM_FOLDERS.some(folder => under(plain, folder.toLowerCase()))) return true
  if (!home) return false
  const rel = relativeTo(home, path) ?? relativeTo(home.toLowerCase(), path.toLowerCase())
  if (rel === undefined) return false
  const lower = rel.toLowerCase()
  return HOME_FOLDERS.some(folder => under(lower, folder.toLowerCase())) || HOME_FILES.some(file => lower === file.toLowerCase())
}
