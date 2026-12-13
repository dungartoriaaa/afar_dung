import { expect, test } from 'claude-code/testing'
import { isPrivateHttpRelay, relayBase } from '../src/bridge/http'
import { loadConfig, PUBLIC } from '../src/config'
import { pairingOrigin } from '../src/own-relay/app-origin'
import { ADDRESS_PROBLEM, checkRelay } from '../src/own-relay/check'
import { askToUse, useRelay } from '../src/own-relay/flow'
import { relayText, routeText } from '../src/route'
import { isPlainHttpLink, PLAIN_HTTP_LINE } from '../src/ui/pair-pane'
import { ticketToUrl } from '../src/vendor/deps.js'
import { computer, reply } from './own-relay-fakes'

// A relay on plain http inside a company network without a domain
// (docs/private-network.md): the computer takes it, the QR opens the app that
// relay serves (an https page cannot reach it), and the panes say what it is.

const relay = 'http://10.0.0.5:8080'
const APP = { version: '0.0.0', build: 'abc1234' }
const serving = reply({ afar: 1, version: '0.1.0', origins: [PUBLIC.appOrigin], app: APP })

test('the relay address takes plain http on a private network and nowhere else', () => {
  expect(relayBase(relay + '/')).toBe(relay)
  expect(relayBase('http://relay.corp:8080')).toBe('http://relay.corp:8080')
  expect(relayBase('http://[fd00::5]:8080')).toBe('http://[fd00::5]:8080')
  expect(relayBase('http://127.0.0.1:8787')).toBe('http://127.0.0.1:8787')
  expect(relayBase('http://relay.example.com')).toBe('')
  expect(relayBase('http://8.8.8.8:8080')).toBe('')
  expect(relayBase('http://user:pw@10.0.0.5')).toBe('')
  // Read as written, as scripts/afar-server.sh reads it: a URL parser would turn these into 10.0.0.5 and 8.0.0.5.
  expect(relayBase('http://0x0a000005:8080')).toBe('')
  expect(relayBase('http://010.0.0.5:8080')).toBe('')
  expect(relayBase('http://10.5:8080')).toBe('')
  expect(relayBase('http://[fd0::5]:8080')).toBe('')
  expect(isPrivateHttpRelay(relay)).toBe(true)
  expect(isPrivateHttpRelay('http://127.0.0.1:8787')).toBe(false)
  expect(isPrivateHttpRelay('https://relay.example.com')).toBe(false)
})

test('AFAR_RELAY_URL names a relay on plain http on a private network', async () => {
  const c = await computer({ env: { AFAR_RELAY_URL: relay } })
  expect((await loadConfig(c.$)).relayUrl).toBe(relay)
})

test('the QR opens the app the plain-http relay serves, never the hosted https app, even when AFAR_APP_ORIGIN names one', async () => {
  const c = await computer({ env: { AFAR_APP_ORIGIN: 'https://app.test.example' } })
  c.serve(async () => { throw new Error('offline') })
  expect(await pairingOrigin(c.$, { relayUrl: relay, appOrigin: PUBLIC.appOrigin })).toBe(relay)
  expect(await pairingOrigin(c.$, { relayUrl: relay + '/', appOrigin: 'https://app.test.example' })).toBe(relay)
  // Loopback stays as it was: the development app.
  expect(await pairingOrigin(c.$, { relayUrl: 'http://127.0.0.1:8787', appOrigin: 'https://app.test.example' }))
    .toBe('https://app.test.example')
})

test('a plain-http relay passes the check only when it serves the app itself, whatever origins it lists', async () => {
  const c = await computer()
  c.serve(async url => url.pathname === '/v1/info' ? reply({ afar: 1, version: '0.1.0', origins: [relay], app: APP }) : undefined)
  expect(await checkRelay(c.$, relay, PUBLIC.appOrigin)).toEqual({ base: relay })
  c.serve(async url => url.pathname === '/v1/info' ? reply({ afar: 1, version: '0.1.0', origins: [relay] }) : undefined)
  expect(await checkRelay(c.$, relay, PUBLIC.appOrigin)).toEqual({ problem: expect.stringContaining('serves none') })
  expect(await checkRelay(c.$, 'http://relay.example.com', PUBLIC.appOrigin)).toEqual({ problem: ADDRESS_PROBLEM })
  expect(ADDRESS_PROBLEM).toContain('http://10.0.0.5:8080')
})

test('relay_setup moves to a plain-http relay and says which phones cannot follow', async () => {
  const c = await computer({ answers: ['Yes, move'] })
  await c.phone('iphone')
  c.serve(async url => url.pathname === '/v1/info' ? serving : undefined)
  const said = await askToUse(c.$, { identity: c.identity, log: () => {} }, relay + '/')
  expect(said.text).toContain(`Afar now uses ${relay}.`)
  expect(said.text).toContain('plain http on a private network')
  expect(said.text).toContain(`the app at ${relay}`)
  expect((await loadConfig(c.$)).relayUrl).toBe(relay)

  const fresh = await computer()
  fresh.serve(async url => url.pathname === '/v1/info' ? serving : undefined)
  expect((await useRelay(fresh.$, fresh.identity, relay)).text)
    .toBe(`Afar now uses ${relay}. Scan the QR code in the Afar pane to pair your phone (/afar opens it).`)
})

test('the pairing pane, /afar status and /afar relay say plain http on a private network', async () => {
  const link = ticketToUrl(relay, { v: 1, relay, room: 'r', ticketId: 'AAAAAAAAAAAAAAAAAAAAAA',
    secret: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', fp: 'AAAA BBBB CCCC', expiresAt: Date.now() + 60_000 })
  expect(isPlainHttpLink(link)).toBe(true)
  expect(isPlainHttpLink('https://app.example/#x')).toBe(false)
  expect(isPlainHttpLink('http://127.0.0.1:5174/#x')).toBe(false)
  const input = { relayUrl: relay, appOrigin: relay, kind: 'own' as const, load: 'ok' as const }
  expect(relayText(input)).toContain(PLAIN_HTTP_LINE)
  expect(routeText({ ...input, phones: [] })).toContain(PLAIN_HTTP_LINE)
  expect(relayText({ ...input, relayUrl: 'https://relay.example.com' })).not.toContain(PLAIN_HTTP_LINE)
})
