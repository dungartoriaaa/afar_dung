import { expect, test } from 'claude-code/testing'

import type { Identity } from '../src/contracts/identity'
import { conversationsList } from '../src/launch'
import { forgetIndexes } from '../src/launch/transcript-index'
import { sessionCommands } from '../src/mirror/commands'
import { phoneControls } from '../src/mirror/controls'
import { closedHistory, closedImage } from '../src/views/closed'
import { mediaIdOf } from '../src/views/images'
import { historyRead, historyRows, savedDeliveryImage } from '../src/views/history'
import { cutApi } from '../src/compat/session'
import { transcriptMessages } from '../src/views/transcript'
import { parseMessage, type Message } from '../src/vendor/deps.js'
import { DEFAULT, fakeComputer, HOME, NOW, PROFILES, transcript } from './accounts-fakes'

// A conversation no session has open, read for a phone from its transcript
// (views/closed.ts, views/transcript.ts) with the rows a live session sends.

const SHOP = HOME + '/code/shop'
const S = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const LIVE = '33333333-3333-4333-8333-333333333333'
const file = (sessionId: string, config = DEFAULT) => `${config}/projects/-home-me-code-shop/${sessionId}.jsonl`

const user = (uuid: string, parentUuid: string | null, content: unknown, more: object = {}) =>
  ({ type: 'user', uuid, parentUuid, cwd: SHOP, entrypoint: 'cli', ...more, message: { role: 'user', content } })
const reply = (uuid: string, parentUuid: string, id: string, block: object, more: object = {}) =>
  ({ type: 'assistant', uuid, parentUuid, cwd: SHOP, entrypoint: 'cli', ...more, message: { role: 'assistant', id, content: [block] } })
const said = (text: string) => ({ type: 'text', text })

test('a closed thread can reopen an older page image after its cached window is gone', async () => {
  const data = 'iVBORw0KGgo='
  const image = { type: 'image', source: { type: 'base64', media_type: 'image/png', data } }
  const rows = [user('pad', null, 'x'.repeat(3_000_000)), user('pic', 'pad', [said('Photo'), image])]
  for (let i = 0; i < 700; i++) rows.push(user('p' + i, i ? 'p' + (i - 1) : 'pic', 'x'.repeat(1_600)))
  const pc = computer({ [file(S)]: transcript(...rows) })
  const answer = await closedImage(pc.$, S, mediaIdOf({ mediaType: 'image/png', data }), 450)
  expect(answer?.[0]?.type).toBe('media.chunk')
})

/** A turn: a prompt, Claude's thinking and words, a Read, its result, and the answer; then Claude Code's own note. */
const TURN = [
  user('u1', null, 'Fix the cart'),
  reply('a1', 'u1', 'm1', { type: 'thinking', thinking: 'Let me look', signature: 's' }),
  reply('a2', 'a1', 'm1', said('Reading it.')),
  reply('a3', 'a2', 'm1', { type: 'tool_use', id: 't1', name: 'Read', input: { file_path: SHOP + '/cart.ts' } }),
  user('r1', 'a3', [{ type: 'tool_result', tool_use_id: 't1', content: 'export const total = 1' }], { toolUseResult: { type: 'text' } }),
  reply('a4', 'r1', 'm2', said('Fixed.')),
  user('n1', 'a4', '<system-reminder>note</system-reminder>', { isMeta: true }),
  reply('x1', 'u1', 'm9', said('A subagent'), { isSidechain: true }),
]

function computer(files: Record<string, string>, live: string[] = []) {
  forgetIndexes()
  return fakeComputer({ version: '2.1.335', live, files: { [HOME + '/.claude.json']: JSON.stringify({ projects: {} }), ...files } })
}

