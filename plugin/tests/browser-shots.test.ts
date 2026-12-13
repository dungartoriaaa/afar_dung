import type { EngineInterface, Hook, On } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Identity } from '../src/contracts/identity'
import { installBrowser } from '../src/browser/index'
import { sessionCommands } from '../src/mirror/commands'
import { phoneControls } from '../src/mirror/controls'
import { registry } from '../src/mirror/registry'
import { installStream, type StreamContext } from '../src/mirror/stream'
import { historyPage } from '../src/views/history'
import { b64urlDecode, b64urlEncode, type Message } from '../src/vendor/deps.js'
import { mediaIdOf } from '../src/views/images'
import { recordShot, shotRef, shotReply } from '../src/views/shots'
import { browserHooks, fakeComputer, fakeHost } from './browser-fakes'
import { localStore } from './mirror-store'

// A browser screenshot on the phone: under its step's row, live and in a
// history page, its bytes read back only from the file this mod wrote.

function base64(bytes: Uint8Array): string {
  const url = b64urlEncode(bytes).replace(/-/g, '+').replace(/_/g, '/')
  return url + '='.repeat((4 - (url.length % 4)) % 4)
}

/** A PNG's header saying its size, then `extra` bytes of filler. */
function png(width: number, height: number, extra = 0): string {
  const bytes = new Uint8Array(33 + extra)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
  new DataView(bytes.buffer).setUint32(16, width)
  new DataView(bytes.buffer).setUint32(20, height)
  for (let i = 33; i < bytes.length; i++) bytes[i] = i % 251
  return base64(bytes)
}

async function screenshotTaken(data: string) {
  const hooks = browserHooks(installBrowser)
  const work = fakeHost(6600, 'Work')
  work.cdp = method => (method === 'Page.captureScreenshot' ? { data } : {})
  const computer = fakeComputer({ version: '2.1.335', hosts: [work], answers: ['Allow example.com'] })
  await hooks.start(computer.$)
  await hooks.tool(computer.$, 'browser_open', { url: 'https://example.com/' })
  const tabId = work.tabs[0]!.tabId
  const said = (await hooks.tool(computer.$, 'browser_screenshot', { tabId, tool_use_id: 'shot-1' })).result!
  const path = /saved to (\S+)\./.exec(said)![1]!
  return { computer, tabId, path }
}

test('a screenshot is announced under its row and its bytes come from the file this mod wrote, for this session alone', async () => {
  const data = png(1280, 800, 300)
  const { computer, path } = await screenshotTaken(data)
  const ref = shotRef('session-1', 'shot-1')!
  expect(ref).toEqual({ v: 1, type: 'media.ref', sessionId: 'session-1', rowId: 'shot-1', mediaId: mediaIdOf({ mediaType: 'image/png', data }),
    mediaType: 'image/png', size: 333, width: 1280, height: 800 })
  // Never the path: the phone names the image by its bytes.
  expect(JSON.stringify(ref)).not.toContain('screenshots')
  expect(shotRef('session-1', 'another-step')).toBeUndefined()
  expect(shotRef('another-session', 'shot-1')).toBeUndefined()

  const replies = (await shotReply(computer.$, 'session-1', ref.mediaId))!
  expect(replies.map(r => r.type)).toEqual(['media.chunk'])
  const chunk = replies[0]!.type === 'media.chunk' ? replies[0]! : undefined
  expect(base64(b64urlDecode(chunk!.data))).toBe(data)
  // Another session, or an id it never announced, is not this record's to answer.
  expect(await shotReply(computer.$, 'another-session', ref.mediaId)).toBeUndefined()
  expect(await shotReply(computer.$, 'session-1', mediaIdOf({ mediaType: 'image/png', data: png(1, 1) }))).toBeUndefined()

  // A file changed or gone since is not the image announced.
  const refused = [{ v: 1, type: 'media.refused', sessionId: 'session-1', mediaId: ref.mediaId, reason: 'unknown' }]
  computer.files.set(path, { base64: png(1280, 801, 300) })
  expect(await shotReply(computer.$, 'session-1', ref.mediaId)).toEqual(refused)
  computer.files.delete(path)
  expect(await shotReply(computer.$, 'session-1', ref.mediaId)).toEqual(refused)
})

