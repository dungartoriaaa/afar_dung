import type { EngineInterface, HttpInit } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { createRelayClient } from '../src/bridge/index'
import { holdRelay, loadConfig } from '../src/config'
import { useRelay } from '../src/own-relay/flow'
import { movePhones } from '../src/own-relay/move'
import { noticeRelay, watchRelay, whenRelayMoves } from '../src/own-relay/pane'
import { RECOVER_TRIES, recoveredText, recoverPhones } from '../src/own-relay/recover'
import type { RelayView } from '../types'
import { computer, own, reply, room, sent, shared } from './own-relay-fakes'

// A relay moved in one session reaches every other at once (own-relay/pane.ts,
// noticeRelay), and a phone paired on a relay this computer left follows it
// (own-relay/recover.ts). Sessions share the store and nothing else.

/** Another session on the same computer: the store and network shared, its own session values and clock. */
function session(of: EngineInterface) {
  const values = new Map<string, { value: unknown; version: number }>()
  const name = (ref: { plugin: string; key: string }) => ref.plugin + '/' + ref.key
  const looks: (() => void)[] = []
  const $ = {
    ...of,
    state: {
      get: async (ref: { plugin: string; key: string }) => values.get(name(ref)) ?? { value: undefined, version: 0 },
      set: async (ref: { plugin: string; key: string }, value: unknown, options: { ifVersion?: number } = {}) => {
        const now = values.get(name(ref)) ?? { value: undefined, version: 0 }
        if (options.ifVersion !== undefined && options.ifVersion !== now.version) return { isSet: false, version: now.version }
        values.set(name(ref), { value, version: now.version + 1 })
        return { isSet: true, version: now.version + 1 }
      },
    },
    clock: { ...of.clock, every: (_ms: number, run: () => void) => { looks.push(run); return { cancel() {} } } },
  } as unknown as EngineInterface
  const row = () => (values.get('afar/relay')?.value as { value: RelayView } | undefined)?.value
  /** One look of the session's watch, and what it started. */
  const look = async () => {
    for (const run of looks) run()
    await settle()
  }
  return { $, row, look }
}

const settle = async () => { for (let i = 0; i < 200; i++) await Promise.resolve() }

test('a relay moved in another session reaches this one at its next look: the Relay row, and the code on screen made again', async () => {
  const a = await computer()
  const b = session(a.$)
  watchRelay(b.$)
  await settle()
  expect(b.row()).toMatchObject({ kind: 'shared' })
  let remade = 0
  whenRelayMoves(async () => { remade++ })
  expect((await useRelay(a.$, a.identity, own)).isMoved).toBe(true)
  // The store tells nobody: until its look, B still shows the shared relay.
  expect(b.row()).toMatchObject({ kind: 'shared' })
  await b.look()
  expect(b.row()).toMatchObject({ kind: 'own', host: 'own.example' })
  expect(remade).toBe(1)
  await b.look()
  expect(remade).toBe(1)
  // A code B makes now is on the relay saved, where the room kept its id.
  const config = await loadConfig(b.$)
  const made = await createRelayClient(b.$, a.identity, config.relayUrl).ensureRoom()
  expect(made).toMatchObject({ relay: own, room })
  // A move made here is followed once, whether the move or the next look sees it first.
  expect((await useRelay(b.$, a.identity, shared)).isMoved).toBe(true)
  await noticeRelay(b.$, true)
  await b.look()
  expect(remade).toBe(2)
  expect(b.row()).toMatchObject({ kind: 'shared' })
})

test('a move with no phone yet still gives the room its id on the new relay, so a phone paired meanwhile can follow', async () => {
  const c = await computer()
  await useRelay(c.$, c.identity, own)
  expect(await c.$.store.get('relay.room.' + own)).toMatchObject({ room })
  // A move routes nothing in advance: each phone stays routed where it listens until it is heard on the new relay.
  const d = await computer()
  await d.phone('iphone')
  await d.$.store.set('relay.phones', { iphone: shared })
  await movePhones(d.$, d.identity, shared, own)
  expect(await d.$.store.get('relay.phones')).toEqual({ iphone: shared })
})

