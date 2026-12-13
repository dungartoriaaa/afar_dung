import type { EngineInterface } from 'claude-code'

import { features } from './features'
import { exitCode, host, powershell, shell, systemTool } from './host'

// Bytes on disk and removing files. 2.1.335 writes `{ base64 }` and has
// `$.fs.remove`; before it `$.fs.write` takes text only, so bytes are decoded
// on disk by the OS's own tool, from files that already hold the base64.

/** The calls as 2.1.335 declares them, so this compiles against any build's declarations. */
type FileBytes = {
  write(path: string, data: { base64: string }): Promise<void>
  remove(path: string): Promise<void>
  copy(from: string, to: string): Promise<void>
}
/** `$.fs.read` with a range, as 2.1.328 declares it. */
type RangedRead = { read(path: string, options: { as: 'bytes'; offset: number; length: number }): Promise<{ base64: string }> }

/** Removes a file; quietly does nothing when it is gone or cannot be removed. */
export async function removeFile($: EngineInterface, path: string): Promise<void> {
  if ((await features($)).fileBytes) return ($.fs as unknown as FileBytes).remove(path).catch(() => {})
  const { isWindows } = await host($)
  await exitCode($, isWindows ? [await systemTool($, 'cmd.exe'), '/c', 'del', '/f', '/q', path] : ['rm', '-f', path])
}

/**
 * Writes to `path` the bytes spelled by the standard base64 in `parts`, files
 * joined in order (each but the last a whole number of base64 quanta). True
 * once written. The join happens on disk, so no write passes the 4 MiB one
 * `$.fs.write` takes.
 */
export async function writeFromBase64Files($: EngineInterface, parts: readonly string[], path: string): Promise<boolean> {
  if ((await features($)).fileBytes) {
    const data: string[] = []
    for (const part of parts) data.push(await $.fs.read(part))
    // Standard alphabet and padding, whatever a part was kept in.
    const base64 = data.join('').replace(/-/g, '+').replace(/_/g, '/')
    return ($.fs as unknown as FileBytes).write(path, { base64: base64 + '='.repeat((4 - (base64.length % 4)) % 4) })
      .then(() => true, () => false)
  }
  const { isWindows } = await host($)
  const joined = path + '.b64'
  // Each `+` a word of its own: a path with a space (a TEMP under "Some One") is
  // quoted whole, and copy reads a quoted "a+b" as one name it cannot find.
  const decoded = isWindows
    ? await exitCode($, [await systemTool($, 'cmd.exe'), '/c', 'copy', '/b', '/y', ...parts.flatMap((p, i) => i ? ['+', p] : [p]), joined]) === 0 &&
      await exitCode($, [await systemTool($, 'certutil.exe'), '-f', '-decode', joined, path], 60_000) === 0
    : await exitCode($, shell(
      'out=$1; shift; cat "$@" > "$out.b64" && ' +
      '{ base64 -d < "$out.b64" > "$out" 2>/dev/null || base64 -D -i "$out.b64" -o "$out" 2>/dev/null || ' +
      'openssl base64 -d -A -in "$out.b64" -out "$out"; }', path, ...parts), 60_000) === 0
  await removeFile($, joined)
  if (!decoded) await removeFile($, path)
  return decoded
}

// A folder only this user can open. Windows TEMP sits in the user's own
// profile. A POSIX temp folder may be the shared /tmp: before 2.1.335 a write
// there makes folders 755 and files 644, and after a restart empties /tmp a
// folder named earlier may have been made by someone else, or be a link.
const PRIVATE = 'mkdir -m 700 "$1" 2>/dev/null; [ -d "$1" ] && [ ! -L "$1" ] && [ -O "$1" ] && chmod 700 "$1"'
const privateFolders = new Set<string>()

/**
 * Whether `path`, one level under a folder that exists, is a folder only this
 * user can open, made so when missing (or left open by an older Afar).
 * Checked once per process, or again with `recheck` (it may have been cleared
 * away since). A host that cannot run commands cannot check, and the engine's
 * own write modes stand unless the caller marks the check as required.
 */
export async function privateFolder($: EngineInterface, path: string, recheck: boolean | 'required' = false): Promise<boolean> {
  if ((!recheck && privateFolders.has(path)) || (await host($)).isWindows) return true
  const code = await exitCode($, shell(PRIVATE, path))
  if (code === undefined) return recheck !== 'required'
  if (code !== 0) return false
  privateFolders.add(path)
  return true
}