test('a transcript reads as a live session reads: its chain from the newest message, without notes or subagents', () => {
  const read = transcriptMessages(transcript(...TURN))
  expect(read.rows.map(r => [r.role, r.uuid, r.text])).toEqual([
    ['user', 'u1', 'Fix the cart'], ['assistant', 'a1', ''], ['assistant', 'a2', 'Reading it.'], ['assistant', 'a3', ''],
    ['user', 'r1', ''], ['assistant', 'a4', 'Fixed.']])
  // A call carries its outcome, as the engine joins them.
  expect(read.rows[3]!.toolUses).toEqual([{ tool_use_id: 't1', tool: 'Read', input: { file_path: SHOP + '/cart.ts' },
    text: 'export const total = 1', result: { type: 'text' } }])
  // One reply's blocks, kept one per entry, are one API message.
  expect(read.messages.map(m => [m.role, m.content.map(b => b.type).join('+')])).toEqual([
    ['user', 'text'], ['assistant', 'thinking+text+tool_use'], ['user', 'tool_result'], ['assistant', 'text']])
  expect([read.isWhole, read.isScript]).toEqual([true, false])

  // A branch left by a rewind is not on the chain.
  const rewound = transcriptMessages(transcript(user('u1', null, 'First'), reply('a1', 'u1', 'm1', said('One')),
    user('u2', 'a1', 'Abandoned'), reply('a2', 'u2', 'm2', said('Old answer')),
    user('u3', 'a1', 'Second'), reply('a3', 'u3', 'm3', said('Two'))))
  expect(rewound.rows.map(r => r.text)).toEqual(['First', 'One', 'Second', 'Two'])
  // Cut at a read's edge: the first line is skipped, and the chain does not reach the start.
  const cut = transcriptMessages('d":"half"}\n' + transcript(reply('a4', 'r1', 'm2', said('Fixed.'))))
  expect([cut.rows.map(r => r.text), cut.isWhole]).toEqual([['Fixed.'], false])
  expect(transcriptMessages(transcript(user('u1', null, 'Summarize', { entrypoint: 'sdk-cli' }))).isScript).toBe(true)
})

test('compaction follows the recorded branch even before a summary or reply is written', () => {
  const before = [user('u0', null, 'Before'), reply('a0', 'u0', 'm0', said('Old'))]
  const boundary = { type: 'system', subtype: 'compact_boundary', uuid: 'c', parentUuid: null, logicalParentUuid: 'a0' }
  const subagent = transcriptMessages(transcript(...before, { ...boundary, isSidechain: true }))
  expect(subagent.rows.map(r => r.text)).toEqual(['Before', 'Old'])
  const atBoundary = transcriptMessages(transcript(...before, boundary))
  expect(atBoundary.rows.map(r => r.text)).toEqual(['Before', 'Old'])
  const current = [
    user('s', 'c', 'This session is being continued', { isCompactSummary: true, isVisibleInTranscriptOnly: true }),
    user('u1', 's', 'After'), reply('a1', 'u1', 'm1', said('New')),
  ]
  const compacted = transcriptMessages(transcript(...before, boundary, ...current))
  expect([compacted.rows.map(r => r.text), compacted.isWhole]).toEqual([['Before', 'Old', 'This session is being continued', 'After', 'New'], true])
  const partial = transcriptMessages(transcript({ ...boundary, parentUuid: 'earlier' }, ...current))
  expect(partial.isWhole).toBe(false)
  expect(partial.rows.map(r => r.text)).toEqual(['This session is being continued', 'After', 'New'])
  const discarded = user('other', 'a0', 'Discarded')
  const twice = transcriptMessages(transcript(...before, discarded, boundary, ...current,
    { ...boundary, uuid: 'c2', logicalParentUuid: 'a1' }, user('u2', 'c2', 'Latest')))
  expect(twice.rows.map(r => r.text)).toEqual(['Before', 'Old', 'This session is being continued', 'After', 'New', 'Latest'])
  const cut = transcriptMessages(transcript(...before, { ...boundary, logicalParentUuid: null }, ...current))
  expect(cut.rows).toEqual(partial.rows)
  expect(cut.isWhole).toBe(true)
  const segment = { ...boundary, logicalParentUuid: 'missing', compactMetadata: { preservedSegment: { tailUuid: 'a0' } } }
  expect(transcriptMessages(transcript(...before, segment, ...current)).rows).toEqual(compacted.rows)
  const forward = { ...segment, compactMetadata: { preservedSegment: { tailUuid: 'a1' } } }
  expect(transcriptMessages(transcript(...before, forward, ...current)).rows).toEqual(partial.rows)
})

