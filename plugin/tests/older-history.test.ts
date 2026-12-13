import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { cutApi } from '../src/compat/session'
import { historyRead, historyRows } from '../src/views/history'
import { cursorOf, newestOlderFrom, olderPage, OLDER_PAGE, type PageRead } from '../src/views/older'
import { transcriptMessages } from '../src/views/transcript'
import type { Message } from '../src/vendor/deps.js'
import { transcript } from './accounts-fakes'

// Older pages (views/older.ts): a phone scrolling up asks for the rows above the oldest it holds, a page at a time,
// read from the end of a live session's transcript. Every row comes once, named as any read names it.

const S = 'live-session'
const CWD = '/home/me/code/shop'
const entry = (type: 'user' | 'assistant', uuid: string, parentUuid: string | null, content: unknown, id?: string) =>
  ({ type, uuid, parentUuid, cwd: CWD, entrypoint: 'cli', message: { role: type, ...(id && { id }), content } })

/** Transcript entries: turns of a prompt, a thought, words, `tools` Reads with their results, and an answer. */
function turns(count: number, tools: (turn: number) => number = () => 1): object[] {
  const out: object[] = []
  let parent: string | null = null
  const add = (row: { uuid: string }) => { out.push(row); parent = row.uuid }
  for (let t = 0; t < count; t++) {
    add(entry('user', `p${t}`, parent, `Prompt ${t}: fix part ${t}`))
    add(entry('assistant', `a${t}-th`, parent, [{ type: 'thinking', thinking: `Thinking about part ${t}`, signature: 's' }], `m${t}-0`))
    add(entry('assistant', `a${t}-w`, parent, [{ type: 'text', text: `Reading part ${t}.` }], `m${t}-0`))
    for (let k = 0; k < tools(t); k++) {
      add(entry('assistant', `a${t}-t${k}`, parent, [{ type: 'tool_use', id: `t${t}-${k}`, name: 'Read', input: { file_path: `${CWD}/p${t}-${k}.ts` } }], `m${t}-${k}`))
      add(entry('user', `r${t}-${k}`, parent, [{ type: 'tool_result', tool_use_id: `t${t}-${k}`, content: `part ${t}.${k}` }]))
    }
    add(entry('assistant', `a${t}-end`, parent, [{ type: 'text', text: `Fixed part ${t}.` }], `m${t}-end`))
  }
  return out
}

/** A live session as 2.1.335 reads it: ranged rows with their uuids, the API form walked back to a prompt. */
function liveSession(entries: object[]) {
  const whole = transcriptMessages(transcript(...entries))
  const reads: number[] = []
  const messages = async (args: { as?: string; last?: number } = {}) => {
    const last = args.last ?? 4096
    if (!args.as) reads.push(last)
    return args.as ? cutApi(whole.messages, last) : whole.rows.slice(-last)
  }
  const host = { session: { messages } } as unknown as EngineInterface
  return { host, reads, whole: historyRows(S, whole.rows, whole.messages, whole.rows.length + 1).rows }
}

const ids = (rows: readonly Message[]) => rows.map(row => cursorOf(row) ?? row.type)

/** Scrolls all the way up: the newest page, then each older page above the last, as the phone asks for them. */
async function scrollUp(read: PageRead, newest: number) {
  const first = (await read(newest))!
  let cursor = first.hasMore ? newestOlderFrom(first.rows) : undefined
  // The rows the phone shows: the newest page from its first prompt (the rows above it come again, named for good).
  let shown = cursor ? first.rows.slice(first.rows.findIndex(row => cursorOf(row) === cursor)) : first.rows
  const sizes: number[] = []
  let ends: boolean | undefined
  while (cursor) {
    const page = (await olderPage(S, read, cursor))!
    sizes.push(page.rows.length)
    shown = [...page.rows, ...shown]
    cursor = page.olderFrom
    ends = !page.hasMore
  }
  return { shown, sizes, ends }
}