/** Bytes compared per read: a multiple of 3, so ranges join as base64, under the 4 MiB one read takes. */
const RANGE = 3 * 1024 * 1024
/** The largest file read whole where a build has no ranges. */
const WHOLE_MOST = 4_000_000

const WINDOWS_COPY = "$ErrorActionPreference = 'Stop'; " +
  'New-Item -ItemType Directory -Force -Path ([System.IO.Path]::GetDirectoryName($env:AFAR_TO)) | Out-Null; ' +
  'Copy-Item -LiteralPath $env:AFAR_FROM -Destination $env:AFAR_TO -Force'

/**
 * Copies one regular file of any size to `to`, making its folders; true once
 * copied. 2.1.335 copies it itself; before it the OS does, keeping the file's
 * mode and time.
 */
export async function copyFile($: EngineInterface, from: string, to: string): Promise<boolean> {
  if ((await features($)).fileCopy) return ($.fs as unknown as FileBytes).copy(from, to).then(() => true, () => false)
  const { isWindows } = await host($)
  const code = isWindows
    ? await powershell($, WINDOWS_COPY, { AFAR_FROM: from, AFAR_TO: to }, 120_000)
    : await exitCode($, shell('mkdir -p -- "$(dirname -- "$2")" && cp -p -- "$1" "$2"', from, to), 120_000)
  return code === 0
}

/**
 * Whether two regular files hold the same bytes, compared byte for byte: in
 * ranges from 2.1.328, whole before it, and by the OS's own compare for a
 * file too large to read in one go.
 */
export async function sameFiles($: EngineInterface, a: string, b: string): Promise<boolean> {
  const [first, second] = await Promise.all([$.fs.stat(a), $.fs.stat(b)]).catch(() => [undefined, undefined])
  if (first?.kind !== 'file' || second?.kind !== 'file' || first.size !== second.size) return false
  const { rangedRead } = await features($)
  try {
    if (rangedRead) {
      const range = (path: string, offset: number) =>
        ($.fs as unknown as RangedRead).read(path, { as: 'bytes', offset, length: RANGE }).then(r => r.base64)
      for (let offset = 0; offset < first.size; offset += RANGE) {
        const [x, y] = await Promise.all([range(a, offset), range(b, offset)])
        if (x !== y) return false
      }
      return true
    }
    if (first.size <= WHOLE_MOST) {
      const [x, y] = await Promise.all([$.fs.read(a, { as: 'bytes' }), $.fs.read(b, { as: 'bytes' })])
      return x.base64 === y.base64
    }
  } catch {
    return false
  }
  const { isWindows } = await host($)
  if (!isWindows) return (await exitCode($, shell('cmp -s -- "$1" "$2"', a, b), 120_000)) === 0
  const root = (await $.env.get('SystemRoot').catch(() => undefined)) || 'C:\\Windows'
  return (await exitCode($, [root + '\\System32\\fc.exe', '/B', a, b], 120_000)) === 0
}

/** `$.fs.write` with a condition, as 2.1.335 declares it. */
type ConditionalWrite = { write(path: string, data: string, options: { ifVersion: number }): Promise<{ isSet: boolean }> }

const WINDOWS_CREATE = "$ErrorActionPreference = 'Stop'; " +
  'New-Item -ItemType Directory -Force -Path ([System.IO.Path]::GetDirectoryName($env:AFAR_PATH)) | Out-Null; ' +
  "[System.IO.File]::Open($env:AFAR_PATH, 'CreateNew').Close()"

/**
 * Makes `path` a new empty file, and its folders, only while nothing has that
 * name: of two callers at once, one alone gets true. 2.1.335 makes it with a
 * conditional write; before it the OS creates it exclusively (CreateNew on
 * Windows, the shell's noclobber elsewhere). False when the name was taken or
 * the file could not be made.
 */
export async function createNew($: EngineInterface, path: string): Promise<boolean> {
  if ((await features($)).fileCondition) {
    return ($.fs as unknown as ConditionalWrite).write(path, '', { ifVersion: 0 }).then(r => r.isSet, () => false)
  }
  const { isWindows } = await host($)
  const code = isWindows
    ? await powershell($, WINDOWS_CREATE, { AFAR_PATH: path })
    : await exitCode($, shell('mkdir -p -- "$(dirname -- "$1")" && set -C && : > "$1"', path))
  return code === 0
}

