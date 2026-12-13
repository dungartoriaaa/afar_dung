import type { EngineInterface, EventName, On } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { installStream, type StreamContext } from '../src/mirror/stream'
import { historyPage } from '../src/views/history'
import { byteSize, dimensions, IMAGE_BYTES_MAX, IMAGE_PART_BYTES, imageReply, mediaIdOf, sizeOfId, type Image } from '../src/views/images'
import { b64urlDecode, b64urlEncode, type Message } from '../src/vendor/deps.js'

/** Standard base64, as the Messages API holds an image. */
function base64(bytes: Uint8Array): string {
  const url = b64urlEncode(bytes).replace(/-/g, '+').replace(/_/g, '/')
  return url + '='.repeat((4 - (url.length % 4)) % 4)
}

function png(width: number, height: number, extra = 0): Image {
  const bytes = new Uint8Array(33 + extra)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
  new DataView(bytes.buffer).setUint32(16, width)
  new DataView(bytes.buffer).setUint32(20, height)
  for (let i = 33; i < bytes.length; i++) bytes[i] = i % 251
  return { mediaType: 'image/png', data: base64(bytes) }
}

const block = (image: Image) => ({ type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.data } })

test('an image is sized and named by its bytes, and its header gives its dimensions', () => {
  const shot = png(1280, 720)
  expect(byteSize(shot.data)).toBe(33)
  expect(dimensions(shot.data)).toEqual({ width: 1280, height: 720 })
  const gif = base64(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x40, 0x01, 0xf0, 0x00]))
  expect(dimensions(gif)).toEqual({ width: 320, height: 240 })
  // A JPEG's frame header comes after its metadata segment.
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0x58, 0x03, 0x20, 0x03, 0, 0, 0, 0])
  expect(dimensions(base64(jpeg))).toEqual({ width: 800, height: 600 })
  expect(dimensions(base64(new Uint8Array([1, 2, 3, 4])))).toBeUndefined()
  expect(mediaIdOf(shot)).toBe(mediaIdOf({ ...shot }))
  expect(mediaIdOf(shot)).not.toBe(mediaIdOf(png(1280, 721)))
  expect(sizeOfId(mediaIdOf(shot))).toBe(33)
  expect(sizeOfId('../etc/passwd')).toBeUndefined()
})

test('a history page puts a tool result\'s images under its row and pasted ones under their prompt', async () => {
  const shot = png(640, 480), pasted = png(10, 20)
  const transcript = [
    { role: 'user', uuid: 'prompt', text: 'what is this', toolUses: [] },
    { role: 'assistant', uuid: 'call', text: '', toolUses: [{ tool_use_id: 'shot', tool: 'mcp__browser__screenshot', input: {}, text: '' }] },
    { role: 'user', uuid: 'result', text: '', toolUses: [], toolResults: [{ tool_use_id: 'shot', text: '' }] },
  ]
  const api = [
    { role: 'user', content: [block(pasted), { type: 'text', text: 'what is this' }] },
    { role: 'assistant', content: [{ type: 'tool_use', id: 'shot', name: 'mcp__browser__screenshot', input: {} }] },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'shot', content: [{ type: 'text', text: 'ok' }, block(shot)] }] },
  ]
  const host = { session: { messages: async (args: { as?: string }) => (args.as ? api : transcript) } } as unknown as EngineInterface
  const { rows } = await historyPage(host, 'session', 50)
  expect(rows.map(r => r.type)).toEqual(['turn.start', 'media.ref', 'step.update', 'media.ref'])
  expect(rows[1]).toEqual({ v: 1, type: 'media.ref', sessionId: 'session', rowId: 'prompt', mediaId: mediaIdOf(pasted),
    mediaType: 'image/png', size: 33, width: 10, height: 20 })
  expect(rows[3]).toMatchObject({ rowId: 'shot', mediaId: mediaIdOf(shot), width: 640, height: 480 })
  // References only: the bytes never ride along with the page.
  expect(JSON.stringify(rows)).not.toContain(shot.data)
})

function capture() {
  const sent: Message[] = []
  const context: StreamContext = {
    sessionId: 'session', setTurn() {}, setStatus() {},
    link: { now(m) { sent.push(m) }, paced(m) { sent.push(m) }, endBlock() {}, endTurn() {}, present: () => true },
  }
  const hooks = new Map<string, unknown>()
  installStream(((name: string, handler: unknown) => hooks.set(name, handler)) as unknown as On, () => context)
  function fire(name: EventName, event: object, result: object) {
    const handler = hooks.get(name) as (host: object, event: object, next: (e: object) => Promise<object>) => Promise<object>
    return handler({ session: { append: async () => ({}) } }, event, async () => result)
  }
  return { fire, sent }
}

