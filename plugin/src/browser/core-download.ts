import type { EngineInterface } from 'claude-code'
import { features } from '../compat/features'
import { copyFile, removeFile } from '../compat/files'
import { curlPath, exitCode, host, systemTool } from '../compat/host'
import { CORE_RELEASE, type CorePin, type CoreTarget } from './core-release'
import { helperPath, namedHelper } from './folders'

// Gets afar-core onto a computer with nothing to build: the release this mod
// pins (core-release.ts), for this OS and CPU, checked against its pinned
// SHA-256 before it is ever run (docs/chrome-link.md, "Distribution"), and
// again each time it is about to run, so a new pin replaces an older helper
// and a file changed since is never run. It comes from the plugin folder when
// the build was packaged with it (`bin/`, a test build), else curl fetches it,
// on every build: `$.http.fetch` answers text and at most 4 MiB.

/** The most a helper download may be; a release build is a few MB. */
export const MAX_HELPER_BYTES = 25 * 1024 * 1024
/** The most a program AFAR_CORE_BIN or AFAR_NET_BIN names may be to be checked: a developer's debug build can be large. */
export const MAX_NAMED_BYTES = 128 * 1024 * 1024
/** Bytes per read while hashing, well under the 4 MiB one `$.fs.read` answers. */
const READ_BYTES = 2 * 1024 * 1024
/** The largest file hashed in one read, on a build with no byte ranges (before 2.1.328). */
const WHOLE_MOST = 4_000_000

export const NO_HELPER = "Afar's Chrome helper (afar-core) is not on this computer yet. " +
  'Set AFAR_CORE_BIN to its full path, or update Afar, then run /afar chrome connect again.'

/** `$.session.machine()` and ranged byte reads as 2.1.328 declares them, so this compiles against older declarations. */
type Machine = { machine(): Promise<{ sysname: string; machine: string }> }
type RangedRead = { read(path: string, options: { as: 'bytes'; offset: number; length: number }): Promise<{ base64: string }> }
type FileRename = { rename(from: string, to: string): Promise<void> }
/** A file in a folder as `$.fs.list` gives it. */
type Listed = { name: string }

/**
 * The helper to run, by absolute path, with the pinned version when it was just
 * downloaded or just set up from the plugin folder; or why there is none.
 */
export type Helper = { binary: string; downloaded?: string; fromBundle?: string; acceptedSha256?: string } | { problem: string }

/** The folder in the plugin holding the helpers a build was packaged with, named as a release names them. */
export const BUNDLE_FOLDER = 'bin'

/**
 * The helper to run: AFAR_CORE_BIN's as it is, else the one in the plugin's
 * data folder while its bytes match the SHA-256 this mod pins for this
 * computer. One that does not (an older pin's, a file changed or cut short)
 * or none at all is set up again from the build in the plugin folder when that
 * matches, else downloaded; nothing unchecked is ever run.
 */
export async function obtainHelper($: EngineInterface, pin: CorePin = CORE_RELEASE): Promise<Helper> {
  const named = await namedHelper($)
  if (named) return { binary: named }
  return pinnedHelper($, pin, true)
}