/** Removes an empty folder; quietly leaves one that is not empty, gone, or cannot be removed. */
export async function removeEmptyFolder($: EngineInterface, path: string): Promise<void> {
  if ((await features($)).fileBytes) return ($.fs as unknown as FileBytes).remove(path).catch(() => {})
  const { isWindows } = await host($)
  if (isWindows) await powershell($, '[System.IO.Directory]::Delete($env:AFAR_FOLDER)', { AFAR_FOLDER: path })
  else await exitCode($, shell('rmdir -- "$1"', path))
}

/** The most one `$.fs.write` takes. */
const WRITE_MOST = 4 * 1024 * 1024

const WINDOWS_JOIN = "$ErrorActionPreference = 'Stop'; " +
  'New-Item -ItemType Directory -Force -Path ([System.IO.Path]::GetDirectoryName($env:AFAR_TO)) | Out-Null; ' +
  'if ([System.IO.File]::Exists($env:AFAR_TO) -or [System.IO.Directory]::Exists($env:AFAR_TO)) { exit 3 }; ' +
  "try { $out = [System.IO.File]::Open($env:AFAR_TO, 'CreateNew') } catch { if ([System.IO.File]::Exists($env:AFAR_TO)) { exit 3 }; exit 1 }; " +
  'try { for ($i = 0; $i -lt [int]$env:AFAR_TOTAL; $i++) { ' +
  '$b = [System.Convert]::FromBase64String([System.IO.File]::ReadAllText($env:AFAR_PREFIX + $i)); $out.Write($b, 0, $b.Length) }; ' +
  '$out.Close(); exit 0 } catch { $out.Close(); Remove-Item -LiteralPath $env:AFAR_TO -Force; exit 1 }'

// The bytes are decoded beside the parts first; the file itself is then created and written through one
// descriptor opened exclusively, so a link put in its place meanwhile is never written through.
const POSIX_JOIN = 'to=$1; prefix=$2; total=$3; b64="${prefix}b64"; raw="${prefix}raw"; ' +
  'mkdir -p -- "$(dirname -- "$to")" || exit 1; ' +
  'if [ -e "$to" ] || [ -L "$to" ]; then exit 3; fi; ' +
  'i=0; : > "$b64"; while [ "$i" -lt "$total" ]; do cat -- "$prefix$i" >> "$b64" || break; i=$((i+1)); done; ' +
  'if [ "$i" -ne "$total" ] || ! { base64 -d < "$b64" > "$raw" 2>/dev/null || base64 -D -i "$b64" -o "$raw" 2>/dev/null || ' +
  'openssl base64 -d -A -in "$b64" -out "$raw"; }; then rm -f -- "$b64" "$raw"; exit 1; fi; rm -f -- "$b64"; ' +
  'set -C; exec 3>"$to"; set +C; ' +
  'if cat -- "$raw" >&3; then exec 3>&-; rm -f -- "$raw"; exit 0; fi; exec 3>&-; rm -f -- "$raw" "$to"; exit 1'

/**
 * Makes `to` a new file of the bytes spelled by the standard base64 in the
 * files `<prefix>0` to `<prefix><total - 1>` (each but the last whole base64
 * quanta), and its folders, only while nothing has that name: `exists` then,
 * and nothing is written. A file up to 4 MiB is written by 2.1.335 itself in
 * one conditional write; a larger one, or on an older build, by the OS, which
 * creates the file exclusively and decodes the parts in a stream.
 */
export async function createFromBase64Files($: EngineInterface, prefix: string, total: number, to: string, bytes: number): Promise<'written' | 'exists' | 'failed'> {
  const engine = await features($)
  if (engine.fileCondition && engine.fileBytes && bytes <= WRITE_MOST) {
    try {
      const data: string[] = []
      for (let i = 0; i < total; i++) data.push(await $.fs.read(prefix + i))
      const base64 = data.join('')
      const written = await ($.fs as unknown as { write(p: string, d: { base64: string }, o: { ifVersion: number }): Promise<{ isSet: boolean }> })
        .write(to, { base64: base64 + '='.repeat((4 - (base64.length % 4)) % 4) }, { ifVersion: 0 })
      return written.isSet ? 'written' : 'exists'
    } catch {
      return 'failed'
    }
  }
  const { isWindows } = await host($)
  const code = isWindows
    ? await powershell($, WINDOWS_JOIN, { AFAR_TO: to, AFAR_PREFIX: prefix, AFAR_TOTAL: String(total) }, 120_000)
    : await exitCode($, shell(POSIX_JOIN, to, prefix, String(total)), 120_000)
  return code === 0 ? 'written' : code === 3 ? 'exists' : 'failed'
}