test('a phone paired on the relay this computer left is moved to the relay in use, told over the one it listens on', async () => {
  const c = await computer()
  await useRelay(c.$, c.identity, own)
  // A session that had not seen the move yet paired the iPhone on the shared relay; only its pairing record says so.
  const iphone = await c.phone('iphone')
  const ticket = (await c.identity.devices())[0]!.ticketId
  await c.$.store.set('relay.pairing.' + shared, [{ ticket, until: 1 }, { ticket: 'paired:iphone', until: 1 }])
  c.requests.length = 0
  const done = await recoverPhones(c.$, c.identity)
  expect(done).toMatchObject([{ from: shared, to: own, moved: [{ deviceId: 'iphone' }] }])
  // Added on the relay in use beside what it holds, never replacing an entry; told over the shared relay as a move is.
  expect(c.requests.filter(r => r.url.startsWith(own)).map(r => [r.method, r.url])).toEqual([
    ['POST', `${own}/v1/rooms/${room}/devices`]])
  expect(c.requests.filter(r => r.url.endsWith('/send')).every(r => r.url.startsWith(shared))).toBe(true)
  const frames = sent(c.requests)
  expect(frames.map(f => [f.to, f.k])).toEqual([['iphone', 'd']])
  expect(await iphone.open(frames[0]!)).toMatchObject({ type: 'relay.move', relay: own })
  // Routed where it listens, so the hub reads the shared relay for it until it is heard on the relay in use.
  expect(await c.$.store.get('relay.phones')).toEqual({ iphone: shared })
  expect(recoveredText(done[0]!)).toBe("iphone paired on Afar's shared relay, which this computer no longer uses. Afar moved it " +
    'to https://own.example: it switches the next time Afar opens there, with no new scan.')
  // Done once: the next look finds the relay in use holds it, and tells it nothing more.
  c.requests.length = 0
  expect(await recoverPhones(c.$, c.identity)).toEqual([])
  expect(sent(c.requests)).toEqual([])
  expect(await c.$.store.get('relay.phones')).toEqual({ iphone: shared })
})

test('a phone noted on the old relay right after pairing follows the same way; one the relay in use holds is left as it is', async () => {
  const c = await computer()
  await useRelay(c.$, c.identity, own)
  await c.phone('iphone')
  await c.phone('pixel')
  await c.$.store.set('relay.phones', { iphone: shared, pixel: shared })
  // The pixel was moved there before and has not opened Afar since: its move waits for it, and its token stays.
  c.serve(async (url, init) => url.pathname.endsWith('/devices') && init.method === 'POST' &&
    JSON.parse(String(init.body)).deviceId === 'pixel' ? reply({ error: 'device-exists' }, 409) : undefined)
  const done = await recoverPhones(c.$, c.identity)
  expect(done).toMatchObject([{ moved: [{ deviceId: 'iphone' }] }])
  expect(sent(c.requests).map(f => f.to)).toEqual(['iphone'])
  expect(c.requests.some(r => r.method === 'DELETE')).toBe(false)
  // Neither route moves before its phone is heard on the relay in use.
  expect(await c.$.store.get('relay.phones')).toEqual({ iphone: shared, pixel: shared })
})

test('a phone the old relay no longer knows loses its new entry once; a relay holding another room of this computer is left alone', async () => {
  const c = await computer()
  await useRelay(c.$, c.identity, own)
  await c.phone('gone')
  await c.$.store.set('relay.phones', { gone: shared })
  c.serve(async url => url.pathname.endsWith('/send') ? reply({ error: 'unknown-recipient' }, 404) : undefined)
  const gone = await recoverPhones(c.$, c.identity)
  expect(gone).toMatchObject([{ from: shared, to: own, moved: [], again: [{ deviceId: 'gone' }] }])
  expect(c.requests.filter(r => r.url.startsWith(own + '/v1/rooms/')).map(r => r.method)).toEqual(['POST', 'DELETE'])
  // It pairs again, as after a move, and the line says so; the next start does not try it again.
  expect(recoveredText(gone[0]!)).toBe("Afar could not move gone from Afar's shared relay to https://own.example. Pair it again with /afar.")
  c.requests.length = 0
  expect(await recoverPhones(c.$, c.identity)).toEqual([])
  expect(c.requests).toEqual([])
  // An old relay that does not answer changes nothing, and the phone is tried again next time.
  const down = await computer()
  await useRelay(down.$, down.identity, own)
  await down.phone('iphone')
  await down.$.store.set('relay.phones', { iphone: shared })
  down.serve(async url => url.pathname.endsWith('/send') ? reply({ error: 'relay-error' }, 500) : undefined)
  expect(await recoverPhones(down.$, down.identity)).toEqual([])
  expect(await down.$.store.get('relay.phones')).toEqual({ iphone: shared })
  // Phones paired straight on the relay in use are in another room there: these cannot join it without a scan.
  const d = await computer()
  await d.$.store.set('relay.url', own)
  await d.$.store.set('relay.room.' + own, { room: 'f'.repeat(32), token: 'BBBB' })
  await d.phone('iphone')
  await d.$.store.set('relay.phones', { iphone: shared })
  expect(await recoverPhones(d.$, d.identity)).toEqual([])
  expect(d.requests).toEqual([])
})

