import type { EventName, On } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { noteOnComputer, rememberSender, welcomeOnce } from '../src/mirror/notices'
import { installStream, type StreamContext } from '../src/mirror/stream'
import { noticeHost } from './notices-fakes'

// 2.1.339 keeps a mod's notice in the transcript without drawing it (seen in a
// live run); a `$.ui.log` line it draws, after "afar: ". Each note is then that
// line alone, so it shows once.

/** Lets a note the mirror did not wait for finish. */
async function settle() {
  for (let i = 0; i < 20; i++) await Promise.resolve()
}

test('on 2.1.339 a note is one logged line the engine names, never a notice too', async () => {
  const { $, rows, logged, drawn } = noticeHost('2.1.339')
  await noteOnComputer($, 'allowed on Android')
  await noteOnComputer($, 'permission mode set to Plan on Android')
  expect(logged).toEqual(['allowed on Android', 'permission mode set to Plan on Android'])
  expect(rows).toEqual([])
  expect(drawn()).toEqual(['afar: allowed on Android', 'afar: permission mode set to Plan on Android'])
})

test('on 2.1.339 the first-run line is logged once, and is no notice too', async () => {
  const { $, rows, logged } = noticeHost('2.1.339')
  await welcomeOnce($, false)
  await welcomeOnce($, false)
  expect(logged).toEqual(['ready. Type /afar to pair your phone.'])
  expect(rows).toEqual([])
})

test('on 2.1.339 the line under a phone\'s prompt is logged, once', async () => {
  const { $, rows, logged } = noticeHost('2.1.339')
  const hooks = new Map<string, unknown>()
  const link = { now() {}, paced() {}, endBlock() {}, endTurn() {}, present: () => true }
  const context: StreamContext = { sessionId: 'session', setTurn() {}, setStatus() {}, link }
  installStream(((name: string, handler: unknown) => hooks.set(name, handler)) as unknown as On, () => context)
  const call = (name: EventName, event: object, result: object) =>
    (hooks.get(name) as (h: object, e: object, n: () => Promise<object>) => Promise<object>)($, event, async () => result)
  const phone = { kind: 'plugin', name: 'afar' }
  const row = { type: 'user', content: [{ type: 'text', text: 'fix the total' }] }
  rememberSender('fix the total', 'Android')
  await call('prompt.submit', { origin: phone, text: 'fix the total' }, { text: 'fix the total' })
  await call('turn.start', { turnId: 't1', text: 'fix the total' }, { turnId: 't1' })
  await call('session.append', { door: 'prompt', uuid: 'u1', origin: phone, message: row }, { message: row, uuid: 'u1' })
  await settle()
  expect(logged).toEqual(['sent from Android'])
  expect(rows).toEqual([])
})

test('a host that can no longer log loses the note, not the action it describes', async () => {
  const { $ } = noticeHost('2.1.339')
  const closed = { ...$, ui: { log: () => { throw new Error('closed') } } } as unknown as typeof $
  expect(await noteOnComputer(closed, 'denied on Android')).toBeUndefined()
})