/** The pinned release for this computer, when its bytes match; `canDownload`: fetch it when it is not here. */
export async function pinnedHelper($: EngineInterface, pin: CorePin, canDownload: boolean): Promise<Helper> {
  if (!pin.version) return { problem: NO_HELPER }
  const engine = await features($)
  if (!engine.machineInfo) {
    return { problem: `Afar downloads its Chrome helper on Claude Code 2.1.328 or later, where Claude can use Chrome; this is ${engine.version}. ` +
      'Update Claude Code, or set AFAR_CORE_BIN to the full path of afar-core.' }
  }
  const machine = await machineOf($)
  const target = machine && coreTarget(machine.sysname, machine.machine)
  if (!target) {
    const named = machine ? `${machine.sysname} on ${machine.machine}` : 'this computer'
    return { problem: `Afar has no Chrome helper built for ${named}. Set AFAR_CORE_BIN to the full path of an afar-core built for it.` }
  }
  const sha256 = pin.sha256[target]
  if (!sha256) return { problem: NO_HELPER }
  const path = await helperPath($)
  if (!path) return { problem: "Afar couldn't download its Chrome helper: Claude Code gave it no data folder to keep it in." }
  const pinned = sha256.toLowerCase()
  await clearLeftovers($, path)
  if (await matchesPin($, path, pinned, MAX_HELPER_BYTES)) return { binary: path }
  // Part of the Afar installed here, so it is set up even where nothing may be downloaded.
  const bundle = await bundledCopy($, 'afar-core', target, pinned, MAX_HELPER_BYTES)
  if (bundle?.matches) {
    const failure = await installBundled($, bundle.file, pinned, path, MAX_HELPER_BYTES, isMacTarget(target))
    return failure ? { problem: `Afar couldn't set up the Chrome helper it came with: ${failure}.` } : { binary: path, fromBundle: pin.version }
  }
  if (!canDownload) return { problem: NO_HELPER }
  if (!pin.baseUrl) return { problem: notBundled("Afar's Chrome helper", bundle, 'AFAR_CORE_BIN', 'afar-core') }
  const failure = await download($, pin.baseUrl + assetName('afar-core', target), pinned, path, MAX_HELPER_BYTES)
  return failure ? { problem: `Afar couldn't download its Chrome helper: ${failure}.` } : { binary: path, downloaded: pin.version }
}

/** A helper the plugin folder holds for this computer, and whether it hashes to the pin; undefined when it holds none. */
export type Bundled = { file: string; matches: boolean } | undefined

/**
 * `<plugin root>/bin/<program>-<target>[.exe]`, the build a test build of Afar
 * was packaged with. `$.plugin.root` is the plugin folder Claude Code loaded
 * this code from: for a plugin installed from a marketplace, the copy in its
 * plugin cache, not the folder the marketplace was added from.
 */
export async function bundledCopy($: EngineInterface, program: string, target: CoreTarget, sha256: string, maxBytes: number): Promise<Bundled> {
  let root: string
  try { root = $.plugin.root } catch { return undefined }
  if (typeof root !== 'string' || !root) return undefined
  const separator = root.includes('\\') ? '\\' : '/'
  const file = [root.replace(/[\\/]+$/, ''), BUNDLE_FOLDER, assetName(program, target)].join(separator)
  if (!(await $.fs.exists(file).catch(() => false))) return undefined
  return { file, matches: await matchesPin($, file, sha256, maxBytes) }
}

/** Why a pin with no download address has no program here: the plugin folder holds none, or one that is not the pinned build. */
export function notBundled(what: string, bundle: Bundled, variable: string, program: string): string {
  return bundle
    ? `${what} in the plugin folder (${bundle.file}) does not match the SHA-256 this Afar pins, so Afar ran nothing, ` +
      'and this build of Afar downloads none. Install this Afar build again from its zip.'
    : `${what} for this computer is not in the plugin folder, and this build of Afar downloads none. ` +
      `Install the Afar build made for this computer, or set ${variable} to the full path of ${program}.`
}

/** Builds for macOS, the one OS here that quarantines what a browser downloaded. */
export function isMacTarget(target: CoreTarget): boolean {
  return target.endsWith('-apple-darwin')
}

/**
 * Sets up the build the plugin folder holds at `path`, as a download would be:
 * copied beside it, checked against the pin again, made executable, released
 * from macOS's quarantine, then moved in place. It runs from the data folder,
 * not the plugin folder: Windows cannot remove a program while it runs, and a
 * hub keeps its helper running, so a helper run from the plugin folder would
 * hold the folder that updating or removing Afar replaces. Undefined once in
 * place, else why not; this attempt's part is gone either way, and nothing is run.
 */