function capture() {
  const sent: Message[] = []
  const context: StreamContext = {
    sessionId: 'session-1', setTurn() {}, setStatus() {},
    link: { now(m) { sent.push(m) }, paced(m) { sent.push(m) }, endBlock() {}, endTurn() {}, present: () => true },
  }
  const hooks = new Map<string, unknown>()
  installStream(((name: string, handler: unknown) => hooks.set(name, handler)) as unknown as On, () => context)
  return { hooks, sent }
}

test('the phone sees the screenshot right after its finished row, live and when the thread loads its history', async () => {
  const data = png(640, 480)
  await screenshotTaken(data)
  const ref = shotRef('session-1', 'shot-1')!
  const { hooks, sent } = capture()
  // The model stream opens the row, then the call runs.
  const result = { turnId: 't', index: 0, answer: '', toolUses: [], stopReason: 'tool_use', usage: null } as const
  async function* source() {
    yield { kind: 'tool', id: 'shot-1', name: 'mcp__afar__browser_screenshot', index: 0 } as const
    return result
  }
  const next = () => Object.assign(source(), { result: Promise.resolve(result) })
  const turnStep = hooks.get('turn.step') as Hook<'turn.step'>
  for await (const _ of turnStep({} as EngineInterface, { turnId: 't', index: 0, model: 'test', messageCount: 1 },
    next as unknown as Parameters<Hook<'turn.step'>>[2])) { /* the model step */ }
  const call = hooks.get('tool.call') as (h: object, e: object, next: (e: object) => Promise<object>) => Promise<object>
  await call({}, { tool_use_id: 'shot-1', tool: 'mcp__afar__browser_screenshot', tabId: 7 }, async () => ({ result: 'saved' }))
  expect(sent.map(m => [m.type, m.type === 'step.update' ? m.text : m.type === 'media.ref' ? m.rowId : ''])).toEqual([
    ['step.update', 'Take a screenshot'], ['step.update', 'Take a screenshot'], ['step.update', 'Took a screenshot'], ['media.ref', 'shot-1'],
  ])
  expect(sent.at(-1)).toEqual(ref)

  const transcript = [
    { role: 'user', uuid: 'prompt', text: 'check the page', toolUses: [] },
    { role: 'assistant', uuid: 'call', text: '', toolUses: [{ tool_use_id: 'shot-1', tool: 'mcp__afar__browser_screenshot', input: { tabId: 7 }, text: 'saved' }] },
    { role: 'user', uuid: 'result', text: '', toolUses: [], toolResults: [{ tool_use_id: 'shot-1', text: 'saved' }] },
  ]
  const api = [
    { role: 'user', content: [{ type: 'text', text: 'check the page' }] },
    { role: 'assistant', content: [{ type: 'tool_use', id: 'shot-1', name: 'mcp__afar__browser_screenshot', input: { tabId: 7 } }] },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'shot-1', content: [{ type: 'text', text: 'saved' }] }] },
  ]
  const host = { session: { messages: async (args: { as?: string }) => (args.as ? api : transcript) } } as unknown as EngineInterface
  const { rows } = await historyPage(host, 'session-1', 50)
  expect(rows.map(r => r.type)).toEqual(['turn.start', 'step.update', 'media.ref'])
  expect(rows[1]).toMatchObject({ stepId: 'shot-1', text: 'Took a screenshot', status: 'done' })
  expect(rows[2]).toEqual(ref)
})

