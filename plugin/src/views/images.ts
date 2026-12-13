import { b64urlDecode, type Message } from '../vendor/deps.js'
import { contentHash } from '../compat/session'

// Images the session holds, for the phone to tap open: a tool's result (Read
// of a PNG, a screenshot, an MCP tool's picture) and images pasted into a
// prompt. Only what the transcript already holds, as the Messages API form
// keeps it inline; nothing is read from disk. A row on the phone carries a
// small reference; the bytes go only when a phone asks (media.get).

type Ref = Extract<Message, { type: 'media.ref' }>
type Block = { type: string; [key: string]: unknown }

/** One inline image: its MIME type and its bytes as standard base64. */
export type Image = { mediaType: string; data: string }
/** An image and the row it shows under: a tool's call id, or none for one pasted into the prompt. */
export type Placed = { toolUseId?: string; image: Image }

/** The most one image may weigh to go to a phone; a larger one shows as too large there. */
export const IMAGE_BYTES_MAX = 5_000_000
/** Bytes per part, as the phone sends its photos (mirror/media.ts): one part fits one relay message. */
export const IMAGE_PART_BYTES = 96_000

const MEDIA_ID = /^img-([0-9a-z]{1,8})-[0-9a-z]{1,12}$/

const record = (value: unknown) => (value && typeof value === 'object' ? value as Record<string, unknown> : {})

/** A base64 image block's type and bytes; undefined for anything else (a URL source, a document). */
export function imageOf(block: unknown): Image | undefined {
  const b = record(block)
  const source = record(b.source)
  if (b.type !== 'image' || source.type !== 'base64') return undefined
  const { media_type: mediaType, data } = source
  return typeof mediaType === 'string' && mediaType.startsWith('image/') && typeof data === 'string' && data
    ? { mediaType, data } : undefined
}

/** The images of one user message, in order: pasted ones, and each tool result's under its call. */
export function imagesIn(content: readonly Block[]): Placed[] {
  const found: Placed[] = []
  for (const block of content) {
    const pasted = imageOf(block)
    if (pasted) found.push({ image: pasted })
    if (block.type !== 'tool_result' || typeof block.tool_use_id !== 'string' || !Array.isArray(block.content)) continue
    for (const inner of block.content) {
      const image = imageOf(inner)
      if (image) found.push({ toolUseId: block.tool_use_id, image })
    }
  }
  return found
}

/** Decoded bytes of standard base64, told from its length. */
export function byteSize(data: string): number {
  const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0
  return Math.max(0, Math.floor((data.length * 3) / 4) - padding)
}

/**
 * Named by its bytes, so the same image keeps its id in a live row, a history
 * page and another process. The size in front lets a lookup skip hashing the rest.
 */
export function mediaIdOf(image: Image): string {
  return 'img-' + byteSize(image.data).toString(36) + '-' + contentHash(image.data)
}

/** The size an id names, or undefined for an id that is not one of these. */
export function sizeOfId(mediaId: string): number | undefined {
  const match = MEDIA_ID.exec(mediaId)
  return match ? parseInt(match[1]!, 36) : undefined
}

/** Base64url parts of an image's bytes, each `IMAGE_PART_BYTES` long but the last. */
export function imageParts(image: Image): string[] {
  const url = image.data.replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
  const chars = (IMAGE_PART_BYTES / 3) * 4
  const parts: string[] = []
  for (let start = 0; start < url.length; start += chars) parts.push(url.slice(start, start + chars))
  return parts
}

/** The first bytes of an image, enough for a JPEG's frame header after its metadata. */
function head(data: string): Uint8Array {
  const chars = Math.min(data.length, 88_000) & ~3
  try {
    return b64urlDecode(data.slice(0, chars).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_'))
  } catch {
    return new Uint8Array()
  }
}

const be16 = (b: Uint8Array, i: number) => (b[i]! << 8) | b[i + 1]!
const le16 = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8)
const be32 = (b: Uint8Array, i: number) => ((b[i]! << 24) >>> 0) + (b[i + 1]! << 16) + (b[i + 2]! << 8) + b[i + 3]!
const tag = (b: Uint8Array, i: number) => String.fromCharCode(...b.subarray(i, i + 4))