export async function installBundled($: EngineInterface, from: string, sha256: string, path: string, maxBytes: number, isMac: boolean):
  Promise<string | undefined> {
  return attempt($, path, sha256, maxBytes, async part => {
    if (!(await copyFile($, from, part))) return `it could not be copied from ${from}`
    if ((await fileSha256($, part, maxBytes)) !== sha256) return 'its copy did not match its pinned SHA-256, so Afar removed it and ran nothing'
    return putReady($, part, path, isMac, sha256, maxBytes)
  })
}

/** How long a part may sit before a later start takes it for one an attempt that stopped left behind. */
const PART_AGE_MS = 60 * 60 * 1000
/** `<name>.<time>-<random>.part` and `<name without .exe>.<time>-<random>.old[.exe]`, both in base 36, the time in milliseconds. */
const LEFTOVER = /^(.+)\.([0-9a-z]+)-[0-9a-z]+\.(part|old(?:\.exe)?)$/

/** A name beside `path` no other attempt shares, carrying the time it was made: a part, or the old program moved aside. */
function besideName(path: string, kind: 'part' | 'old'): string {
  const stamp = Date.now().toString(36) + '-' + crypto.getRandomValues(new Uint32Array(1))[0]!.toString(36)
  return kind === 'part' ? `${path}.${stamp}.part` : path.replace(/(\.exe)?$/i, `.${stamp}.old$1`)
}

/**
 * One attempt to put a checked file at `path`, through a part of its own
 * (`fill` makes it and moves it in), removed afterwards whatever happened. Two
 * setups at once (two sessions, or two callers in one) never share or remove
 * each other's part, and when this one fails while the other put the pinned
 * build in place, that build is the answer.
 */
async function attempt($: EngineInterface, path: string, sha256: string, maxBytes: number, fill: (part: string) => Promise<string | undefined>):
  Promise<string | undefined> {
  const part = besideName(path, 'part')
  try {
    const failure = await fill(part)
    return failure && !(await matchesPin($, path, sha256, maxBytes)) ? failure : undefined
  } finally {
    await removeFile($, part)
  }
}

/**
 * Removes what earlier setups left beside `path`: a helper moved aside while
 * it ran, once nothing runs it (Windows refuses the removal until then), and
 * a part older than any attempt takes, left by one that stopped half way.
 */
export async function clearLeftovers($: EngineInterface, path: string): Promise<void> {
  const [, folder, name] = /^(.+)[\\/]([^\\/]+)$/.exec(path) ?? []
  if (!folder || !name) return
  for (const entry of await $.fs.list(folder).catch(() => [] as Listed[]) as Listed[]) {
    const [, owner, time, kind] = LEFTOVER.exec(entry.name) ?? []
    const isOld = kind?.startsWith('old') && owner === name.replace(/\.exe$/i, '')
    const isStalePart = kind === 'part' && owner === name && Date.now() - parseInt(time!, 36) > PART_AGE_MS
    if (isOld || isStalePart) await removeFile($, path.slice(0, folder.length + 1) + entry.name)
  }
}

const QUARANTINE = 'com.apple.quarantine'
const XATTR = '/usr/bin/xattr'

/**
 * Lifts macOS's quarantine flag from one file: the copy of a bundled helper
 * that has just matched its pin. A browser flags the zip a tester downloads,
 * the flag follows the unzipped files and their copies, and macOS refuses to
 * run a flagged helper that is not notarized. Lifting it is safe here: these
 * bytes are exactly the build whose SHA-256 is compiled into the Afar this
 * person chose to install, so the flag has nothing left to warn about. Never
 * called for any other file. True once the file carries no flag.
 */
async function releaseQuarantine($: EngineInterface, file: string): Promise<boolean> {
  // `xattr -p` exits nonzero when the file has no such flag; a Mac without xattr has nothing to lift.
  if (await exitCode($, [XATTR, '-p', QUARANTINE, file]) !== 0) return true
  return await exitCode($, [XATTR, '-d', QUARANTINE, file]) === 0
}

