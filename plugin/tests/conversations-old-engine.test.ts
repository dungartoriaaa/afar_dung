import { expect, test } from 'claude-code/testing'

import { conversationsList } from '../src/launch'
import { forgetIndexes } from '../src/launch/transcript-index'
import { closedHistory } from '../src/views/closed'
import { DEFAULT, fakeComputer, HOME, NOW, transcript } from './accounts-fakes'

// Before 2.1.328 the engine reads no ranges: a transcript is read whole, and
// one too large for one read is listed without reading it. A file of its own,
// as the engine's version is learned once per process.

const SHOP = HOME + '/code/shop'
const MIN = 60_000
const SMALL = '11111111-1111-4111-8111-111111111111'
const HUGE = '22222222-2222-4222-8222-222222222222'
const file = (sessionId: string) => `${DEFAULT}/projects/-home-me-code-shop/${sessionId}.jsonl`
const asked = (text: string) => ({ type: 'user', cwd: SHOP, uuid: 'u-' + text, parentUuid: null,
  message: { role: 'user', content: [{ type: 'text', text }] } })

function computer() {
  forgetIndexes()
  return fakeComputer({
    version: '2.1.287',
    files: {
      [HOME + '/.claude.json']: JSON.stringify({ projects: { [SHOP]: { hasTrustDialogAccepted: true } } }),
      [file(SMALL)]: transcript(asked('Small one')),
      [file(HUGE)]: transcript(asked('Huge one'), { type: 'x', pad: 'x'.repeat(4_000_000) }),
    },
    times: { [file(SMALL)]: NOW - MIN, [file(HUGE)]: NOW - 2 * MIN },
  })
}

test('a build without ranged reads reads a transcript whole, and lists one too large unread, in the folder its settings name', async () => {
  const pc = computer()
  const list = await conversationsList(pc.$)
  expect(list.conversations.map(c => [c.sessionId, c.title, c.path])).toEqual([[SMALL, 'Small one', SHOP], [HUGE, '', SHOP]])
})

test('a closed conversation small enough is read whole for its history; one too large for one read is not read', async () => {
  const pc = computer()
  expect((await closedHistory(pc.$, SMALL, 50))?.rows).toEqual([
    { v: 1, type: 'turn.start', sessionId: SMALL, turnId: 'u-Small one', text: 'Small one', from: 'computer' }])
  expect(await closedHistory(pc.$, HUGE, 50)).toBeUndefined()
})