test('a boundary stops at a sidechain, loop or ambiguous parent without reviving siblings', () => {
  const old = user('old', null, 'Earlier')
  const boundary = { type: 'system', subtype: 'compact_boundary', uuid: 'c', logicalParentUuid: 'old' }
  const end = user('new', 'c', 'Current')
  for (const entries of [
    [{ ...old, isSidechain: true }, boundary],
    [old, { ...boundary, logicalParentUuid: 'c' }],
    [old, { ...boundary, logicalParentUuid: 'new' }],
    [old, { ...old, message: { content: 'Copy' } }, boundary],
  ]) {
    const read = transcriptMessages(transcript(...entries, end))
    expect(read.rows.map(row => row.uuid)).toEqual(['new'])
    expect(read.isWhole).toBe(true)
  }
  const stale = { type: 'attachment', uuid: 'q', parentUuid: 'old',
    attachment: { type: 'queued_command', prompt: 'Discarded' } }
  const side = reply('side', 'old', 'same', { type: 'tool_use', id: 't', name: 'Read' }, { isSidechain: true })
  const answer = user('r', 'side', [{ type: 'tool_result', tool_use_id: 't', content: 'Discarded' }])
  const read = transcriptMessages(transcript(old, stale, side, answer, reply('a', 'old', 'same', said('Kept')),
    { ...boundary, logicalParentUuid: 'a' }, end))
  expect(read.rows.map(row => row.uuid)).toEqual(['old', 'a', 'new'])
  expect(JSON.stringify(read.messages)).not.toContain('Discarded')
})

test('a closed file cannot link to a row marked as belonging to another session', async () => {
  const pc = computer({ [file(S)]: transcript(user('old', null, 'Other', { sessionId: OTHER }),
    { type: 'system', subtype: 'compact_boundary', uuid: 'c', logicalParentUuid: 'old' },
    user('new', 'c', 'Current', { sessionId: S })) })
  const page = await closedHistory(pc.$, S, 50)
  expect(page?.rows.flatMap(r => r.type === 'turn.start' ? [r.text] : [])).toEqual(['Current'])
})

test('a compaction link beyond the first read grows the window and preserves pagination', async () => {
  const pad = { type: 'metadata', data: 'x'.repeat(2_100_000) }
  const boundary = { type: 'system', subtype: 'compact_boundary', uuid: 'c', logicalParentUuid: 'a' }
  const pc = computer({ [file(S)]: transcript(user('old', null, 'Before'), reply('a', 'old', 'm1', said('Ok')),
    pad, pad, boundary, user('new', 'c', 'After'), reply('b', 'new', 'm2', said('Done'))) })
  const small = await closedHistory(pc.$, S, 2)
  expect(small?.hasMore).toBe(true)
  const full = await closedHistory(pc.$, S, 50)
  expect(full?.rows.flatMap(r => r.type === 'turn.start' ? [r.text] : [])).toEqual(['Before', 'After'])
  expect(full?.hasMore).toBe(false)
})

test('a live page extends a matching compacted suffix but never a different branch', async () => {
  const boundary = { type: 'system', subtype: 'compact_boundary', uuid: 'c', logicalParentUuid: 'a' }
  const current = [user('new', 'c', 'After'), reply('b', 'new', 'm2', said('Done'))]
  const image = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBORw0KGgo=' } }
  const text = transcript(user('old', null, [said('Before'), image]), reply('a', 'old', 'm1', said('Ok')), boundary, ...current)
  const native = transcriptMessages(transcript(...current))
  const host = { session: { info: async () => ({ transcriptPath: '/test/live.jsonl' }),
    messages: async ({ as }: { as?: string }) => as ? native.messages : native.rows },
    fs: { stat: async () => ({ kind: 'file', size: text.length, mtimeMs: 1 }), read: async () => text },
  } as unknown as import('claude-code').EngineInterface
  const prompts = async () => (await historyRead(host, 'live-compacted', 50)).rows.flatMap(m => m.type === 'turn.start' ? [m.text] : [])
  expect(await prompts()).toEqual(['Before', 'After'])
  const ref = (await historyRead(host, 'live-compacted', 50)).rows.find(m => m.type === 'media.ref')
  if (ref?.type !== 'media.ref') throw new Error('Missing image from the earlier page')
  const open = () => savedDeliveryImage(host, 'live-compacted', ref.mediaId)
  expect((await open())?.[0]?.type).toBe('media.chunk')
  native.rows[0]!.uuid = 'different'
  expect(await prompts()).toEqual(['After'])
  expect(await open()).toBe(undefined)
})

