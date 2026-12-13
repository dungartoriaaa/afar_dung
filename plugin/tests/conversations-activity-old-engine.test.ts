import { expect, test } from 'claude-code/testing'

import { conversationsList, projectsList } from '../src/launch'
import { NOW } from './accounts-fakes'
import { computer, MIN } from './conversations-activity-fakes'

// A build without ranged reads (2.1.287) reads each transcript whole: the same times come out.
// Its own file: the engine's version is read once per process.

test('a build without ranged reads dates conversations and projects by their last prompt or answer too', async () => {
  const pc = computer('2.1.287')
  expect((await conversationsList(pc.$)).conversations.map(c => c.usedAt)).toEqual([NOW - 30 * MIN, NOW - 120 * MIN])
  expect((await projectsList(pc.$)).projects.map(p => [p.name, p.usedAt])).toEqual([['garden', NOW - 30 * MIN], ['shop', NOW - 120 * MIN]])
})
