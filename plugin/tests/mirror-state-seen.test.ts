import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import type { Identity } from '../src/contracts/identity'
import { isAction, mailbox } from '../src/mirror/handoff'
import { noteSeen, registry, seenMark } from '../src/mirror/registry'
import { mirrorSession } from '../src/mirror/session'
import { parseMessage, type Message } from '../src/vendor/deps.js'
import { localStore } from './mirror-store'

const settle = async () => { for (let i = 0; i < 500; i++) await Promise.resolve() }

test('a session one device opened reads as seen on every device, up to the activity it showed, and past a restart', async () => {
  let tick = () => {}
  const store = localStore()
  // The tick start() runs finds no row and reads no mail: a session reads its mail once in 5 s, and the test's tick must.
  let isListHidden = true
  const get = store.get
  store.get = async (key: string, opts?: { isVersioned: boolean }) => {
    if (isListHidden && key === 'mirror.sessions' && !opts) throw new Error('not yet')
    return get(key, opts)
  }
  const host = { store, clock: { after: () => ({ cancel() {} }),
    every: (ms: number, run: () => void) => { if (ms === 1000) tick = run; return { cancel() {} } } } } as unknown as EngineInterface
  const identity = { devices: async () => [{ deviceId: 'iphone', ticketId: 'pair-1' }] } as unknown as Identity
  const mirror = mirrorSession(host, identity, 'https://seen.example', { sessionId: 's', title: 'Totals', status: 'idle', activeAt: 5000 })
  await mirror.start()
  await settle()
  isListHidden = false
  const book = registry(host)
  const owner = (await book.read())[0]!.owner
  // The hub hands a phone's mark to the session's own process, as it does a prompt.
  const seen = (seenAt: number): Extract<Message, { type: 'session.seen' }> => ({ v: 1, type: 'session.seen', sessionId: 's', seenAt })
  expect(isAction(seen(1))).toBe(true)
  await mailbox(host, identity).append(owner, 'iphone', 'pair-1', seen(9000))
  await mailbox(host, identity).append(owner, 'iphone', 'pair-1', seen(3000))
  tick()
  await settle()
  // Never past what the session did (a phone's clock, a turn it had not shown), and never back.
  expect([(await book.read())[0]!.summary.seenAt, await seenMark(host, 's')]).toEqual([5000, 5000])
  await mirror.close()
})

test('the computer keeps the newest mark of the sessions seen last, a bounded few', async () => {
  const host = { store: localStore() } as unknown as EngineInterface
  await noteSeen(host, 'a', 200)
  await noteSeen(host, 'a', 100)
  expect(await seenMark(host, 'a')).toBe(200)
  for (let i = 0; i < 300; i++) await noteSeen(host, 'n' + i, 1000 + i)
  // The longest unseen goes first.
  expect([await seenMark(host, 'a'), await seenMark(host, 'n0'), await seenMark(host, 'n299')]).toEqual([undefined, 1000, 1299])
  expect(await seenMark(host, 'unknown')).toBe(undefined)
})

test("a phone's mark reaches the session through the protocol, and a summary keeps its time and mark", () => {
  const seen = { v: 1, type: 'session.seen', sessionId: 's', seenAt: 5000 }
  expect(parseMessage(seen)).toEqual({ ok: true, message: seen })
  const session = { sessionId: 's', title: 'Totals', status: 'idle', activeAt: 5000, seenAt: 4000 }
  expect(parseMessage({ v: 1, type: 'session.update', session })).toEqual({ ok: true, message: { v: 1, type: 'session.update', session } })
})