/** A release file's name: `<program>-<target>`, with `.exe` on Windows. */
export function assetName(program: string, target: CoreTarget): string {
  return program + '-' + target + (target.endsWith('-windows-msvc') ? '.exe' : '')
}

/** Whether the file at `path` is there, at most `maxBytes`, and hashes to the pinned SHA-256. */
export async function matchesPin($: EngineInterface, path: string, sha256: string, maxBytes: number): Promise<boolean> {
  return (await fileSha256($, path, maxBytes)) === sha256
}

/**
 * The SHA-256 of the file at `path` in lowercase hex: read in ranges from
 * 2.1.328, in one read before it. Undefined when it is missing, empty, over
 * `maxBytes` (or over one read where there are no ranges), or changed while read.
 */
export async function fileSha256($: EngineInterface, path: string, maxBytes: number): Promise<string | undefined> {
  const size = (await $.fs.stat(path).catch(() => undefined))?.size
  if (!size || size > maxBytes) return undefined
  if ((await features($)).rangedRead) {
    const found = await sha256Of($, path, size)
    return typeof found === 'string' ? found : undefined
  }
  if (size > WHOLE_MOST) return undefined
  const read = await $.fs.read(path, { as: 'bytes' }).catch(() => undefined)
  const bytes = read && bytesOf(read.base64)
  return bytes?.length === size ? digestHex(bytes) : undefined
}

/** The OS and CPU, or undefined where the host withholds them (a hosted session, a partial host). */
export async function machineOf($: EngineInterface): Promise<{ sysname: string; machine: string } | undefined> {
  try {
    return await ($.session as unknown as Machine).machine()
  } catch {
    return undefined
  }
}

/** The release build for an OS and CPU as `$.session.machine()` names them, if there is one. */
export function coreTarget(sysname: string, machine: string): CoreTarget | undefined {
  const cpu = /^(?:x86_64|amd64|x64)$/i.test(machine) ? 'x86_64' : /^(?:arm64|aarch64)$/i.test(machine) ? 'aarch64' : undefined
  if (!cpu) return undefined
  if (/^Windows/i.test(sysname)) return `${cpu}-pc-windows-msvc`
  if (sysname === 'Darwin') return `${cpu}-apple-darwin`
  if (sysname === 'Linux') return `${cpu}-unknown-linux-musl`
  return undefined
}

/**
 * Downloads `url` to a part of its own beside `path`, checks its size and
 * SHA-256, makes it executable and moves it to `path`. Undefined once in
 * place, else why not; the part is gone either way, and nothing is run.
 */
export async function download($: EngineInterface, url: string, sha256: string, path: string, maxBytes: number): Promise<string | undefined> {
  if (!/^https:\/\/[^/]+\/\S+$/.test(url)) return 'its pinned address is not an https URL, so Afar did not fetch it'
  if (!/^[0-9a-f]{64}$/.test(sha256)) return 'its pinned checksum is not a SHA-256'
  return attempt($, path, sha256, maxBytes, async part => {
    const fetched = await curl($, url, part, maxBytes)
    if (fetched) return fetched
    const size = (await $.fs.stat(part).catch(() => undefined))?.size
    if (!size) return 'the download came back empty'
    if (size > maxBytes) return `the file is over ${maxBytes / 1024 / 1024} MB, more than a helper can be`
    const found = await sha256Of($, part, size)
    if (typeof found !== 'string') return found.problem
    if (found !== sha256) return 'the file did not match its pinned SHA-256, so Afar removed it and ran nothing'
    // curl flags nothing as quarantined: only what a browser downloads is.
    return putReady($, part, path, false, sha256, maxBytes)
  })
}

