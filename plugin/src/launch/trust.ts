import type { EngineInterface } from 'claude-code'
import { features } from '../compat/features'
import { removeFile } from '../compat/files'
import { normalPath } from './places'
import type { ClaudeHome } from './projects'

// The person's yes to Claude Code's "Do you trust this folder?", given on the
// phone, recorded where Claude Code records its own: the folder's entry in its
// settings file. Without it a session started from the phone would wait on that
// question in a terminal nobody is at.

type Settings = { projects?: Record<string, Record<string, unknown> | undefined> }
/** `$.fs.rename` as 2.1.335 declares it, so this compiles against any build's declarations. */
type FileRename = { rename(from: string, to: string): Promise<void> }

/**
 * The names Claude Code may look the folder up by: on Windows builds have
 * written it with either slash, so both are kept.
 */
export function trustKeys(folder: string, isWindows: boolean): string[] {
  const path = normalPath(folder, isWindows)
  return isWindows ? [path, path.replace(/\\/g, '/')] : [path]
}

/** True once every name of `folder` says trusted; writes only what is missing. */
export async function recordTrust($: EngineInterface, where: ClaudeHome, folder: string): Promise<boolean> {
  const keys = trustKeys(folder, where.isWindows)
  // Written at most three times, each checked by reading the file again.
  for (let attempt = 0; ; attempt++) {
    const settings = await readSettings($, where.settingsFile)
    if (!settings) return false
    const projects = settings.projects ??= {}
    const missing = keys.filter(key => projects[key]?.hasTrustDialogAccepted !== true)
    if (!missing.length) return true
    if (attempt === 3) return false
    for (const key of missing) projects[key] = { ...projects[key], hasTrustDialogAccepted: true }
    // Claude Code writes this file whole, two-space indented; a write it makes in between is read again next round.
    await writeWhole($, where.settingsFile, JSON.stringify(settings, null, 2))
  }
}

/**
 * Writes a new file beside `file` and puts it in place in one step, so no
 * reader (Claude Code starting, a crash halfway) ever finds the settings half
 * written. A build without `$.fs.rename` writes in place. A move that fails
 * leaves the file as it was, for the next round to find.
 */
async function writeWhole($: EngineInterface, file: string, text: string): Promise<void> {
  if (!(await features($)).fileRename) return $.fs.write(file, text)
  const next = file + '.afar-' + crypto.randomUUID() + '.tmp'
  await $.fs.write(next, text)
  await ($.fs as unknown as FileRename).rename(next, file).catch(() => removeFile($, next))
}

/** The settings as an object, or undefined when the file cannot be read as one: never overwrite what we cannot parse. */
async function readSettings($: EngineInterface, file: string): Promise<Settings | undefined> {
  let text: string
  try {
    text = await $.fs.read(file)
  } catch {
    return undefined
  }
  try {
    const parsed: unknown = JSON.parse(text)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Settings : undefined
  } catch {
    return undefined
  }
}