test('a live tool result announces its images under the tool\'s row, and an older build that keeps none announces nothing', async () => {
  const { fire, sent } = capture()
  const shot = png(2, 3)
  const message = { type: 'user', role: 'user', content: [{ type: 'tool_result', tool_use_id: 'read', content: [block(shot)] }] }
  await fire('session.append', { door: 'tool-result', uuid: 'r', origin: { kind: 'tool' }, message }, { uuid: 'r', message })
  expect(sent).toEqual([{ v: 1, type: 'media.ref', sessionId: 'session', rowId: 'read', mediaId: mediaIdOf(shot),
    mediaType: 'image/png', size: 33, width: 2, height: 3 }])
  const plain = { type: 'user', role: 'user', content: [{ type: 'tool_result', tool_use_id: 'read', content: 'text' }] }
  await fire('session.append', { door: 'tool-result', uuid: 'r2', origin: { kind: 'tool' }, message: plain }, { uuid: 'r2', message: plain })
  // A subagent's results stay off the main thread.
  await fire('session.append', { door: 'tool-result', uuid: 'r3', agentId: 'a', origin: { kind: 'tool' }, message }, { uuid: 'r3', message })
  expect(sent.length).toBe(1)
})

test('an image pasted at the computer goes under its prompt\'s row, whichever comes first', async () => {
  const composer = { kind: 'composer' }
  const pasted = png(4, 4)
  const message = { type: 'user', role: 'user', content: [{ type: 'text', text: 'look' }, block(pasted)] }
  // Appended before its turn starts: announced right after the prompt's row.
  const early = capture()
  await early.fire('prompt.submit', { origin: composer, text: 'look' }, { text: 'look' })
  await early.fire('session.append', { door: 'prompt', uuid: 'u1', origin: composer, message }, { uuid: 'u1', message })
  expect(early.sent).toEqual([])
  await early.fire('turn.start', { turnId: 't1', text: 'look' }, { turnId: 't1' })
  expect(early.sent.map(m => m.type)).toEqual(['turn.start', 'media.ref'])
  expect(early.sent[1]).toMatchObject({ rowId: 't1', mediaId: mediaIdOf(pasted) })
  // Appended once its turn runs: announced at once.
  const late = capture()
  await late.fire('prompt.submit', { origin: composer, text: 'look' }, { text: 'look' })
  await late.fire('turn.start', { turnId: 't2', text: 'look' }, { turnId: 't2' })
  await late.fire('session.append', { door: 'prompt', uuid: 'u2', origin: composer, message }, { uuid: 'u2', message })
  expect(late.sent.map(m => m.type)).toEqual(['turn.start', 'media.ref'])
  expect(late.sent[1]).toMatchObject({ rowId: 't2' })
})

test('a phone gets an announced image in parts, and nothing for an unknown id', () => {
  const big = png(100, 100, IMAGE_PART_BYTES * 2)
  const messages = [{ role: 'user', content: [{ type: 'tool_result', tool_use_id: 'read', content: [block(big)] }] }]
  const replies = imageReply('session', mediaIdOf(big), messages)
  expect(replies.map(r => r.type)).toEqual(['media.chunk', 'media.chunk', 'media.chunk'])
  const parts = replies.map(r => (r.type === 'media.chunk' ? r : undefined)!)
  expect(parts.map(p => [p.index, p.total])).toEqual([[0, 3], [1, 3], [2, 3]])
  expect(parts.every((p, i) => i === 2 || b64urlDecode(p.data).length === IMAGE_PART_BYTES)).toBe(true)
  const joined = parts.flatMap(p => [...b64urlDecode(p.data)])
  expect(base64(new Uint8Array(joined))).toBe(big.data)

  const unknown = { v: 1, type: 'media.refused', sessionId: 'session', reason: 'unknown' }
  expect(imageReply('session', mediaIdOf(png(1, 1)), messages)).toEqual([{ ...unknown, mediaId: mediaIdOf(png(1, 1)) }])
  expect(imageReply('session', 'img-x-y', messages)).toEqual([{ ...unknown, mediaId: 'img-x-y' }])
  // An assistant's own blocks are never served.
  expect(imageReply('session', mediaIdOf(big), [{ role: 'assistant', content: [block(big)] }])[0]!.type).toBe('media.refused')
})

test('a phone is told when an announced image exceeds the transfer limit', () => {
  // The 33-byte header ends on a base64 group. Pad the encoded image directly.
  const header = png(1, 1)
  const huge = { ...header, data: header.data + 'AAAA'.repeat(Math.ceil((IMAGE_BYTES_MAX + 1 - 33) / 3)) }
  const hugeId = mediaIdOf(huge)
  const tooLarge = imageReply('session', hugeId, [{ role: 'user', content: [block(huge)] }])
  expect(tooLarge).toEqual([{ v: 1, type: 'media.refused', sessionId: 'session', mediaId: hugeId, reason: 'too-large' }])
})