test('scrolling up reads every row once, a page of at most 100 at a time, to the start of the conversation', async () => {
  const live = liveSession(turns(130, t => t % 4))
  expect(live.whole.length).toBeGreaterThan(450)
  const { shown, sizes, ends } = await scrollUp(last => historyRead(live.host, S, last), 50)
  expect(ids(shown)).toEqual(ids(live.whole))
  expect(shown).toEqual(live.whole)
  expect(Math.max(...sizes)).toBeLessThanOrEqual(OLDER_PAGE)
  expect(sizes.length).toBeGreaterThan(4)
  expect(ends).toBe(true)
  // Each read takes the rows back to the row asked from and a page more, not the whole transcript each time,
  // and seldom twice for one page.
  expect(live.reads[1]).toBeLessThan(400)
  expect(live.reads.length).toBeLessThanOrEqual(1 + sizes.length * 2)
})

test('a turn longer than a page is cut only where its rows keep their names: from its prompt, read whole', async () => {
  const live = liveSession(turns(34, t => (t === 3 ? 260 : 1)))
  const { shown, sizes, ends } = await scrollUp(last => historyRead(live.host, S, last), 50)
  expect(shown).toEqual(live.whole)
  expect(new Set(ids(shown)).size).toBe(shown.length)
  expect(Math.max(...sizes)).toBeLessThanOrEqual(OLDER_PAGE)
  expect(ends).toBe(true)
})

test('a newest page that is all one turn names no row to ask from: the phone asks for a longer page instead', async () => {
  const live = liveSession(turns(1, () => 200))
  const page = await historyRead(live.host, S, 50)
  expect(page.hasMore).toBe(true)
  expect(newestOlderFrom(page.rows)).toBeUndefined()
})

test('a page never opens on an image: it goes with the row it belongs to, in the same page', async () => {
  const rows = [
    { v: 1, type: 'turn.start', sessionId: S, turnId: 'p0', text: 'Look', from: 'computer' },
    { v: 1, type: 'step.update', sessionId: S, stepId: 's1', status: 'done', tool: 'Read', text: 'Read a.png' },
    { v: 1, type: 'media.ref', sessionId: S, rowId: 's1', mediaId: 'm1', mime: 'image/png', size: 10 },
    { v: 1, type: 'turn.delta', sessionId: S, rowId: 'p0:1', text: 'Seen.' },
    { v: 1, type: 'turn.start', sessionId: S, turnId: 'p1', text: 'Next', from: 'computer' },
  ] as Message[]
  const page = (await olderPage(S, async () => ({ rows, hasMore: false }), 'p1', 2))!
  expect(ids(page.rows)).toEqual(['s1', 'media.ref', 'p0:1'])
  expect(page).toMatchObject({ hasMore: true, olderFrom: 's1' })
})

test('a row no read reaches gives no rows and leaves the rest on the computer', async () => {
  const live = liveSession(turns(20))
  // Compacted away, or cleared: the live read holds no such row.
  expect(await olderPage(S, last => historyRead(live.host, S, last), 'p-gone')).toEqual({ rows: [], hasMore: true })
  // The start of the conversation: nothing older, and none to ask from.
  const start = await olderPage(S, last => historyRead(live.host, S, last), 'p0')
  expect(start).toEqual({ rows: [], hasMore: false })
})

test('rows that came at the end between two pages move nothing: the next page is read from the row asked from', async () => {
  const entries = turns(60)
  const live = liveSession(entries)
  const read = (last: number) => historyRead(live.host, S, last)
  const first = (await read(50))!
  const cursor = newestOlderFrom(first.rows)!
  const before = (await olderPage(S, read, cursor))!
  // Ten more turns run on the computer before the phone asks.
  const grown = liveSession(turns(70))
  const after = (await olderPage(S, last => historyRead(grown.host, S, last), cursor))!
  expect(after).toEqual(before)
})