test('a closed conversation page holds the rows its live session would send', async () => {
  const pc = computer({ [file(S)]: transcript(...TURN) })
  expect(await closedHistory(pc.$, S, 50)).toEqual({ hasMore: false, rows: [
    { v: 1, type: 'turn.start', sessionId: S, turnId: 'u1', text: 'Fix the cart', from: 'computer' },
    { v: 1, type: 'turn.delta', sessionId: S, rowId: 'u1:0', text: 'Let me look', kind: 'thinking' },
    { v: 1, type: 'turn.delta', sessionId: S, rowId: 'u1:1', text: 'Reading it.' },
    { v: 1, type: 'step.update', sessionId: S, stepId: 't1', tool: 'Read', status: 'done', text: 'Read ' + SHOP + '/cart.ts' },
    { v: 1, type: 'turn.delta', sessionId: S, rowId: 'u1:1:0', text: 'Fixed.' },
  ] })
  // A shorter page says older rows are left.
  const page = (await closedHistory(pc.$, S, 2))!
  expect([page.rows.map(r => r.type), page.hasMore]).toEqual([['turn.delta'], true])
  // Reading never writes.
  expect(pc.touched.filter(t => t.op !== 'read')).toEqual([])
})

test('only a session id of this profile is read, never a hidden conversation or a script run', async () => {
  const pc = computer({
    [file(S)]: transcript(...TURN),
    [file(OTHER, PROFILES + '/work')]: transcript(...TURN),
    [file(LIVE)]: transcript(user('u1', null, 'Summarize the log', { entrypoint: 'sdk-cli' })),
  })
  expect(await closedHistory(pc.$, '../' + S, 50)).toBeUndefined()
  expect(await closedHistory(pc.$, S + '/x', 50)).toBeUndefined()
  expect(await closedHistory(pc.$, OTHER, 50)).toBeUndefined()
  expect(await closedHistory(pc.$, LIVE, 50)).toBeUndefined()
  await pc.$.store.set('mirror.hidden.' + S, true)
  expect(await closedHistory(pc.$, S, 50)).toBeUndefined()
  expect(pc.touched.some(t => t.path.startsWith(PROFILES))).toBe(false)
})

test('a conversation Afar ran with no window for a person reads as any other, though its rows say -p', async () => {
  const continued = [...TURN.slice(0, 6), user('u2', 'a4', 'And the tax', { entrypoint: 'sdk-cli' }),
    reply('a5', 'u2', 'm3', said('Done.'), { entrypoint: 'sdk-cli' })]
  const pc = computer({ [file(S)]: transcript(...continued), [file(LIVE)]: transcript(user('u1', null, 'Hi', { entrypoint: 'sdk-cli' })) })
  expect(await closedHistory(pc.$, S, 50)).toBeUndefined()
  await pc.$.store.set('launch.headless.' + S, NOW)
  await pc.$.store.set('launch.headless.' + LIVE, NOW)
  expect((await closedHistory(pc.$, S, 50))?.rows.some(r => r.type === 'turn.delta' && r.text === 'Done.')).toBe(true)
  // Started with no window from the phone, it is listed too: a person sat at it.
  expect((await conversationsList(pc.$)).conversations.map(c => c.sessionId).sort()).toEqual([S, LIVE].sort())
})

