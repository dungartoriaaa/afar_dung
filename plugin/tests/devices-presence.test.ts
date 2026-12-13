import { expect, test } from 'claude-code/testing'
import { isConnected, OPEN_WITHIN_MS, pairedPhones } from '../src/devices/presence'
import { eligible } from '../src/push/subscriptions'
import { hiddenText, statusText } from '../src/ui/status'

const NOW = 1_800_000_000_000

test('a phone counts as connected until two of its 30 s pings are missed', () => {
  expect(isConnected(undefined, NOW)).toBe(false)
  expect(isConnected(NOW - 29_000, NOW)).toBe(true)
  expect(isConnected(NOW - OPEN_WITHIN_MS + 1, NOW)).toBe(true)
  expect(isConnected(NOW - OPEN_WITHIN_MS, NOW)).toBe(false)
})

test('paired phones carry when they were last seen and whether they are connected now', () => {
  const list = pairedPhones([
    { deviceId: 'a', label: 'iPhone · Safari', addedAt: 1, lastPing: NOW - 5_000 },
    { deviceId: 'b', label: 'Pixel 8 · Chrome', addedAt: 2, lastPing: NOW - 300_000 },
    { deviceId: 'c', label: 'Galaxy · Chrome', addedAt: 3 },
  ], NOW)
  expect(list).toEqual([
    { deviceId: 'a', label: 'iPhone · Safari', addedAt: 1, lastSeen: NOW - 5_000, isConnected: true },
    { deviceId: 'b', label: 'Pixel 8 · Chrome', addedAt: 2, lastSeen: NOW - 300_000 },
    { deviceId: 'c', label: 'Galaxy · Chrome', addedAt: 3 },
  ])
})

test('the status line says which phone is connected, or that none is', () => {
  const phone = (label: string, isOpen: boolean) => ({ deviceId: label, label, addedAt: 1, ...(isOpen && { isConnected: true as const }) })
  expect(statusText([])).toBeUndefined()
  expect(statusText([phone('iPhone · Safari', true)])).toBe('afar · iPhone connected')
  expect(statusText([phone('iPhone · Safari', false)])).toBe('afar · iPhone not connected')
  expect(statusText([phone('iPhone', true), phone('Pixel', false), phone('Galaxy', true)])).toBe('afar · 2 of 3 devices connected')
  expect(statusText([phone('iPhone', false), phone('Pixel', false)])).toBe('afar · 2 devices, none connected')
})

test('push still skips a phone that has Afar open, and reaches one that closed it', () => {
  const subscription = { endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'k', auth: 'a' }, kinds: ['done' as const] }
  const device = (lastPing?: number) => ({ deviceId: 'd', label: 'Pixel', addedAt: 1, ...(lastPing && { lastPing }), subscription }) as never
  expect(eligible(device(Date.now() - 1_000), 'done')).toBe(false)
  expect(eligible(device(Date.now() - OPEN_WITHIN_MS - 1_000), 'done')).toBe(true)
  expect(eligible(device(), 'done')).toBe(true)
})

test('where the engine names the plugin before its status line, the text leaves the name out', () => {
  const phone = { deviceId: 'a', label: 'iPhone · Safari', addedAt: 1, isConnected: true as const }
  expect(statusText([phone], true)).toBe('iPhone connected')
  expect(statusText([phone], false)).toBe('afar · iPhone connected')
  expect([hiddenText(true), hiddenText()]).toEqual(['hidden here', 'afar · hidden here'])
})