/** Makes the checked `part` executable (on macOS, also free of quarantine) and moves it to `path`; undefined once there, else why not. */
async function putReady($: EngineInterface, part: string, path: string, isMac: boolean, sha256: string, maxBytes: number): Promise<string | undefined> {
  const { isWindows } = await host($)
  if (!isWindows && await exitCode($, ['chmod', '755', part]) !== 0) return 'it could not be made executable'
  if (isMac && !(await releaseQuarantine($, part))) return "macOS's quarantine flag could not be lifted from it"
  if (await putInPlace($, part, path, isWindows)) return undefined
  const isThere = isWindows && await $.fs.exists(path).catch(() => false)
  if (isThere) {
    // Another setup may have put the same build there a moment ago, and started it.
    if (await matchesPin($, path, sha256, maxBytes)) return undefined
    if (await replaceRunning($, part, path)) return undefined
  }
  return `it could not be moved to ${path}` + (isThere ? ' (the older helper there may be in use: close Chrome, then try again)' : '')
}

/**
 * Windows will not replace a program while it runs (Afar's hub, or Chrome's
 * native host), yet lets it be renamed: the running one moves aside to
 * `<name>.<time>-<random>.old.exe`, which a later start removes once nothing
 * runs it (`clearLeftovers`), and the checked one takes its name, so every
 * path that names the helper (the native host's registration, an accepted
 * path) names the new build. True once in place; else the older one is put
 * back where it was.
 */
async function replaceRunning($: EngineInterface, part: string, path: string): Promise<boolean> {
  const aside = besideName(path, 'old')
  if (!(await putInPlace($, path, aside, true))) return false
  if (await putInPlace($, part, path, true)) return true
  await putInPlace($, aside, path, true)
  return false
}

/** curl over https alone, redirects too, quiet but for what went wrong, and a page that is not there a failure. */
export const HTTPS_ONLY = ['--fail', '--silent', '--show-error', '--location', '--proto', '=https', '--proto-redir', '=https']

/** curl by its argument vector: https only, redirects too, and no more than the cap. Undefined once fetched, else why not. */
async function curl($: EngineInterface, url: string, part: string, maxBytes: number): Promise<string | undefined> {
  const run = await $.process.run([await curlPath($), ...HTTPS_ONLY, '--max-filesize', String(maxBytes), '--max-time', '120', '--create-dirs', '--output', part, url], { timeoutMs: 150_000 })
    .catch(() => undefined)
  if (!run) return 'curl could not start (it comes with Windows 10 and later, macOS and most Linux)'
  if (run.exitCode === 0) return undefined
  const why = run.stderr.trim().split(/\r?\n/, 1)[0]
  return `the download failed (${why || `curl exited with ${run.exitCode}`})`
}

/**
 * The file's SHA-256 in lowercase hex, read in ranges up to its end, which
 * must come at `size`: a file that changed since it was measured is a problem.
 */
async function sha256Of($: EngineInterface, path: string, size: number): Promise<string | { problem: string }> {
  const all = new Uint8Array(size)
  let offset = 0
  for (;;) {
    const read = await ($.fs as unknown as RangedRead).read(path, { as: 'bytes', offset, length: READ_BYTES }).catch(() => undefined)
    if (!read) return { problem: 'the downloaded file could not be read back' }
    if (!read.base64) break
    const chunk = bytesOf(read.base64)
    if (offset + chunk.length > size) return { problem: 'the downloaded file changed while Afar checked it' }
    all.set(chunk, offset)
    offset += chunk.length
  }
  if (offset !== size) return { problem: 'the downloaded file changed while Afar checked it' }
  return digestHex(all)
}

/** SHA-256 in lowercase hex. */
async function digestHex(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return [...digest].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

function bytesOf(base64: string): Uint8Array {
  const text = atob(base64)
  const bytes = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i)
  return bytes
}

/** Moves the checked file to its name in one step: `$.fs.rename` from 2.1.335, the OS's own move before it. */
async function putInPlace($: EngineInterface, part: string, path: string, isWindows: boolean): Promise<boolean> {
  if ((await features($)).fileRename) return ($.fs as unknown as FileRename).rename(part, path).then(() => true, () => false)
  return await exitCode($, isWindows ? [await systemTool($, 'cmd.exe'), '/c', 'move', '/y', part, path] : ['mv', '-f', part, path]) === 0
}
