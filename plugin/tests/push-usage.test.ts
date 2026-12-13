import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { latestPlan, rememberPlan, usageAlerts } from '../src/push/usage'
import { localStore } from './mirror-store'

const RESET = '2027-01-01T16:00:00'
const NEXT = '2027-01-01T21:00:00'
/** The morning of RESET's day, a Friday. */
const NOW = Date.parse('2027-01-01T09:00:00')

function host(store = localStore()) {
  let limits: object[] = []
  const $ = { store, session: { usage: async () => ({ rateLimits: limits }) } } as unknown as EngineInterface
  return { $, store, set: (next: object[]) => { limits = next } }
}

test('a plan window is told once at 80% and once when full, and again after it resets', async () => {
  const h = host()
  h.set([{ kind: 'five_hour', percentUsed: 79.5, resetsAt: RESET }])
  expect(await usageAlerts(h.$, NOW)).toEqual([])
  h.set([{ kind: 'five_hour', percentUsed: 83, resetsAt: RESET }, { kind: 'seven_day', percentUsed: 12 }])
  expect(await usageAlerts(h.$, NOW)).toEqual(['5-hour limit at 83%. Resets 16:00.'])
  h.set([{ kind: 'five_hour', percentUsed: 91, resetsAt: RESET }])
  expect(await usageAlerts(h.$, NOW)).toEqual([])
  h.set([{ kind: 'five_hour', percentUsed: 100, resetsAt: RESET }, { kind: 'seven_day', percentUsed: 80.4 }])
  expect(await usageAlerts(h.$, NOW)).toEqual(['5-hour limit reached. Resets 16:00.', 'Weekly limit at 80%.'])
  h.set([{ kind: 'five_hour', percentUsed: 85, resetsAt: NEXT }])
  expect(await usageAlerts(h.$, NOW)).toEqual(['5-hour limit at 85%. Resets 21:00.'])
})

test('a window that resets on another day says the weekday, as a weekly one does', async () => {
  const h = host()
  h.set([{ kind: 'seven_day', percentUsed: 82, resetsAt: '2027-01-06T12:00:00' }, { kind: 'five_hour', percentUsed: 100, resetsAt: RESET }])
  expect(await usageAlerts(h.$, NOW)).toEqual(['Weekly limit at 82%. Resets Wed 12:00.', '5-hour limit reached. Resets 16:00.'])
})

test('two terminals finishing turns together tell the phone once', async () => {
  const store = localStore()
  const a = host(store), b = host(store)
  for (const h of [a, b]) h.set([{ kind: 'five_hour', percentUsed: 100, resetsAt: RESET }])
  const [one, two] = await Promise.all([usageAlerts(a.$, NOW), usageAlerts(b.$, NOW)])
  expect([...one, ...two]).toEqual(['5-hour limit reached. Resets 16:00.'])
  // A host that cannot say tells nothing.
  expect(await usageAlerts({ store } as unknown as EngineInterface)).toEqual([])
})

test('the newest plan reading any terminal took is kept, an older one never replaces it', async () => {
  const h = host()
  expect(await latestPlan(h.$)).toBe(undefined)
  const fresh = [{ kind: 'five_hour', percentUsed: 100, resetsAt: Date.parse(RESET) }]
  await rememberPlan(h.$, fresh, 2000)
  await rememberPlan(h.$, [{ kind: 'five_hour', percentUsed: 55 }], 1000)
  expect(await latestPlan(h.$)).toEqual(fresh)
  await rememberPlan(h.$, [{ kind: 'five_hour', percentUsed: 3 }], 3000)
  expect(await latestPlan(h.$)).toEqual([{ kind: 'five_hour', percentUsed: 3 }])
})
