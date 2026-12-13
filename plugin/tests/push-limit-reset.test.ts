import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { forgetStop, fullWindow, rememberStop, resetLine } from '../src/push/limit-reset'
import { localStore } from './mirror-store'

const FIVE = '2027-01-01T16:00:00'
const WEEK = '2027-01-03T09:00:00'

function host(limits: object[], store = localStore()) {
  return { store, session: { usage: async () => ({ rateLimits: limits }) } } as unknown as EngineInterface
}

test('a stop names the full window that resets last, and none when no window is full', async () => {
  expect(await fullWindow(host([{ kind: 'five_hour', percentUsed: 97, resetsAt: FIVE }]))).toBe(undefined)
  expect(await fullWindow(host([{ kind: 'five_hour', percentUsed: 100, resetsAt: FIVE }, { kind: 'seven_day', percentUsed: 40, resetsAt: WEEK }])))
    .toEqual({ kind: 'five_hour', resetsAt: Date.parse(FIVE) })
  expect(await fullWindow(host([{ kind: 'five_hour', percentUsed: 100, resetsAt: FIVE }, { kind: 'seven_day', percentUsed: 100, resetsAt: WEEK }])))
    .toEqual({ kind: 'seven_day', resetsAt: Date.parse(WEEK) })
  expect(await fullWindow({ session: { usage: async () => { throw new Error('no') } } } as unknown as EngineInterface)).toBe(undefined)
})

test('the reset is told once for every session stopped on it, whichever terminal fires first', async () => {
  const store = localStore()
  const one = host([], store)
  const two = host([], store)
  const stop = { kind: 'five_hour', resetsAt: Date.parse(FIVE) }
  await rememberStop(one, stop, 'a')
  await rememberStop(two, stop, 'b')
  await rememberStop(one, stop, 'a')
  const lines = await Promise.all([resetLine(one, stop), resetLine(two, stop)])
  // A count, never titles: usage lines show on the lock screen with previews off.
  expect(lines.filter(Boolean)).toEqual(['5-hour limit reset at 16:00. 2 sessions stopped on it; continue from your phone.'])
  expect(await store.keys()).toEqual([])
})

test('a session hidden or working again is taken out of the reset push', async () => {
  const store = localStore()
  const one = host([], store)
  const stop = { kind: 'five_hour', resetsAt: Date.parse(FIVE) }
  await rememberStop(one, stop, 'a')
  await rememberStop(one, stop, 'b')
  await forgetStop(one, stop, 'b')
  await forgetStop(one, stop, 'missing')
  expect(await resetLine(one, stop)).toBe('5-hour limit reset at 16:00. A session stopped on it; continue from your phone.')

  await rememberStop(one, stop, 'c')
  await forgetStop(one, stop, 'c')
  expect(await store.keys()).toEqual([])
  expect(await resetLine(one, stop)).toBe(undefined)
})
