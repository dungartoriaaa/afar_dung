import type { EngineInterface } from 'claude-code'
import { b64urlEncode, type Message } from '../vendor/deps.js'
import { privateFolder, removeFile, writeFromBase64Files } from '../compat/files'
import { host } from '../compat/host'
import { versionedStore } from '../compat/store'

// Photos from the phone (ux.md, "Composer"). The phone shrinks each one and
// sends it in parts; each part lands on disk at once, so a photo survives the
// inbox passing to another session's process halfway. The whole file goes to
// the OS temp folder (the owner's call, 2026-12-08), where Claude opens it with
// its own Read tool, which shows images; Afar clears its own after a week.
//
// One folder per install, named with random characters and kept in the store,
// so every process uses the same one whatever its own TEMP says. It is made
// so only this user can open it (compat/files.ts): on Linux the temp folder is
// often the shared /tmp, where anyone can list names. A photo counts only once
// this mod has recorded writing it, so a file put there by anyone else is never named.

type Chunk = Extract<Message, { type: 'media.chunk' }>
type Entry = { name: string; kind: string; mtimeMs: number }
type Folders = { photos: string; parts: string; at(dir: string, name: string): string }
type Saved = { path: string; at: number }

/** 16 random bytes, base64url: what the phone names a photo by. */
const MEDIA_ID = /^[A-Za-z0-9_-]{22}$/
const PART_NAME = /^([A-Za-z0-9_-]{22})\.(\d{1,2})$/
const PHOTO_NAME = /^[A-Za-z0-9_-]{22}\.(?:jpg|png)$/
/**
 * Parts of one photo, and the bytes of one part (a multiple of 3, so the parts
 * join as base64). 43 parts keep a photo under the 4 MiB one `$.fs.write` takes.
 */
export const MEDIA_PARTS_MAX = 43
export const MEDIA_PART_BYTES = 96_000
/** Photos one prompt may carry. */
export const PHOTOS_MAX = 8
/** Parts waiting at once (a few photos half sent), and photos kept; past these, new parts are dropped or old photos go. */
const PARTS_WAITING_MAX = 4 * MEDIA_PARTS_MAX
const PHOTOS_KEPT_MAX = 200
const PART_AGE_MS = 60 * 60 * 1000
const PHOTO_AGE_MS = 7 * 24 * 60 * 60 * 1000
const FOLDER_KEY = 'photo.folder'
const SAVED_PREFIX = 'photo.saved.'
/** What a photo may be, told by how its base64 starts. */
const KINDS = [
  { extension: 'jpg', starts: '/9j/' }, // FF D8 FF
  { extension: 'png', starts: 'iVBORw0KGgo' }, // 89 50 4E 47 0D 0A 1A 0A
] as const

type Named = { photos: string; separator: string }

/**
 * This install's photo folder and the parts waiting under it; the first
 * process to ask names it. Undefined when no folder only this user can open
 * could be had, and photos are then dropped.
 */
export async function photoFolders($: EngineInterface): Promise<Folders | undefined> {
  for (let tries = 0; tries < 2; tries++) {
    const { photos, separator } = await namedFolder($)
    if (await privateFolder($, photos)) {
      const at = (dir: string, name: string) => dir + separator + name
      return { photos, parts: at(photos, 'parts'), at }
    }
    // Someone else's folder or a link under that name (a shared /tmp emptied by a restart): name another.
    const held = await versionedStore($).get(FOLDER_KEY, { isVersioned: true })
    if ((held.value as Named | undefined)?.photos === photos) await versionedStore($).delete(FOLDER_KEY, { ifVersion: held.version })
  }
  return undefined
}

async function namedFolder($: EngineInterface): Promise<Named> {
  const held = await versionedStore($).get(FOLDER_KEY) as Named | undefined
  if (held) return held
  const { temp, separator } = await host($)
  const named = { photos: temp + separator + 'afar-' + b64urlEncode(crypto.getRandomValues(new Uint8Array(9))), separator }
  // Two processes asking at once agree on whichever was kept.
  await versionedStore($).set(FOLDER_KEY, named, { ifVersion: 0 })
  return (await versionedStore($).get(FOLDER_KEY) as Named | undefined) ?? named
}

function standard(base64url: string): string {
  const plain = base64url.replace(/-/g, '+').replace(/_/g, '/')
  return plain + '='.repeat((4 - (plain.length % 4)) % 4)
}

