import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { cutApi } from '../src/compat/session'
import type { Identity } from '../src/contracts/identity'
import { sessionCommands } from '../src/mirror/commands'
import { phoneControls } from '../src/mirror/controls'
import { registry } from '../src/mirror/registry'
import { transcriptMessages } from '../src/views/transcript'
import type { Message } from '../src/vendor/deps.js'
import { transcript } from './accounts-fakes'
import { localStore } from './mirror-store'

// A live session's older pages, through its commands as a phone asks for them (views/older.ts): the newest page
// names the row to ask older pages from, and each older page comes as a page that goes above that row.

const CWD = '/home/me/code/shop'
const entry = (type: 'user' | 'assistant', uuid: string, parentUuid: string | null, content: unknown, id?: string) =>
  ({ type, uuid, parentUuid, cwd: CWD, entrypoint: 'cli', message: { role: type, ...(id && { id }), content } })

function conversation(turns: number): object[] {
  const out: object[] = []
  let parent: string | null = null
  for (let t = 0; t < turns; t++) {
    out.push(entry('user', `p${t}`, parent, `Prompt ${t}`),
      entry('assistant', `a${t}`, `p${t}`, [{ type: 'text', text: `Reading part ${t}.` }], `m${t}`),
      entry('assistant', `b${t}`, `a${t}`, [{ type: 'tool_use', id: `t${t}`, name: 'Read', input: { file_path: `${CWD}/p${t}.ts` } }], `m${t}`),
      entry('user', `r${t}`, `b${t}`, [{ type: 'tool_result', tool_use_id: `t${t}`, content: `part ${t}` }]),
      entry('assistant', `c${t}`, `r${t}`, [{ type: 'text', text: `Fixed part ${t}.` }], `n${t}`))
    parent = `c${t}`
  }
  return out
}

async function liveSession(turns: number) {
  const whole = transcriptMessages(transcript(...conversation(turns)))
  const messages = async (args: { as?: string; last?: number } = {}) =>
    (args.as ? cutApi(whole.messages, args.last ?? 4096) : whole.rows.slice(-(args.last ?? 4096)))
  const host = { store: localStore(), session: { messages, cwd: async () => CWD } } as unknown as EngineInterface
  const identity = { devices: async () => [{ deviceId: 'phone', ticketId: 'pair' }] } as unknown as Identity
  const summary = { sessionId: 's', title: 'Shop', status: 'idle' }
  await registry(host).write('s', summary, Date.now(), true)
  const sent: Message[] = []
  const commands = sessionCommands(host, identity, 's', {
    summary: () => summary, turn: () => undefined, ended: () => false, active() {}, ping() {}, answer() {},
    send: message => { sent.push(message) }, controls: phoneControls(host), mode: () => undefined, setMode() {},
    expireIfIdle: async () => false,
  })
  /** Asks, lets the page be read apart from the mail, and gives what came: its start and its rows. */
  async function ask(m: Record<string, unknown>) {
    sent.length = 0
    await commands.receive('phone', { v: 1, type: 'history.get', sessionId: 's', ...m } as Message, 'pair')
    for (let i = 0; i < 20_000 && !sent.some(s => s.type === 'session.update'); i++) await Promise.resolve()
    const start = sent.find(s => s.type === 'history.start')
    const end = sent.findIndex(s => s.type === 'session.update')
    return { start: start?.type === 'history.start' ? start : undefined, rows: sent.slice(sent.indexOf(start!) + 1, end) }
  }
  return { ask }
}

test('a live session pages back from the row its newest page names to the start, each page above the last', async () => {
  const session = await liveSession(120)
  const newest = await session.ask({})
  expect(newest.start).toMatchObject({ type: 'history.start', sessionId: 's', hasMore: true, olderFrom: expect.stringMatching(/^p\d+$/) })
  let cursor = newest.start?.olderFrom
  const seen = new Set<string>()
  let pages = 0
  while (cursor) {
    const page = await session.ask({ before: cursor })
    expect(page.start).toMatchObject({ type: 'history.start', sessionId: 's', before: cursor })
    // No revision of its own: the newest page's checks the thread, an older one only goes above it.
    expect(page.start && 'rev' in page.start).toBe(false)
    expect(page.rows.length).toBeLessThanOrEqual(100)
    for (const row of page.rows) {
      const id = row.type === 'turn.start' ? row.turnId : row.type === 'turn.delta' ? row.rowId : row.type === 'step.update' ? row.stepId : ''
      expect(seen.has(id)).toBe(false)
      seen.add(id)
    }
    cursor = page.start?.olderFrom
    pages++
  }
  expect(pages).toBeGreaterThan(3)
  expect(seen.has('p0')).toBe(true)
})

test('a phone that asks by length alone gets the longer page as before', async () => {
  const session = await liveSession(120)
  const page = await session.ask({ last: 150 })
  expect(page.start).toMatchObject({ type: 'history.start', hasMore: true })
  expect(page.start?.before).toBeUndefined()
  expect(page.rows.filter(row => row.type === 'turn.start').length).toBeGreaterThan(20)
})