test('of a transcript too large for one read only its end is read, and more of it only when the page needs it', async () => {
  const pad = user('p', null, [{ type: 'text', text: 'x'.repeat(4_100_000) }])
  const rows: object[] = [pad]
  for (let i = 0; i < 30; i++) rows.push(user('u' + i, i ? 'a' + (i - 1) : 'p', 'Prompt ' + i), reply('a' + i, 'u' + i, 'm' + i, said('Answer ' + i)))
  const text = transcript(...rows)
  const pc = computer({ [file(S)]: text })
  const reads: { offset?: number; length?: number }[] = []
  const read = pc.$.fs.read.bind(pc.$.fs) as (path: string, how?: object) => Promise<unknown>
  Object.assign(pc.$.fs, { read: (path: string, how?: { offset?: number; length?: number }) => {
    if (path === file(S)) reads.push({ offset: how?.offset, length: how?.length })
    return read(path, how)
  } })
  const page = (await closedHistory(pc.$, S, 10))!
  expect([page.rows.at(-1), page.hasMore]).toEqual([{ v: 1, type: 'turn.delta', sessionId: S, rowId: 'u29:0', text: 'Answer 29' }, true])
  expect(reads).toEqual([{ offset: text.length - 1024 * 1024, length: 1024 * 1024 }])
  // A longer page than the end holds: only what lies before the end already read, ending at its first whole line.
  // That holds no whole line (the 4.1 MB prompt), so a longer read reaches the start, and the page is whole.
  reads.length = 0
  const firstLine = text.indexOf('\n') + 1
  const longer = (await closedHistory(pc.$, S, 100))!
  expect(reads).toEqual([{ offset: firstLine - 4_000_000, length: 4_000_000 }, { offset: 0, length: firstLine }])
  expect([longer.rows.filter(r => r.type === 'turn.start').length, longer.hasMore]).toEqual([31, false])
  // Asked again, as a phone opening the thread again does: nothing is read, and the transcript is not looked up again.
  reads.length = 0
  const looks: string[] = []
  const list = pc.$.fs.list.bind(pc.$.fs) as (path: string) => Promise<unknown>
  Object.assign(pc.$.fs, { list: (path: string) => { looks.push(path); return list(path) } })
  expect(await closedHistory(pc.$, S, 100)).toEqual(longer)
  expect([reads, looks]).toEqual([[], []])
  // Grown since: read afresh from its new end.
  const grown = text + transcript(user('u30', 'a29', 'Prompt 30'), reply('a30', 'u30', 'm30', said('Answer 30')))
  await pc.$.fs.write(file(S), grown)
  expect((await closedHistory(pc.$, S, 10))!.rows.at(-1)).toEqual({ v: 1, type: 'turn.delta', sessionId: S, rowId: 'u30:0', text: 'Answer 30' })
  expect(reads).toEqual([{ offset: grown.length - 1024 * 1024, length: 1024 * 1024 }])
})

test('the end of a transcript is read back by whole lines, so a character cut by a read is never shown cut', async () => {
  // Multi-byte words near every read's edge: a page made of several reads equals one made from the file whole.
  const rows: object[] = [user('p', null, 'Start')]
  for (let i = 0; i < 400; i++) rows.push(user('u' + i, i ? 'a' + (i - 1) : 'p', 'Câu hỏi ' + i + ' 日本語 ' + 'é'.repeat(9_000 + i)),
    reply('a' + i, 'u' + i, 'm' + i, said('Trả lời ' + i + ' ' + '中'.repeat(4_000))))
  const text = transcript(...rows)
  const bytes = new TextEncoder().encode(text)
  expect(bytes.length).toBeGreaterThan(8_000_000)
  const pc = computer({ [file(S)]: text })
  // The fake reads text by characters; this file is read by bytes, as Claude Code reads one, cutting characters.
  Object.assign(pc.$.fs, {
    stat: async () => ({ kind: 'file', size: bytes.length, mtimeMs: NOW }),
    read: async (_path: string, how?: { offset: number; length: number }) => new TextDecoder().decode(how ? bytes.slice(how.offset, how.offset + how.length) : bytes),
  })
  const page = (await closedHistory(pc.$, S, 450))!
  const whole = transcriptMessages(text)
  expect(page.rows).toEqual(historyRows(S, whole.rows.slice(-450), cutApi(whole.messages, 450), 450).rows)
  expect(JSON.stringify(page.rows)).not.toContain('\uFFFD')
})

