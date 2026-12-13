import { expect, test } from 'claude-code/testing'
import type { PairView } from '../types'
import { createRelayClient } from '../src/bridge/index'
import { relayKey } from '../src/bridge/relay-key'
import { SESSION_VARIABLES } from '../src/launch/terminal'
import type { RelayClient } from '../src/contracts/relay'
import { PUBLIC } from '../src/config'
import { useRelay } from '../src/own-relay/flow'
import { movePhones } from '../src/own-relay/move'
import { recoverPhones } from '../src/own-relay/recover'
import { PairingSession } from '../src/pairing/controller'
import { FAILURES } from '../src/ui/pair-pane'
import { computer, own, reply, room, sent, shared } from './own-relay-fakes'

// A relay a team keeps to itself asks for its access key to create a room
// (bridge/relay-key.ts). The key is asked once, kept for that relay alone and
// sent only when this computer creates a room there.

const KEY = 'team-key-0123456789abcdefghij'
const locked = () => reply({ afar: 1, version: '0.2.0', origins: [PUBLIC.appOrigin], keyRequired: true })
const keyed = (requests: { url: string; auth?: string }[]) => requests.filter(r => r.auth === 'Bearer ' + KEY).map(r => r.url)
const refused = () => reply({ error: 'relay-key-wrong' }, 401)

test('a relay that asks for its key gets it asked on this computer once, kept, and sent on room creation alone', async () => {
  const c = await computer({ answers: [KEY] })
  c.serve(async url => url.pathname === '/v1/info' ? locked() : undefined)
  const iphone = await c.phone('iphone')
  const said = await useRelay(c.$, c.identity, own)
  expect(said).toMatchObject({ isMoved: true })
  expect(said.text).not.toContain(KEY)
  // A phone only shows the question: the key is typed on the computer.
  expect(c.asked.map(a => a.question)).toEqual([expect.stringContaining(`The relay at ${own} needs its access key`)])
  expect(c.phones).toEqual(['show'])
  // Typed: the pane's Relay row gives it a field (own-relay/pane.ts).
  expect(c.asked[0]!.question.endsWith('Type it under Other.')).toBe(true)
  expect(await c.$.store.get('relay.key.' + own)).toBe(KEY)
  expect(keyed(c.requests)).toEqual([own + '/v1/rooms'])
  // The phone is told the relay and its own token, never the key.
  const told = await iphone.open(sent(c.requests)[0]!)
  expect(JSON.stringify(told)).not.toContain(KEY)
  // Kept: moving there again asks nothing.
  expect((await useRelay(c.$, c.identity, own)).text).toBe(`Afar already uses ${own}.`)
  expect(c.asked).toHaveLength(1)
})

test('no key given changes nothing and says how to give it; the relay in use takes a key given later', async () => {
  const c = await computer({ answers: ['Not now'] })
  c.serve(async url => url.pathname === '/v1/info' ? locked() : undefined)
  await c.phone('iphone')
  expect(await useRelay(c.$, c.identity, own)).toEqual({ isError: true, text: `Nothing changed. The relay at ${own} asks for its ` +
    `access key and did not get the right one. Type /afar relay, choose Other, type ${own}, then the key.` })
  expect(c.requests.filter(r => r.url.startsWith(own) && r.url !== own + '/v1/info')).toEqual([])
  // The shared relay stands for the relay in use here.
  const here = await computer({ answers: [KEY] })
  here.serve(async url => url.pathname === '/v1/info' ? locked() : undefined)
  expect((await useRelay(here.$, here.identity, shared)).text).toBe(`Afar keeps using ${shared}, now with its access key.`)
  expect(await here.$.store.get('relay.key.' + shared)).toBe(KEY)
})

test('a wrong key is dropped with one line asking for it again; AFAR_RELAY_KEY is named when the environment gave it', async () => {
  const c = await computer({ answers: ['wrong-key'] })
  c.serve(async url => url.pathname === '/v1/info' ? locked() : url.pathname === '/v1/rooms' ? refused() : undefined)
  await c.phone('iphone')
  const said = await useRelay(c.$, c.identity, own)
  expect(said).toEqual({ isError: true, text: `The relay at ${own} asks for its access key and did not get the right one. ` +
    `Type /afar relay, choose Other, type ${own}, then the key.` })
  expect(await c.$.store.get('relay.key.' + own)).toBe(undefined)
  expect(sent(c.requests)).toEqual([])

  const env = await computer({ env: { AFAR_RELAY_URL: own, AFAR_RELAY_KEY: ` ${KEY}\n` } })
  env.serve(async url => url.pathname === '/v1/rooms' ? refused() : undefined)
  await env.phone('iphone')
  expect(await movePhones(env.$, env.identity, shared, own)).toEqual({ problem: `The relay at ${own} asks for its access key and did ` +
    'not get the right one. Set AFAR_RELAY_KEY to it beside AFAR_RELAY_URL and start Claude Code again.' })
  expect(keyed(env.requests)).toEqual([own + '/v1/rooms'])
})