/** Width and height from the file's header (PNG, GIF, WebP, JPEG); undefined where it does not say early. */
export function dimensions(data: string): { width: number; height: number } | undefined {
  const b = head(data)
  let size: { width: number; height: number } | undefined
  if (b.length >= 24 && b[0] === 0x89 && tag(b, 12) === 'IHDR') size = { width: be32(b, 16), height: be32(b, 20) }
  else if (b.length >= 10 && tag(b, 0) === 'GIF8') size = { width: le16(b, 6), height: le16(b, 8) }
  else if (b.length >= 30 && tag(b, 0) === 'RIFF' && tag(b, 8) === 'WEBP') size = webp(b)
  else if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) size = jpeg(b)
  return size && size.width > 0 && size.height > 0 ? size : undefined
}

function webp(b: Uint8Array) {
  const kind = tag(b, 12)
  const le24 = (i: number) => b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16)
  if (kind === 'VP8X') return { width: le24(24) + 1, height: le24(27) + 1 }
  if (kind === 'VP8 ') return { width: le16(b, 26) & 0x3fff, height: le16(b, 28) & 0x3fff }
  if (kind === 'VP8L' && b.length >= 25) {
    const bits = b[21]! | (b[22]! << 8) | (b[23]! << 16) | (b[24]! << 24)
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }
  }
  return undefined
}

/** Walks the segments to the first frame header (SOFn, not DHT, JPG or DAC). */
function jpeg(b: Uint8Array) {
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) return undefined
    const marker = b[i + 1]!
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { width: be16(b, i + 7), height: be16(b, i + 5) }
    }
    i += 2 + be16(b, i + 2)
  }
  return undefined
}

/** The reference a phone gets for an image under one of its rows. */
export function imageRef(sessionId: string, rowId: string, image: Image): Ref {
  const size = dimensions(image.data)
  return { v: 1, type: 'media.ref', sessionId, rowId, mediaId: mediaIdOf(image), mediaType: image.mediaType,
    size: byteSize(image.data), ...size }
}

/** The image an id names among these messages' images, newest first; only a candidate of its size is hashed. */
export function findImage(messages: readonly { role: string; content: Block[] }[], mediaId: string): Image | undefined {
  const size = sizeOfId(mediaId)
  if (size === undefined) return undefined
  for (let m = messages.length - 1; m >= 0; m--) {
    const message = messages[m]!
    if (message.role !== 'user') continue
    for (const { image } of imagesIn(message.content)) {
      if (byteSize(image.data) === size && mediaIdOf(image) === mediaId) return image
    }
  }
  return undefined
}

type Reply = Extract<Message, { type: 'media.chunk' | 'media.refused' }>

/**
 * What answers a phone's `media.get`: the image in parts, or why not. Only an
 * image these messages hold is sent, so an id the session never announced, or
 * one made up, is refused; so is one past the most a phone takes.
 */
export function imageReply(sessionId: string, mediaId: string, messages: readonly { role: string; content: Block[] }[]): Reply[] {
  return partsReply(sessionId, mediaId, findImage(messages, mediaId))
}

/** An image in parts for a phone, or why not: unknown when there is none, too large past the most a phone takes. */
export function partsReply(sessionId: string, mediaId: string, image: Image | undefined): Reply[] {
  if (!image) return [{ v: 1, type: 'media.refused', sessionId, mediaId, reason: 'unknown' }]
  if (byteSize(image.data) > IMAGE_BYTES_MAX) return [{ v: 1, type: 'media.refused', sessionId, mediaId, reason: 'too-large' }]
  const parts = imageParts(image)
  return parts.map((data, index) => ({ v: 1, type: 'media.chunk', sessionId, mediaId, index, total: parts.length, data }))
}