/** The hub's commands on this computer, with what each phone was sent. */
function hub(pc: ReturnType<typeof fakeComputer>) {
  const sent: Message[] = []
  const identity = { devices: async () => [{ deviceId: 'phone', ticketId: 'pair' }] } as unknown as Identity
  const commands = sessionCommands(pc.$, identity, 'hub', {
    summary: () => ({ sessionId: 'hub-session', status: 'idle', title: '' }), turn: () => undefined, ended: () => false,
    active() {}, ping() {}, answer() {}, send: message => { sent.push(message) },
    controls: phoneControls(pc.$), mode: () => undefined, setMode() {}, expireIfIdle: async () => false,
  })
  /** Lets work the hub did not wait for run on, until `done` holds. */
  async function until(done: () => boolean) {
    for (let i = 0; i < 10_000 && !done(); i++) await Promise.resolve()
  }
  return { sent, receive: (m: Message) => commands.receive('phone', m, 'pair'), until }
}

test('the hub answers history.get and media.get for a conversation no session has open, without holding up its mail', async () => {
  const image = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBORw0KGgo=' } }
  const pc = computer({ [file(S)]: transcript(...TURN, user('u2', 'a4', [image, said('This one')]), reply('a5', 'u2', 'm3', said('Seen.'))) })
  const phone = hub(pc)
  await phone.receive({ v: 1, type: 'history.get', sessionId: S })
  // Answered after the hub went back to its mail.
  expect(phone.sent).toEqual([])
  await phone.until(() => phone.sent.some(m => m.type === 'session.update'))
  expect(phone.sent[0]).toEqual({ v: 1, type: 'history.start', sessionId: S })
  // The page ends as a live session's does, with the conversation as ended, so no phone keeps waiting for more.
  expect(phone.sent.at(-1)).toEqual({ v: 1, type: 'session.update', session: { sessionId: S, title: '', status: 'ended' } })
  expect(phone.sent.at(-2)).toEqual({ v: 1, type: 'turn.delta', sessionId: S, rowId: 'u2:0', text: 'Seen.' })
  const ref = phone.sent.find(m => m.type === 'media.ref')
  expect(ref?.type === 'media.ref' && ref.rowId).toBe('u2')
  phone.sent.length = 0
  await phone.receive({ v: 1, type: 'media.get', sessionId: S, mediaId: ref?.type === 'media.ref' ? ref.mediaId : '' })
  await phone.until(() => phone.sent.length > 0)
  expect(phone.sent.map(m => m.type)).toEqual(['media.chunk'])
  // One a phone may not read gets nothing.
  phone.sent.length = 0
  await phone.receive({ v: 1, type: 'history.get', sessionId: OTHER })
  await phone.until(() => false)
  expect(phone.sent).toEqual([])
  // Once the conversations were listed, the end names it as the list does; one Afar saw end, as its registry kept it.
  await conversationsList(pc.$)
  await phone.receive({ v: 1, type: 'history.get', sessionId: S })
  await phone.until(() => phone.sent.some(m => m.type === 'session.update'))
  const ended = phone.sent.at(-1)!
  expect(ended).toEqual({ v: 1, type: 'session.update', session: { sessionId: S, title: 'Fix the cart', status: 'ended', folder: '~/code/shop' } })
  expect(parseMessage(ended)).toEqual({ ok: true, message: ended })
  await pc.$.store.set('mirror.sessions', [{ owner: 'gone', summary: { sessionId: S, title: 'Cart rounding', status: 'idle', folder: '~/code/shop' },
    seen: Date.now() - 600_000, activity: 0, decisionPending: false, endedAt: Date.now() - 60_000 }])
  phone.sent.length = 0
  await phone.receive({ v: 1, type: 'history.get', sessionId: S })
  await phone.until(() => phone.sent.some(m => m.type === 'session.update'))
  expect(phone.sent.at(-1)).toEqual({ v: 1, type: 'session.update', session: { sessionId: S, title: 'Cart rounding', status: 'ended', folder: '~/code/shop' } })
})