test('AFAR_RELAY_KEY goes only to the relay AFAR_RELAY_URL names', async () => {
  const c = await computer({ env: { AFAR_RELAY_URL: 'https://team.example', AFAR_RELAY_KEY: KEY } })
  await c.phone('iphone')
  expect(await movePhones(c.$, c.identity, shared, own)).toMatchObject({ moved: [{ deviceId: 'iphone' }] })
  expect(c.requests.filter(r => r.auth?.includes(KEY))).toEqual([])
})

test('recovery creates the room on the relay in use with its kept key', async () => {
  const c = await computer({ answers: [KEY] })
  c.serve(async url => url.pathname === '/v1/info' ? locked() : undefined)
  await useRelay(c.$, c.identity, own)
  // A session that had not seen the move paired the iPhone on the shared relay, and the room on `own` is gone from the store.
  await c.phone('iphone')
  const ticket = (await c.identity.devices())[0]!.ticketId
  await c.$.store.set('relay.pairing.' + shared, [{ ticket, until: 1 }])
  await c.$.store.delete('relay.room.' + own)
  c.requests.length = 0
  expect(await recoverPhones(c.$, c.identity)).toMatchObject([{ from: shared, to: own, moved: [{ deviceId: 'iphone' }] }])
  expect(keyed(c.requests)).toEqual([own + '/v1/rooms'])
})

/** A pairing on `own` up to its QR, through the real relay client; the phone never says hello. */
async function pairOn(c: Awaited<ReturnType<typeof computer>>, rooms = async () => reply({ room }, 201)) {
  c.serve(async url => url.pathname === '/v1/rooms' ? rooms() : url.pathname.endsWith('/tickets') ? reply({ ok: true }, 201) : undefined)
  const views: PairView[] = []
  const client = createRelayClient(c.$, c.identity, own)
  const relay: RelayClient = { ...client, waitForHello: async () => undefined }
  await new PairingSession({
    relay, identity: c.identity, appOrigin: 'https://app.example', show: async view => { views.push(view) },
    after: () => () => {}, now: Date.now, onPaired: async () => {}, forget: async () => {},
  }).start()
  return views
}

test('a pairing QR and link never carry the key, and a refused key fails the pairing with one line', async () => {
  const c = await computer()
  await c.$.store.set('relay.key.' + own, KEY)
  const views = await pairOn(c)
  const scan = views.find(view => view.step === 'scan') as { url: string } | undefined
  expect(scan?.url).toContain('https://app.example')
  expect(scan!.url).not.toContain(KEY)
  expect(scan!.url).not.toContain(encodeURIComponent(KEY))
  expect(keyed(c.requests)).toEqual([own + '/v1/rooms'])
  expect(c.requests.filter(r => r.url.endsWith('/tickets')).every(r => r.auth !== 'Bearer ' + KEY)).toBe(true)

  const wrong = await computer()
  await wrong.$.store.set('relay.key.' + own, 'stale-key')
  expect((await pairOn(wrong, async () => refused())).at(-1)).toEqual({ step: 'failed', reason: 'relay-key' })
  expect(FAILURES['relay-key']).toBe('This relay asks for its access key and did not get the right one. Type /afar relay, ' +
    'choose Other, type its address, then the key.')
  expect(await wrong.$.store.get('relay.key.' + own)).toBe(undefined)
})

test('a key from the host\'s environment is kept, so a session started without it in its environment still creates rooms', async () => {
  const env: Record<string, string> = { AFAR_RELAY_URL: own, AFAR_RELAY_KEY: KEY }
  const c = await computer({ env })
  expect(await relayKey(c.$, own)).toBe(KEY)
  // A session the host opens: AFAR_RELAY_KEY is dropped from its environment (launch/terminal.ts), the store keeps it.
  delete env.AFAR_RELAY_KEY
  expect(await relayKey(c.$, own)).toBe(KEY)
  expect(new RegExp(SESSION_VARIABLES, 'i').test('AFAR_RELAY_KEY')).toBe(true)
  expect(new RegExp(SESSION_VARIABLES, 'i').test('AFAR_RELAY_URL')).toBe(false)
})