/** Whether a part could be one of a photo: a known id, in range, and inner parts whole base64 quanta. */
function isValid(m: Chunk): boolean {
  if (!MEDIA_ID.test(m.mediaId) || m.total < 1 || m.total > MEDIA_PARTS_MAX || m.index >= m.total) return false
  const length = m.data.length
  const full = (MEDIA_PART_BYTES / 3) * 4
  if (!length || length > full) return false
  return m.index === m.total - 1 || length === full
}

/**
 * Keeps one part. The last one in puts the photo together, checks it is a
 * JPEG or PNG, writes it whole and records it; anything else is dropped, and
 * the prompt that names it is refused as not arrived.
 */
export async function receivePart($: EngineInterface, m: Chunk): Promise<void> {
  if (!isValid(m)) return
  const folders = await photoFolders($)
  if (!folders) return
  const part = (index: number) => folders.at(folders.parts, m.mediaId + '.' + index)
  const listed = (await $.fs.list(folders.parts).catch(() => [] as Entry[])).filter(e => e.kind === 'file' && PART_NAME.test(e.name))
  const now = Date.now()
  const stale = listed.filter(e => e.mtimeMs && now - e.mtimeMs > PART_AGE_MS)
  for (const e of stale) await removeFile($, folders.at(folders.parts, e.name))
  const waiting = listed.filter(e => !stale.includes(e))
  // A phone sending more than a few photos' worth of parts that never finish gets no more room.
  if (waiting.length >= PARTS_WAITING_MAX) return
  // Kept as standard base64, so a build without byte writes can join and decode the parts on disk.
  await $.fs.write(part(m.index), standard(m.data))

  const have = new Set([m.index])
  for (const e of waiting) {
    const [, id, index] = PART_NAME.exec(e.name)!
    if (id === m.mediaId && Number(index) < m.total) have.add(Number(index))
  }
  if (have.size < m.total) return
  const parts = Array.from({ length: m.total }, (_, index) => part(index))
  // The first part says what the file is (a part kept by an earlier Afar may still be base64url).
  const head = standard(m.index === 0 ? m.data : await $.fs.read(parts[0]!))
  const kind = KINDS.find(k => head.startsWith(k.starts))
  if (kind) {
    const path = folders.at(folders.photos, m.mediaId + '.' + kind.extension)
    if (!(await writeFromBase64Files($, parts, path))) return
    await versionedStore($).set(SAVED_PREFIX + m.mediaId, { path, at: Date.now() } satisfies Saved)
  }
  // Only once the photo is written (or judged not one): a failed write keeps its parts till they age out.
  for (const path of parts) await removeFile($, path)
  await tidyPhotos($, folders)
}

/** Photos a week old go, and the oldest past the most kept; so do their records. */
async function tidyPhotos($: EngineInterface, folders: Folders) {
  const now = Date.now()
  const photos = (await $.fs.list(folders.photos).catch(() => [] as Entry[]))
    .filter(e => e.kind === 'file' && PHOTO_NAME.test(e.name))
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
  for (const [i, e] of photos.entries()) {
    if (i >= PHOTOS_KEPT_MAX || (e.mtimeMs && now - e.mtimeMs > PHOTO_AGE_MS)) await removeFile($, folders.at(folders.photos, e.name))
  }
  for (const key of await versionedStore($).keys()) {
    if (!key.startsWith(SAVED_PREFIX)) continue
    const saved = await versionedStore($).get(key) as Saved | undefined
    if (!saved || now - saved.at > PHOTO_AGE_MS) await versionedStore($).delete(key).catch(() => {})
  }
}

/** The files this mod saved for a prompt's photos, in order; undefined when one has not arrived whole. */
export async function photoPaths($: EngineInterface, mediaIds: readonly string[]): Promise<string[] | undefined> {
  if (mediaIds.length > PHOTOS_MAX || mediaIds.some(id => !MEDIA_ID.test(id))) return undefined
  const paths: string[] = []
  for (const id of mediaIds) {
    const saved = await versionedStore($).get(SAVED_PREFIX + id) as Saved | undefined
    if (!saved || !(await $.fs.exists(saved.path))) return undefined
    paths.push(saved.path)
  }
  return paths
}

/**
 * The prompt Claude reads: the person's words, then one line per photo, so the
 * phone and the computer's transcript both show what was sent. The phone draws
 * those lines as the photos (web `model/photos.ts` reads the same shape).
 */
export function withPhotos(text: string, paths: readonly string[]): string {
  const lines = paths.map(path => `[Photo from my phone: ${path}]`)
  return [text.trim(), lines.join('\n')].filter(Boolean).join('\n\n')
}