test('scrolling up a closed conversation reads it a page at a time above the oldest row shown, each row once', async () => {
  // 150 turns of a prompt, Claude's words, a Read and its answer, and the outcome.
  const rows: object[] = []
  let parent: string | null = null
  for (let t = 0; t < 150; t++) {
    rows.push(user(`u${t}`, parent, `Fix part ${t}`), reply(`a${t}`, `u${t}`, `m${t}`, said(`Reading part ${t}.`)),
      reply(`b${t}`, `a${t}`, `m${t}`, { type: 'tool_use', id: `t${t}`, name: 'Read', input: { file_path: `${SHOP}/p${t}.ts` } }),
      user(`r${t}`, `b${t}`, [{ type: 'tool_result', tool_use_id: `t${t}`, content: `part ${t}` }], { toolUseResult: { type: 'text' } }),
      reply(`c${t}`, `r${t}`, `n${t}`, said(`Fixed part ${t}.`)))
    parent = `c${t}`
  }
  const text = transcript(...rows)
  const whole = transcriptMessages(text)
  const all = historyRows(S, whole.rows, whole.messages, whole.rows.length + 1).rows
  const phone = hub(computer({ [file(S)]: text }))
  const ask = async (m: Message) => {
    phone.sent.length = 0
    await phone.receive(m)
    await phone.until(() => phone.sent.some(sent => sent.type === 'session.update'))
    const start = phone.sent[0]!
    return { start: start.type === 'history.start' ? start : undefined, rows: phone.sent.slice(1, -1) }
  }
  const newest = await ask({ v: 1, type: 'history.get', sessionId: S })
  // The newest page names the row an older one is asked from: its first prompt.
  expect(newest.start).toEqual({ v: 1, type: 'history.start', sessionId: S, hasMore: true, olderFrom: expect.stringMatching(/^u\d+$/) })
  let cursor = newest.start?.olderFrom
  let shown = newest.rows.slice(newest.rows.findIndex(row => row.type === 'turn.start' && row.turnId === cursor))
  let pages = 0
  while (cursor) {
    const page = await ask({ v: 1, type: 'history.get', sessionId: S, before: cursor })
    expect(page.start).toMatchObject({ type: 'history.start', sessionId: S, before: cursor })
    expect(parseMessage(page.start!)).toEqual({ ok: true, message: page.start })
    expect(page.rows.length).toBeLessThanOrEqual(100)
    shown = [...page.rows, ...shown]
    cursor = page.start?.olderFrom
    if (!cursor) expect(page.start?.hasMore).toBeUndefined()
    pages++
  }
  expect(pages).toBeGreaterThan(5)
  expect(shown).toEqual(all)
})

test('the hub starts a new session after its reply returns: starting Claude Code holds up none of its mail', async () => {
  const pc = computer({})
  const phone = hub(pc)
  await phone.receive({ v: 1, type: 'session.new', requestId: 'n', path: SHOP })
  expect(phone.sent).toEqual([])
  await phone.until(() => phone.sent.length > 0)
  expect(phone.sent.map(m => [m.type, 'requestId' in m && m.requestId])).toEqual([[expect.stringMatching(/^session\.(opened|refused)$/), 'n']])
})

