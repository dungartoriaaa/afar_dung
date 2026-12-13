import type { EngineInterface, SessionMessage } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { deviceKeyCache } from '../src/bridge/device-keys'
import { cutApi, recentRows, sessionFacts, withRowIds, type ApiRow } from '../src/compat/session'
import type { Identity } from '../src/contracts/identity'
import { permissionDialog } from '../src/mirror/approvals'
import { lastReply } from '../src/mirror/index'
import { taskBoard } from '../src/mirror/tasks'
import { historyPage, historyRead, rememberPrompt } from '../src/views/history'
import { cursorOf, newestOlderFrom, olderPage } from '../src/views/older'
import { findStepDetail } from '../src/views/step-detail'

// Every engine in this file is a build before 2.1.328. The build is read once per
// process, so tests of the 2.1.335 shape live in the other files.

type OldRow = Omit<SessionMessage, 'uuid'>

/**
 * A session as builds before 2.1.328 answer it: no `$.session.info`, a transcript
 * read that refuses `last` and `after` as the engine does, and rows without `uuid`.
 */
function oldSession(rows: OldRow[], api: ApiRow[] = []) {
  const asked: Record<string, unknown>[] = []
  const session = {
    version: async () => ({ version: '2.1.323' }),
    messages: async (args: Record<string, unknown> = {}) => {
      asked.push(args)
      const refused = Object.keys(args).find(key => key !== 'agentId' && key !== 'as')
      if (refused) throw Error('$.session.messages takes { agentId, as } or nothing (not ' + refused + ')')
      return args.as ? api : rows
    },
  }
  return { host: { session } as unknown as EngineInterface, asked }
}

const glob = { tool_use_id: 'glob', tool: 'Glob', input: { pattern: '*.ts' }, text: 'a.ts\nb.ts', result: { numFiles: 2 } }
const ROWS: OldRow[] = [
  { role: 'user', text: 'find files', toolUses: [] },
  { role: 'assistant', text: 'Looking.', toolUses: [glob] },
  { role: 'user', text: '', toolUses: [], toolResults: [{ tool_use_id: 'glob', text: 'a.ts\nb.ts', isError: false }] },
  { role: 'assistant', text: 'Found two.', toolUses: [] },
]
const API: ApiRow[] = [
  { role: 'user', content: [{ type: 'text', text: 'find files' }] },
  { role: 'assistant', content: [{ type: 'tool_use', id: 'glob', name: 'Glob', input: { pattern: '*.ts' } },
    { type: 'text', text: 'Looking.' }] },
  { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'glob', content: 'a.ts\nb.ts' }] },
  { role: 'assistant', content: [{ type: 'text', text: 'Found two.' }] },
]

test('an old row gets an id from its content and its count among equal rows, the same on every read', () => {
  const prompt = (text: string): OldRow => ({ role: 'user', text, toolUses: [] })
  const rows = [prompt('again'), prompt('unique'), prompt('again')]
  const ids = withRowIds(rows).map(row => row.uuid)
  expect(new Set(ids).size).toBe(3)
  expect(withRowIds(rows).map(row => row.uuid)).toEqual(ids)
  // A row the engine stamped keeps its own id.
  expect(withRowIds([{ ...prompt('again'), uuid: 'u1' } as SessionMessage])[0]!.uuid).toBe('u1')
  // The read starting later (a compaction) keeps a row with content of its own; a repeated one can renumber.
  const later = withRowIds(rows.slice(1)).map(row => row.uuid)
  expect(later[0]).toBe(ids[1])
  expect(later[1]).toBe(ids[0])
})

test('the old API form is cut back to the nearest prompt, or kept whole with none before the cut', () => {
  expect(cutApi(API, 1)).toEqual(API)
  const longer: ApiRow[] = [...API, { role: 'user', content: [{ type: 'text', text: 'and the docs' }] },
    { role: 'assistant', content: [{ type: 'text', text: 'Done.' }] }]
  expect(cutApi(longer, 1)).toEqual(longer.slice(4))
  expect(cutApi(longer, 2)).toEqual(longer.slice(4))
  expect(cutApi(longer, 10)).toEqual(longer)
})