test("a phone's media.get is answered with the screenshot's parts; a path or a made-up id is refused", async () => {
  const data = png(100, 100, 250_000)
  const files = new Map<string, string>([['C:\\data\\screenshots\\shot-1.png', data]])
  const host = {
    store: localStore(),
    session: { messages: async () => [] },
    clock: { after: () => ({ cancel() {} }) },
    fs: { read: async (path: string, options: { offset: number; length: number }) => {
      const bytes = atob(files.get(path) ?? '')
      return { base64: btoa(bytes.slice(options.offset, options.offset + options.length)) }
    } },
  } as unknown as EngineInterface
  recordShot('one', 'step-1', 'C:\\data\\screenshots\\shot-1.png', { mediaType: 'image/png', data })
  const sent: Message[] = []
  const summary = { sessionId: 'one', title: '', status: 'idle' }
  const identity = { devices: async () => [{ deviceId: 'phone', ticketId: 'pair' }] } as unknown as Identity
  const commands = sessionCommands(host, identity, 'owner', { summary: () => summary, turn: () => undefined,
    ended: () => false, active() {}, ping() {}, answer() {}, send: m => { sent.push(m) },
    controls: phoneControls(host), mode: () => undefined, setMode() {}, expireIfIdle: async () => false })
  await registry(host).write('owner', summary, Date.now(), true)
  // An image is read apart from the mail: its answer follows the receive.
  const get = async (mediaId: string) => {
    await commands.receive('phone', { v: 1, type: 'media.get', sessionId: 'one', mediaId }, 'pair')
    for (let i = 0; i < 500; i++) await Promise.resolve()
  }

  const mediaId = shotRef('one', 'step-1')!.mediaId
  await get(mediaId)
  const parts = sent.filter(m => m.type === 'media.chunk')
  expect(parts.map(m => (m.type === 'media.chunk' ? [m.index, m.total] : []))).toEqual([[0, 3], [1, 3], [2, 3]])
  const joined = parts.flatMap(m => (m.type === 'media.chunk' ? [...b64urlDecode(m.data)] : []))
  expect(base64(new Uint8Array(joined))).toBe(data)

  sent.length = 0
  await get('C:\\data\\screenshots\\shot-1.png')
  await get('img-1-2')
  expect(sent.map(m => (m.type === 'media.refused' ? m.reason : m.type))).toEqual(['unknown', 'unknown'])
})

test("a page's images are found in one read of the transcript, and an image added since in a new one", async () => {
  const image = (data: string) => ({ mediaType: 'image/png', data })
  const block = (data: string) => ({ type: 'image', source: { type: 'base64', media_type: 'image/png', data } })
  const first = png(10, 10, 300), second = png(20, 20, 300), later = png(30, 30, 300)
  const messages = [{ role: 'user', content: [block(first), block(second)] }]
  let reads = 0
  const host = {
    store: localStore(),
    session: { messages: async ({ last }: { last?: number } = {}) => { reads++; return messages.slice(-(last ?? messages.length)) } },
    clock: { after: () => ({ cancel() {} }) },
  } as unknown as EngineInterface
  const sent: Message[] = []
  const summary = { sessionId: 'two', title: '', status: 'idle' }
  const identity = { devices: async () => [{ deviceId: 'phone', ticketId: 'pair' }] } as unknown as Identity
  const commands = sessionCommands(host, identity, 'owner', { summary: () => summary, turn: () => undefined,
    ended: () => false, active() {}, ping() {}, answer() {}, send: m => { sent.push(m) },
    controls: phoneControls(host), mode: () => undefined, setMode() {}, expireIfIdle: async () => false })
  await registry(host).write('owner', summary, Date.now(), true)
  const get = async (data: string) => {
    await commands.receive('phone', { v: 1, type: 'media.get', sessionId: 'two', mediaId: mediaIdOf(image(data)) }, 'pair')
    for (let i = 0; i < 500; i++) await Promise.resolve()
  }
  await get(first)
  await get(second)
  expect(reads).toBe(1)
  messages.push({ role: 'user', content: [block(later)] })
  await get(later)
  expect(reads).toBe(2)
  expect(sent.filter(m => m.type === 'media.chunk').length).toBe(3)
  const older = png(40, 40, 300)
  messages.unshift({ role: 'user', content: [block(older)] }, ...Array.from({ length: 500 }, () => ({ role: 'user', content: [] })))
  await get(older)
  expect(sent.at(-1)?.type).toBe('media.chunk')
})