test('the hub lists conversations after its reply returns, and a resume of an open one passes its prompt on as a message', async () => {
  const pc = computer({ [file(S)]: transcript(...TURN), [file(LIVE)]: transcript(user('u1', null, 'Ship it')) }, [LIVE])
  const phone = hub(pc)
  await phone.receive({ v: 1, type: 'conversations.get', query: 'cart' })
  expect(phone.sent).toEqual([])
  await phone.until(() => phone.sent.length > 0)
  expect(phone.sent).toEqual([{ v: 1, type: 'conversations.list', query: 'cart', conversations: [
    { sessionId: S, title: 'Fix the cart', folder: '~/code/shop', path: SHOP, usedAt: NOW, isTrusted: false }] }])
  phone.sent.length = 0
  await phone.receive({ v: 1, type: 'session.resume', requestId: 'r', sessionId: LIVE, prompt: 'Carry on' })
  // Answered apart from the rest of the mail: a wake takes seconds.
  const mailOf = async () => await pc.$.store.get('mirror.mail.' + LIVE) as { owner: string; message: Message }[] | undefined
  for (let i = 0; i < 500 && !(await mailOf())?.length; i++) await Promise.resolve()
  // It says it took the prompt, so the phone does not send it again.
  expect(phone.sent).toEqual([{ v: 1, type: 'session.opened', requestId: 'r', sessionId: LIVE, hasPrompt: true }])
  // Its own process takes it from its mailbox, as a prompt sent in its thread.
  const mail = (await mailOf())!
  expect(mail.map(e => [e.owner, e.message])).toEqual([['o-' + LIVE,
    { v: 1, type: 'prompt.send', sessionId: LIVE, promptId: 'r', text: 'Carry on' }]])
})

/** A long conversation as heavy use leaves it: pasted screenshots, long tool output, `count` turns. */
function heavyTranscript(count: number): string {
  const shot = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'A'.repeat(300_000) } }
  const rows: object[] = []
  let parent: string | null = null
  for (let i = 0; i < count; i++) {
    const turn = [
      user(`p${i}`, parent, [shot, said('Look at this ' + i)]),
      reply(`c${i}`, `p${i}`, `m${i}`, { type: 'tool_use', id: `t${i}`, name: 'Bash', input: { command: 'npm test' } }),
      user(`r${i}`, `c${i}`, [{ type: 'tool_result', tool_use_id: `t${i}`, content: 'ok '.repeat(20_000) }], { toolUseResult: { stdout: 'ok' } }),
      reply(`d${i}`, `r${i}`, `n${i}`, said('Done ' + i)),
    ]
    rows.push(...turn)
    parent = `d${i}`
  }
  return transcript(...rows)
}

test('the hub answers a ping while both the history page and conversations list are waiting for long transcripts', { timeoutMs: 30_000 }, async () => {
  // About 40 MB for the conversation opened, and 12 others of about 4 MB each.
  const files: Record<string, string> = { [file(S)]: heavyTranscript(110) }
  const other = heavyTranscript(11)
  for (let i = 0; i < 12; i++) files[file(`${String(i).padStart(8, '4')}-4444-4444-8444-444444444444`)] = other
  const pc = computer(files, ['hub-session'])
  const read = pc.$.fs.read.bind(pc.$.fs) as (path: string, how?: object) => Promise<unknown>
  const waiting = new Set<string>()
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  Object.assign(pc.$.fs, { read: async (path: string, how?: object) => {
    if (path in files) {
      waiting.add(path)
      await gate
    }
    return read(path, how)
  } })
  const phone = hub(pc)
  const listAt = () => phone.sent.findIndex(m => m.type === 'session.list')
  try {
    await phone.receive({ v: 1, type: 'history.get', sessionId: S, last: 450 })
    await phone.until(() => waiting.has(file(S)))
    expect(waiting.has(file(S))).toBe(true)
    await phone.receive({ v: 1, type: 'conversations.get' })
    await phone.until(() => waiting.size > 1)
    expect(waiting.size).toBeGreaterThan(1)
    await phone.receive({ v: 1, type: 'ping' })
    expect(listAt()).toBeGreaterThanOrEqual(0)
    expect(phone.sent.some(m => m.type === 'history.start' || m.type === 'conversations.list')).toBe(false)
  } finally {
    release()
  }
  // The page and the list still come, after the ping's answer.
  await phone.until(() => phone.sent.some(m => m.type === 'session.update') && phone.sent.some(m => m.type === 'conversations.list'))
  expect(phone.sent.findIndex(m => m.type === 'history.start')).toBeGreaterThan(listAt())
  expect(phone.sent.findIndex(m => m.type === 'conversations.list')).toBeGreaterThan(listAt())
  expect(phone.sent.some(m => m.type === 'session.update')).toBe(true)
})