test('a history page reads the old rows, never asks for a range, and keeps its ids as the session goes on', async () => {
  const rows = [...ROWS], api = [...API]
  const { host, asked } = oldSession(rows, api)
  const page = await historyPage(host, 's', 50)
  expect(page.hasMore).toBe(false)
  expect(page.rows.map(r => r.type)).toEqual(['turn.start', 'step.update', 'turn.delta', 'turn.delta'])
  const start = page.rows[0] as Extract<typeof page.rows[number], { type: 'turn.start' }>
  expect([start.text, start.from, start.turnId]).toEqual(['find files', 'computer', expect.stringMatching(/^row-/)])
  expect(page.rows[1]).toEqual({ v: 1, type: 'step.update', sessionId: 's', stepId: 'glob', status: 'done',
    tool: 'Glob', text: 'Searched *.ts', detail: '2 files' })
  expect(page.rows.slice(2)).toEqual([
    { v: 1, type: 'turn.delta', sessionId: 's', rowId: start.turnId + ':1', text: 'Looking.' },
    { v: 1, type: 'turn.delta', sessionId: 's', rowId: start.turnId + ':1:0', text: 'Found two.' },
  ])
  // Read again after a reconnect: the same rows, so the phone keeps one copy.
  expect(await historyPage(host, 's', 50)).toEqual(page)
  // A new turn later: the earlier prompt keeps its id.
  rows.push({ role: 'user', text: 'and the docs', toolUses: [] }, { role: 'assistant', text: 'Done.', toolUses: [] })
  api.push({ role: 'user', content: [{ type: 'text', text: 'and the docs' }] }, { role: 'assistant', content: [{ type: 'text', text: 'Done.' }] })
  const grown = await historyPage(host, 's', 50)
  expect(grown.rows.slice(0, 4)).toEqual(page.rows)
  expect(grown.rows.slice(4).map(r => r.type)).toEqual(['turn.start', 'turn.delta'])
  // A short page is the newest rows alone, and says older ones are left.
  const short = await historyPage(host, 's', 2)
  expect([short.hasMore, short.rows]).toEqual([true, grown.rows.slice(4)])
  expect(asked.every(args => !('last' in args) && !('after' in args))).toBe(true)
})

test('an old build pages back above a row by the ids it derives, never asking for a range', async () => {
  const rows: OldRow[] = [], api: ApiRow[] = []
  for (let t = 0; t < 150; t++) {
    rows.push({ role: 'user', text: `part ${t}`, toolUses: [] }, { role: 'assistant', text: `Did part ${t}.`, toolUses: [] })
    api.push({ role: 'user', content: [{ type: 'text', text: `part ${t}` }] }, { role: 'assistant', content: [{ type: 'text', text: `Did part ${t}.` }] })
  }
  const { host, asked } = oldSession(rows, api)
  const read = (last: number) => historyRead(host, 'old', last)
  const whole = await read(4096)
  const newest = await read(50)
  let cursor = newestOlderFrom(newest.rows)
  let shown = newest.rows.slice(newest.rows.findIndex(row => cursorOf(row) === cursor))
  while (cursor) {
    const page = (await olderPage('old', read, cursor))!
    shown = [...page.rows, ...shown]
    cursor = page.olderFrom
  }
  expect(shown).toEqual(whole.rows)
  expect(asked.every(args => !('last' in args) && !('after' in args))).toBe(true)
})

test('a prompt seen live gets its live id and sender back in an old build\'s history, newest first', async () => {
  const rows: OldRow[] = [
    { role: 'user', text: 'run it', toolUses: [] }, { role: 'assistant', text: 'Ran.', toolUses: [] },
    { role: 'user', text: 'run it', toolUses: [] }, { role: 'assistant', text: 'Ran again.', toolUses: [] },
  ]
  const api: ApiRow[] = rows.map(row => ({ role: row.role, content: [{ type: 'text', text: row.text }] }))
  const { host } = oldSession(rows, api)
  // Only the newer of the two equal prompts was seen live, sent from a phone.
  rememberPrompt('live', 'u-live', { from: 'phone' }, 'run it')
  const starts = (await historyPage(host, 'live', 50)).rows.flatMap(r => r.type === 'turn.start' ? [r] : [])
  expect(starts.map(r => [r.from, r.turnId.startsWith('row-') ? 'made' : r.turnId]))
    .toEqual([['computer', 'made'], ['phone', 'u-live']])
})

test('the last reply, a step\'s detail and the task list read the old rows', async () => {
  expect(await lastReply(oldSession(ROWS).host)).toBe('Found two.')
  // A transcript that stops mid-turn has no answer to show.
  expect(await lastReply(oldSession(ROWS.slice(0, 2)).host)).toBe(undefined)
  expect(await findStepDetail(oldSession(ROWS).host, 's', 'glob')).toEqual({ text: 'a.ts\nb.ts', truncated: false })
  const create = { tool_use_id: 'c1', tool: 'TaskCreate', input: { subject: 'Plan' }, result: { task: { id: '1', subject: 'Plan' } } }
  const update = { tool_use_id: 'u1', tool: 'TaskUpdate', input: { taskId: '1', status: 'in_progress' }, result: { success: true } }
  const tasks = oldSession([{ role: 'assistant', text: '', toolUses: [create] }, { role: 'assistant', text: '', toolUses: [update] }])
  expect(await taskBoard(tasks.host, 'old-tasks')).toEqual([{ taskId: '1', text: 'Plan', status: 'in_progress' }])
  expect((await recentRows(tasks.host, 1)).length).toBe(1)
})

test('an old build says nothing of hosting or state, so the permission dialog leaves the computer to Claude Code\'s own prompt', async () => {
  const { host } = oldSession([])
  expect(await sessionFacts(host)).toEqual({})
  const identity = { devices: async () => [] } as unknown as Identity
  expect(await permissionDialog(host, 'https://relay.example', deviceKeyCache(), identity).native()).toBe(true)
})
