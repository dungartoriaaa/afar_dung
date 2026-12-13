import { expect, test } from 'claude-code/testing'

import { conversationsList, projectsList } from '../src/launch'
import { forgetIndexes } from '../src/launch/transcript-index'
import { NOW, transcript } from './accounts-fakes'
import { A, answered, asked, B, computer, file, MIN, restarted, SHOP } from './conversations-activity-fakes'

// Conversations and projects dated by their last real activity (launch/transcript-index.ts).

test('a conversation whose file a restart touched keeps the time of its last prompt or answer, and Recent orders by it', async () => {
  const pc = computer()
  const list = await conversationsList(pc.$)
  expect(list.conversations.map(c => [c.sessionId, c.usedAt])).toEqual([[B, NOW - 30 * MIN], [A, NOW - 120 * MIN]])
  // Restarted again after it was read: the rows it added say nothing, so its time stands; a new answer moves it.
  pc.put(file(SHOP, A), pc.text(file(SHOP, A)) + restarted(0), NOW)
  forgetIndexes(false)
  expect((await conversationsList(pc.$)).conversations.map(c => c.usedAt)).toEqual([NOW - 30 * MIN, NOW - 120 * MIN])
  pc.put(file(SHOP, A), pc.text(file(SHOP, A)) + transcript(asked(SHOP, 'And the totals', 1), answered(SHOP, 0)), NOW)
  forgetIndexes(false)
  expect((await conversationsList(pc.$)).conversations.map(c => [c.sessionId, c.usedAt])).toEqual([[A, NOW], [B, NOW - 30 * MIN]])
})

test('an index saved before it kept activity is read again, and one saved since starts a new process warm', async () => {
  const pc = computer()
  await conversationsList(pc.$)
  const saved = [...pc.files.keys()].find(path => /\/conversations\/index-\w+\.json$/.test(path))!
  const old = JSON.parse(pc.text(saved)!) as { v: number; entries: { activeAt?: number }[] }
  // Kept newest file first: A's was touched last.
  expect([old.v, old.entries.map(e => e.activeAt)]).toEqual([2, [NOW - 120 * MIN, NOW - 30 * MIN]])
  const reads: string[] = []
  const read = pc.$.fs.read.bind(pc.$.fs) as (path: string, how?: object) => Promise<unknown>
  Object.assign(pc.$.fs, { read: (path: string, how?: object) => { reads.push(path); return read(path, how) } })
  forgetIndexes()
  await conversationsList(pc.$)
  expect(reads.filter(path => path.endsWith('.jsonl'))).toEqual([])
  pc.put(saved, JSON.stringify({ v: 1, entries: old.entries.map(({ activeAt: _, ...entry }) => entry) }))
  forgetIndexes()
  expect((await conversationsList(pc.$)).conversations.map(c => c.usedAt)).toEqual([NOW - 30 * MIN, NOW - 120 * MIN])
  expect(reads.filter(path => path.endsWith('.jsonl')).length).toBe(2)
})

test('Projects order by their newest conversation\'s last prompt or answer, not by a restart\'s file time', async () => {
  // Read before the index exists, then from it.
  const pc = computer()
  const projects = async () => (await projectsList(pc.$)).projects.map(p => [p.name, p.usedAt])
  expect(await projects()).toEqual([['garden', NOW - 30 * MIN], ['shop', NOW - 120 * MIN]])
  await conversationsList(pc.$)
  expect(await projects()).toEqual([['garden', NOW - 30 * MIN], ['shop', NOW - 120 * MIN]])
  // Each still says how many conversations Claude Code keeps for it.
  expect((await projectsList(pc.$)).projects.map(p => [p.name, p.sessions])).toEqual([['garden', 1], ['shop', 1]])
})