test('a phone not told after another was stays on its old relay and is tried again; after the last try the line says to pair it again', async () => {
  const c = await computer()
  await useRelay(c.$, c.identity, own)
  await c.phone('iphone')
  await c.phone('pixel')
  await c.$.store.set('relay.phones', { iphone: shared, pixel: shared })
  const toPixel = (init: HttpInit) => (JSON.parse(String(init.body)) as { to: string }[])[0]?.to === 'pixel'
  c.serve(async (url, init) => url.pathname.endsWith('/send') && toPixel(init) ? reply({ error: 'relay-error' }, 500) : undefined)
  c.requests.length = 0
  const done = await recoverPhones(c.$, c.identity)
  expect(done).toMatchObject([{ moved: [{ deviceId: 'iphone' }], again: [] }])
  expect(sent(c.requests).map(f => f.to)).toEqual(['iphone', 'pixel'])
  // Its entry on the relay in use goes, and it stays noted on the old relay: the next recovery tries it again.
  expect(c.requests.filter(r => r.method === 'DELETE').map(r => r.url)).toEqual([`${own}/v1/rooms/${room}/devices/pixel`])
  expect(await c.$.store.get('relay.phones')).toEqual({ iphone: shared, pixel: shared })
  expect(recoveredText(done[0]!)).not.toContain('pixel')
  for (let tries = 2; tries < RECOVER_TRIES; tries++) {
    c.requests.length = 0
    expect(await recoverPhones(c.$, c.identity)).toEqual([])
    expect(sent(c.requests).map(f => f.to)).toEqual(['pixel'])
    expect(await c.$.store.get('relay.phones')).toEqual({ iphone: shared, pixel: shared })
  }
  // The last try fails too: one line names it and says to pair it again, and it is not tried any more.
  const last = await recoverPhones(c.$, c.identity)
  expect(last).toMatchObject([{ from: shared, to: own, moved: [], again: [{ deviceId: 'pixel' }] }])
  expect(recoveredText(last[0]!)).toBe("Afar could not move pixel from Afar's shared relay to https://own.example. Pair it again with /afar.")
  expect(await c.$.store.get('relay.phones')).toEqual({ iphone: shared, pixel: own })
  c.requests.length = 0
  expect(await recoverPhones(c.$, c.identity)).toEqual([])
  expect(sent(c.requests)).toEqual([])
})

test('recovery waits for a room another session is making on the relay in use, and leaves that room as it is', async () => {
  const c = await computer()
  await c.$.store.set('relay.url', own)
  await c.phone('iphone')
  await c.$.store.set('relay.phones', { iphone: shared })
  // Another session reserved the key to make a room of its own there (bridge/room.ts); it finishes while this one waits.
  const making = { room: 'f'.repeat(32), token: 'BBBB' }
  await c.$.store.set('relay.room.' + own, { until: Date.now() + 30_000 })
  const sleep = c.$.clock.sleep
  c.$.clock.sleep = async ms => {
    await c.$.store.set('relay.room.' + own, making)
    return sleep(ms)
  }
  expect(await recoverPhones(c.$, c.identity)).toEqual([])
  expect(await c.$.store.get('relay.room.' + own)).toEqual(making)
  expect(c.requests.filter(r => r.url.startsWith(own))).toEqual([])
})

test('phones recover only to the relay saved or the shared one, never to one AFAR_RELAY_URL names without a yes', async () => {
  // AFAR_RELAY_URL wins in this process with nothing held: the phones stay where they are and nothing is asked of a relay.
  const named = await computer({ env: { AFAR_RELAY_URL: own } })
  await named.phone('iphone')
  await named.$.store.set('relay.phones', { iphone: 'https://old.example' })
  await named.$.store.set('relay.room.https://old.example', { room, token: 'CCCC' })
  holdRelay(undefined)
  named.requests.length = 0
  expect(await recoverPhones(named.$, named.identity)).toEqual([])
  expect(named.requests).toEqual([])
  expect(await named.$.store.get('relay.phones')).toEqual({ iphone: 'https://old.example' })
  // Held off it until a yes (follow.ts), this computer stays on the shared relay: the phones recover there.
  holdRelay(own)
  try {
    expect(await recoverPhones(named.$, named.identity)).toMatchObject([{ from: 'https://old.example', to: shared }])
    expect(await named.$.store.get('relay.phones')).toEqual({ iphone: 'https://old.example' })
  } finally {
    holdRelay(undefined)
  }
  // After the yes it is saved, and the relay in use: the phones recover to it.
  const accepted = await computer({ env: { AFAR_RELAY_URL: own } })
  await accepted.$.store.set('relay.url', own)
  await accepted.phone('iphone')
  await accepted.$.store.set('relay.phones', { iphone: shared })
  expect(await recoverPhones(accepted.$, accepted.identity)).toMatchObject([{ from: shared, to: own }])
})
