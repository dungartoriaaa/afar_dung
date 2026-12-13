import type { EngineInterface } from 'claude-code'
import type { Message } from '../vendor/deps.js'
import { byteSize, IMAGE_BYTES_MAX, imageRef, mediaIdOf, partsReply, type Image } from './images'

// Screenshots the browser tools saved (browser/screenshot.ts), for the phone:
// announced under the step's row and sent on `media.get` like the images the
// transcript holds. Only a file recorded here as this mod wrote it is ever read
// back, and only for the session it was taken in: a phone names an id, never a
// path. Kept while this process runs, which serves its session's requests.

type Ref = Extract<Message, { type: 'media.ref' }>
type Reply = ReturnType<typeof partsReply>
type Shot = { path: string; ref: Ref }

/** As many as the screenshots folder keeps; oldest first. */
const SHOTS_MAX = 30
const shots: Shot[] = []

/** `$.fs.read` of bytes as 2.1.328 declares it (browser tools start there), so this compiles against older declarations. */
type BytesRead = { read(path: string, options: { as: 'bytes'; offset: number; length: number }): Promise<{ base64: string }> }
/** Bytes per read: under the 4 MiB one read takes, and a multiple of 3 so the parts' base64 joins whole. */
const READ_BYTES = 3 * 1024 * 1024

/** Records a screenshot this mod just wrote at `path`, taken by the step `stepId` of `sessionId`. */
export function recordShot(sessionId: string, stepId: string, path: string, image: Image): void {
  // Padded as the file reads back, so its id matches what a later read hashes.
  const data = image.data + '='.repeat((4 - (image.data.length % 4)) % 4)
  shots.push({ path, ref: imageRef(sessionId, stepId, { ...image, data }) })
  if (shots.length > SHOTS_MAX) shots.shift()
}

/** The reference a phone gets for the screenshot a step took, or undefined when it took none. */
export function shotRef(sessionId: string, stepId: string): Ref | undefined {
  return shots.findLast(shot => shot.ref.sessionId === sessionId && shot.ref.rowId === stepId)?.ref
}

/**
 * What answers a phone's `media.get` for one of this session's screenshots:
 * the image in parts, or why not; undefined when the id names none of them.
 * A file gone since (screenshots last a day) or changed reads as unknown.
 */
export async function shotReply($: EngineInterface, sessionId: string, mediaId: string): Promise<Reply | undefined> {
  const shot = shots.findLast(s => s.ref.sessionId === sessionId && s.ref.mediaId === mediaId)
  if (!shot) return undefined
  const { size, mediaType } = shot.ref
  if (size > IMAGE_BYTES_MAX) return [{ v: 1, type: 'media.refused', sessionId, mediaId, reason: 'too-large' }]
  const data = await readBytes($, shot.path, size).catch(() => undefined)
  const image = data === undefined ? undefined : { mediaType, data }
  return partsReply(sessionId, mediaId, image && byteSize(image.data) === size && mediaIdOf(image) === mediaId ? image : undefined)
}

/** The file's first `size` bytes as standard base64. */
async function readBytes($: EngineInterface, path: string, size: number): Promise<string> {
  const parts: string[] = []
  for (let offset = 0; offset < size; offset += READ_BYTES) {
    const length = Math.min(READ_BYTES, size - offset)
    parts.push((await ($.fs as unknown as BytesRead).read(path, { as: 'bytes', offset, length })).base64)
  }
  return parts.join('')
}
