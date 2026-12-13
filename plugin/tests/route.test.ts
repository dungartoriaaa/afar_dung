import { expect, test } from 'claude-code/testing'
import { PUBLIC } from '../src/config'
import { relayKind, routeStatus, routeText } from '../src/route'
import { fakeComputer } from './accounts-fakes'
import { relayValue } from '../src/ui/setup-rows'
import type { PairedPhone } from '../types'

const phone = (label: string, isConnected: boolean): PairedPhone =>
  ({ deviceId: label, label, addedAt: 1, ...(isConnected && { isConnected: true as const }) })

test('own relay status distinguishes a kept key from a relay requiring one and never prints the key', async () => {
  const base = 'http://127.0.0.1:8787'
  const pc = fakeComputer({ version: '2.1.335', env: { AFAR_RELAY_URL: base } })
  let keyRequired = true
  Object.assign(pc.$, { http: { fetch: async () => ({ ok: true, text: JSON.stringify({ afar: 1, keyRequired }) }) } })
  expect(await routeStatus(pc.$, [])).toContain('access key required, none kept here')
  keyRequired = false
  expect(await routeStatus(pc.$, [])).toContain('no access key')
  pc.env.AFAR_RELAY_KEY = 'test-only-value'
  keyRequired = true
  const status = await routeStatus(pc.$, [])
  expect(status).toContain('access key set')
  expect(status).not.toContain(pc.env.AFAR_RELAY_KEY)
  expect(await pc.$.store.get('relay.key.' + base)).toBeUndefined()
  delete pc.env.AFAR_RELAY_KEY
  await pc.$.store.set('relay.key.' + base, 'stored-test-value')
  const kept = await routeStatus(pc.$, [])
  expect(kept).toContain('access key set')
  expect(kept).not.toContain('stored-test-value')
  expect(relayValue({ kind: 'own', host: 'relay.example', level: 'ok', hasKey: true })).toContain('access key set')
})

test('the relay is named as the shared one, the person own, the one on this computer, or a development one', () => {
  expect(relayKind(PUBLIC.relayUrl, false)).toBe('shared')
  expect(relayKind('https://relay.example.com', true)).toBe('env')
  // The shared address named in AFAR_RELAY_URL is still the shared relay.
  expect(relayKind(PUBLIC.relayUrl, true)).toBe('shared')
  expect(relayKind(PUBLIC.relayUrl + '/', true)).toBe('shared')
  expect(relayKind('https://relay.example.com', false, true)).toBe('own')
  expect(relayKind('http://127.0.0.1:8787', false)).toBe('development')
  // The relay on this computer, once set up there; another saved one stays the person's own.
  expect(relayKind('https://box.tail1.ts.net', false, true, 'https://box.tail1.ts.net')).toBe('home')
  expect(relayKind('https://relay.example.com', false, true, 'https://box.tail1.ts.net')).toBe('own')
  expect(relayKind('https://box.tail1.ts.net', true, true, 'https://box.tail1.ts.net')).toBe('env')
})

test('/afar status says where the link goes and which phones are connected', () => {
  const text = routeText({ ...PUBLIC, kind: 'shared', phones: [phone('iPhone', true), phone('Pixel', false)] })
  expect(text).toContain(`Relay: ${PUBLIC.relayUrl} (Afar's shared relay, experimental, for a quick try)`)
  expect(text).toContain(`Phone app: ${PUBLIC.appOrigin}`)
  expect(text).toContain('A phone links straight to this computer when the network allows')
  expect(text).toContain('no VPN or open port')
  expect(text).toContain('Direct: on. iPhone via relay now.')
  expect(text).toContain('Phones: 2 paired, iPhone connected now.')
  expect(text).toContain('Load: fine today.')
  expect(text).toContain('Make it unlimited: your own free relay (about 2 minutes). Type /afar relay, or ask Claude')
})

test('with the person own relay, status does not suggest setting one up', () => {
  const text = routeText({ relayUrl: 'https://relay.example.com', appOrigin: 'https://app.example.com', kind: 'env', phones: [] })
  expect(text).toContain('(your own relay, set by AFAR_RELAY_URL)')
  expect(text).toContain('No phone paired yet.')
  expect(text).not.toContain('Make it unlimited')
})

test('status says how each connected phone is linked, and when direct links are off', () => {
  const phones = [phone('iPhone', true), phone('Pixel', true), phone('iPad', false)]
  const linked = routeText({ ...PUBLIC, kind: 'shared', phones, direct: { isOff: false, links: { iPhone: 'L1', iPad: 'L2' } } })
  expect(linked).toContain('Direct: on. iPhone direct, Pixel via relay now.')
  const off = routeText({ ...PUBLIC, kind: 'shared', phones, direct: { isOff: true, links: { iPhone: 'L1' } } })
  expect(off).toContain('Direct: off, so everything goes through the relay. /afar direct on turns it back on.')
  const none = routeText({ ...PUBLIC, kind: 'shared', phones: [phone('iPhone', false)] })
  expect(none).toContain('Direct: on. Phones link straight to this computer when they open Afar and the network allows.')
})

test("status says whether phones' messages reach this computer at once, and why not", () => {
  const at = (delivery: Parameters<typeof routeText>[0]['delivery']) => routeText({ ...PUBLIC, kind: 'shared', phones: [], ...(delivery && { delivery }) })
  expect(at({ way: 'socket' })).toContain("Delivery: instant. Afar's helper holds a WebSocket to the relay.")
  expect(at({ way: 'here' })).toContain("Delivery: instant. The relay runs on this computer, so Afar waits on it for phones' messages.")
  expect(at({ way: 'poll', why: "Afar's helper (afar-core) is not on this computer yet" })).toContain(
    "Delivery: Afar checks the relay every 3 s while a phone is open, every 15 s while a session works and every minute otherwise, " +
    "since Afar's helper (afar-core) is not on this computer yet.")
  expect(at(undefined)).not.toContain('Delivery:')
})
