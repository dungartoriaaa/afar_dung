import { expect, test } from 'claude-code/testing'

import { openSession } from '../src/launch'
import { REQUEST_KEEP_MS } from '../src/launch/requests'
import { fakeComputer, HOME } from './accounts-fakes'

// A phone's ask for a new session, remembered by its request id
// (launch/requests.ts): an idle computer reads the relay once a minute, so the
// same ask can come again, and must not open a second session.

const SHOP = HOME + '/code/shop'
const GARDEN = HOME + '/code/garden'

function computer() {
  const pc = fakeComputer({
    version: '2.1.335', env: { TMUX: '/tmp/t,1,0' },
    files: { [HOME + '/.claude.json']: JSON.stringify({ projects: { [SHOP]: { hasTrustDialogAccepted: true } } }) },
  })
  pc.folders.add(GARDEN)
  return pc
}

const isLaunch = (argv: readonly unknown[]) => argv.some(a => typeof a === 'string' && a.includes('exec tmux'))

test('a copy of an ask gets the answer the first one had, and opens nothing more', async () => {
  const pc = computer()
  const launches = () => pc.runs.filter(isLaunch).length
  const ask = (requestId: string, more: object = {}) => openSession(pc.$, { v: 1, type: 'session.new', requestId, path: SHOP, ...more })
  const first = await ask('r1', { prompt: 'Fix the cart' })
  expect(first !== undefined && 'sessionId' in first && first.hasPrompt).toBe(true)
  expect(await ask('r1', { prompt: 'Fix the cart' })).toEqual(first)
  expect(launches()).toBe(1)
  // Another ask is another session.
  const second = await ask('r2')
  expect(second !== undefined && 'sessionId' in second && second.sessionId !== (first as { sessionId: string }).sessionId).toBe(true)
  expect(second).toEqual({ sessionId: (second as { sessionId: string }).sessionId })
  expect(launches()).toBe(2)
  // Two copies read in one poll: one terminal, and only the first copy answers.
  const both = await Promise.all([ask('r3'), ask('r3')])
  expect(both.filter(answer => answer === undefined).length).toBe(1)
  expect(launches()).toBe(3)
})

test('a refused ask lets go of its id, and an answer is kept only for a while', async () => {
  const pc = computer()
  const launches = () => pc.runs.filter(isLaunch).length
  const ask = (requestId: string, more: object = {}) => openSession(pc.$, { v: 1, type: 'session.new', requestId, path: GARDEN, ...more })
  expect(await ask('r1')).toEqual({ reason: 'not-trusted' })
  // The person said yes on the phone: the same ask goes again and opens.
  const opened = await ask('r1', { trust: true })
  expect(opened !== undefined && 'sessionId' in opened).toBe(true)
  expect(launches()).toBe(1)
  // Past the time it is kept, the id is new again.
  const kept = pc.store.get('launch.requests')!
  pc.store.set('launch.requests', { value: { r1: { ...(kept.value as Record<string, object>).r1, until: Date.now() - 1 } }, version: kept.version })
  expect(await ask('r1', { trust: true })).not.toEqual(opened)
  expect(launches()).toBe(2)
  expect(REQUEST_KEEP_MS).toBe(600_000)
})
