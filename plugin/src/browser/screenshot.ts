import type { EngineInterface } from 'claude-code'
import { privateFolder, removeFile, writeFromBase64Files } from '../compat/files'
import { host } from '../compat/host'
import { b64urlEncode } from '../vendor/deps.js'
import { dataFolder } from './folders'

// Screenshots go to disk and Claude opens them with its own Read tool, which
// shows images: a registered tool returns text. They sit in a `screenshots`
// folder under the plugin's data folder; the newest few are kept for a day.

/** Base64 characters per file staged for the join: a multiple of 4, well under the 4 MiB one `$.fs.write` takes. */
const PART_CHARS = 3_000_000
/** About 4 MiB of bytes: past it a PNG is retaken as JPEG, so one write on 2.1.335 still takes it. */
export const PNG_MAX_CHARS = 5_500_000
const KEPT_MAX = 30
const KEPT_MS = 24 * 60 * 60 * 1000
const SHOT_NAME = /^shot-\d+-[A-Za-z0-9_-]+\.(?:png|jpg)$/

/** Writes the image; its path, or undefined when no folder could be had or the write failed. */
export async function saveScreenshot($: EngineInterface, base64: string, extension: 'png' | 'jpg'): Promise<string | undefined> {
  const data = await dataFolder($)
  if (!data) return undefined
  const { separator } = await host($)
  const folder = data + separator + 'screenshots'
  if (!(await privateFolder($, folder))) return undefined
  const name = `shot-${Date.now()}-${b64urlEncode(crypto.getRandomValues(new Uint8Array(6)))}.${extension}`
  const path = folder + separator + name
  const parts: string[] = []
  try {
    for (let i = 0; i * PART_CHARS < base64.length; i++) {
      const part = `${path}.${i}.b64`
      await $.fs.write(part, base64.slice(i * PART_CHARS, (i + 1) * PART_CHARS))
      parts.push(part)
    }
    if (!(await writeFromBase64Files($, parts, path))) return undefined
  } finally {
    for (const part of parts) await removeFile($, part)
  }
  await tidy($, folder, separator)
  return path
}

/** Screenshots a day old go, and the oldest past the newest few. */
async function tidy($: EngineInterface, folder: string, separator: string): Promise<void> {
  const now = Date.now()
  const shots = (await $.fs.list(folder).catch(() => []))
    .filter(entry => entry.kind === 'file' && SHOT_NAME.test(entry.name))
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
  for (const [i, entry] of shots.entries()) {
    if (i >= KEPT_MAX || (entry.mtimeMs && now - entry.mtimeMs > KEPT_MS)) await removeFile($, folder + separator + entry.name)
  }
}
