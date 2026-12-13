import { expect, test } from 'claude-code/testing'
import { PUBLIC } from '../src/config'
import { pairingOrigin, phoneOrigins, rememberPairedFrom, servedApp } from '../src/own-relay/app-origin'
import { checkRelay } from '../src/own-relay/check'
import { isPlainRelayPlan, relayCommand, relayPlan } from '../src/own-relay/service'
import { ownAppHost, ownAppLine } from '../src/ui/pair-pane'
import { ticketToUrl } from '../src/vendor/deps.js'
import { computer, own, reply, shared } from './own-relay-fakes'

// A relay of the person's own that serves the phone app: the QR opens the app
// there, and every relay the phones move to later lets in the addresses they
// were paired from (docs/architecture.md, "The app on a relay of your own").

const APP = { version: '0.0.0', build: 'abc1234' }
const servingInfo = (origins = [PUBLIC.appOrigin]) => reply({ afar: 1, version: '0.1.0', origins, app: APP })
const ownConfig = { relayUrl: own, appOrigin: PUBLIC.appOrigin }

test('the pairing link opens the app on the relay when the relay serves it, and the hosted app otherwise', async () => {
  const c = await computer()
  c.serve(async url => url.pathname === '/v1/info' ? servingInfo() : undefined)
  expect(await servedApp(c.$, own + '/')).toBe(own)
  expect(await pairingOrigin(c.$, ownConfig)).toBe(own)

  c.serve(async url => url.pathname === '/v1/info' ? reply({ afar: 1, version: '0.1.0', origins: [PUBLIC.appOrigin] }) : undefined)
  expect(await pairingOrigin(c.$, ownConfig)).toBe(PUBLIC.appOrigin)
  c.serve(async () => reply({ error: 'not-found' }, 404))
  expect(await pairingOrigin(c.$, ownConfig)).toBe(PUBLIC.appOrigin)
  c.serve(async () => { throw new Error('offline') })
  expect(await pairingOrigin(c.$, ownConfig)).toBe(PUBLIC.appOrigin)
  // Behind a proxy under a path the app's absolute paths would miss it: the hosted app it is.
  c.serve(async url => url.pathname === '/afar/v1/info' ? servingInfo() : undefined)
  expect(await pairingOrigin(c.$, { relayUrl: own + '/afar', appOrigin: PUBLIC.appOrigin })).toBe(PUBLIC.appOrigin)
})

test('the shared relay is never asked, and AFAR_APP_ORIGIN wins over the relay', async () => {
  const c = await computer()
  c.serve(async url => url.pathname === '/v1/info' ? servingInfo() : undefined)
  expect(await pairingOrigin(c.$, { relayUrl: shared, appOrigin: PUBLIC.appOrigin })).toBe(PUBLIC.appOrigin)
  expect(c.requests).toEqual([])

  const testing = await computer({ env: { AFAR_APP_ORIGIN: 'https://app.test.example' } })
  testing.serve(async url => url.pathname === '/v1/info' ? servingInfo() : undefined)
  expect(await pairingOrigin(testing.$, { relayUrl: own, appOrigin: 'https://app.test.example' })).toBe('https://app.test.example')
})

test('own origins phones were paired from are kept once, and the hosted app is always first', async () => {
  const c = await computer()
  expect(await phoneOrigins(c.$, PUBLIC.appOrigin)).toEqual([PUBLIC.appOrigin])
  await rememberPairedFrom(c.$, PUBLIC.appOrigin, PUBLIC.appOrigin)
  await rememberPairedFrom(c.$, own, PUBLIC.appOrigin)
  await rememberPairedFrom(c.$, own, PUBLIC.appOrigin)
  await rememberPairedFrom(c.$, 'https://own.example/path', PUBLIC.appOrigin)
  expect(await phoneOrigins(c.$, PUBLIC.appOrigin)).toEqual([PUBLIC.appOrigin, own])
})

test('a relay phones move to must let in every address they were paired from, its own aside when it serves the app', async () => {
  const c = await computer()
  const home = 'https://machine.tailnet.ts.net'
  await rememberPairedFrom(c.$, home, PUBLIC.appOrigin)
  // Phones paired on the home relay move to a Cloudflare relay that lets only the hosted app in.
  c.serve(async url => url.pathname === '/v1/info' ? servingInfo() : undefined)
  expect(await checkRelay(c.$, own, PUBLIC.appOrigin)).toEqual({
    problem: `The relay at ${own} does not let the phone app in. Set ALLOWED_APP_ORIGINS to ${PUBLIC.appOrigin},${home} there and try again.` })
  c.serve(async url => url.pathname === '/v1/info' ? servingInfo([PUBLIC.appOrigin, home]) : undefined)
  expect(await checkRelay(c.$, own, PUBLIC.appOrigin)).toEqual({ base: own })
  // Back on the home relay, which serves the app itself: its own address needs no listing.
  c.serve(async url => url.pathname === '/v1/info' ? servingInfo() : undefined)
  expect(await checkRelay(c.$, home, PUBLIC.appOrigin)).toEqual({ base: home })
  // A relay without the app must list it like any other.
  c.serve(async url => url.pathname === '/v1/info' ? reply({ afar: 1, version: '0.1.0', origins: [PUBLIC.appOrigin] }) : undefined)
  expect(await checkRelay(c.$, home, PUBLIC.appOrigin)).toMatchObject({ problem: expect.stringContaining(home) })
})

test('the relay on this computer lets in every address phones were paired from', async () => {
  const c = await computer({ env: { HOME: '/home/someone' } })
  await rememberPairedFrom(c.$, own, PUBLIC.appOrigin)
  const plan = await relayPlan(c.$, '/bin/afar-core', PUBLIC.appOrigin)
  if (!plan) throw new Error('no relay plan')
  expect(plan.origin).toBe(`${PUBLIC.appOrigin},${own}`)
  expect(relayCommand(plan).at(-1)).toBe(`${PUBLIC.appOrigin},${own}`)
})

test('a relay plan accepts origins joined by commas and nothing looser', () => {
  const plan = { os: 'linux' as const, folder: '/home/me/.claude/afar-relay', separator: '/' as const, home: '/home/me',
    helper: '/bin/afar-core', port: 8788, origin: `${PUBLIC.appOrigin},${own}` }
  expect(isPlainRelayPlan(plan)).toBe(true)
  for (const origin of [`${PUBLIC.appOrigin},`, `${PUBLIC.appOrigin}, ${own}`, `${PUBLIC.appOrigin},*`, `${PUBLIC.appOrigin},${own}/x`]) {
    expect(isPlainRelayPlan({ ...plan, origin })).toBe(false)
  }
})

test('the pane says the app loads from the own address only when the QR opens it on its relay', () => {
  const ticket = { v: 1 as const, relay: own, room: '0123456789abcdef0123456789abcdef', ticketId: 'A'.repeat(22),
    secret: 'A'.repeat(43), fp: '0123 4567 89AB', expiresAt: Date.now() + 60_000 }
  expect(ownAppHost(ticketToUrl(own, ticket))).toBe(true)
  expect(ownAppHost(ticketToUrl(PUBLIC.appOrigin, ticket))).toBe(false)
  expect(ownAppHost('not a url')).toBe(false)
  expect(ownAppLine('own.example', false)).toBe('The app now loads from your own address: own.example.')
  expect(ownAppLine('own.example', true)).toContain('Phones paired before keep working')
})
