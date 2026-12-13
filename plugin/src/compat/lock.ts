import type { EngineInterface } from 'claude-code'

import { privateFolder } from './files'
import { exitCode, host, systemTool } from './host'

// A lock shared by every Claude Code process of this user, for builds whose
// store has no conditional write (before 2.1.335). It is a folder: making one
// fails when it exists, atomically, on Windows, macOS and Linux alike. The
// folders sit in one only this user can open, so nobody else can hold, plant
// or block them; on Linux the temp folder is often the shared /tmp.

/** A holder that died (killed mid-write) is cleared once its folder is this old. */
const STALE_MS = 15_000
/** How long to wait for a holder before the caller tries again from the top. */
const WAIT_MS = 5_000
/** Failures to make a folder that is not there: something else is wrong (a parent we cannot write). */
const ODD_FAILURES = 3

/**
 * Runs `work` while holding the lock `name` (letters, digits, dashes).
 * Undefined when another process held it for WAIT_MS. Where commands cannot
 * run at all, or no folder of this user's own can be had, `work` runs
 * unguarded: the first leaves one process with nobody to race, the second
 * beats hanging.
 */
export async function withLock<T>($: EngineInterface, name: string, work: () => Promise<T>): Promise<{ value: T } | undefined> {
  const { separator, isWindows } = await host($)
  const folder = await lockFolder($)
  if (!folder) return { value: await work() }
  const path = folder + separator + name
  // Windows mkdir makes missing parents and fails on an existing folder.
  const cmd = isWindows ? await systemTool($, 'cmd.exe') : ''
  const make = isWindows ? [cmd, '/c', 'mkdir', path] : ['mkdir', path]
  const unmake = isWindows ? [cmd, '/c', 'rmdir', path] : ['rmdir', path]

  const deadline = Date.now() + WAIT_MS
  let odd = 0
  for (;;) {
    const made = await exitCode($, make)
    if (made === 0) break
    if (made === undefined) return { value: await work() }
    const age = await ageOf($, path)
    if (age === undefined) {
      // Gone between the two calls (a holder let go), or never makeable.
      if (++odd >= ODD_FAILURES) return { value: await work() }
      // A temp cleaner may have taken this user's folder since it was made: made again, once.
      if (odd === 1 && !isWindows && !(await privateFolder($, folder, true))) return { value: await work() }
      continue
    }
    if (Date.now() > deadline) return undefined
    // A dead holder's folder goes at once; one that will not go is waited out like a live holder.
    if (age > STALE_MS && await exitCode($, unmake) === 0) continue
    await pause($)
  }
  try {
    return { value: await work() }
  } finally {
    await exitCode($, unmake)
  }
}

/** This user's number, read once per process: undefined while it cannot be told. */
let user: string | undefined

/**
 * Where this user's locks go, undefined when nowhere is theirs alone. Windows
 * TEMP sits in the user's own profile; a POSIX folder is named for the user and
 * made private (compat/files.ts), so another user's folder of that name is never used.
 */
async function lockFolder($: EngineInterface): Promise<string | undefined> {
  const { temp, separator, isWindows } = await host($)
  if (isWindows) return temp + separator + 'afar-locks'
  if (user === undefined) {
    try {
      const id = (await $.process.run(['id', '-u'], { timeoutMs: 15_000 })).stdout.trim()
      if (/^\d+$/.test(id)) user = id
    } catch { /* No commands here: neither can a lock folder be made. */ }
  }
  if (user === undefined) return undefined
  const folder = temp + separator + 'afar-locks-' + user
  return await privateFolder($, folder) ? folder : undefined
}

/** How old the lock folder is; undefined when it is not there. A host that cannot look counts it as just made. */
async function ageOf($: EngineInterface, path: string): Promise<number | undefined> {
  try {
    if (!(await $.fs.exists(path))) return undefined
  } catch {
    return 0
  }
  try {
    return Date.now() - (await $.fs.stat(path)).mtimeMs
  } catch {
    return 0
  }
}

async function pause($: EngineInterface) {
  try {
    await $.clock.sleep(20 + Math.floor(Math.random() * 40))
  } catch { /* A host without a clock: the next command is the pause. */ }
}
