import { expect, test } from 'claude-code/testing'
import { DOWN_MS, mirrorOutbox } from '../src/bridge/outbox'
import { deviceKeyCache, mirrorPeers } from '../src/bridge/device-keys'
import { saveRelayKey } from '../src/bridge/relay-key'
import { heardOn } from '../src/own-relay/move'
import { addPath, offerPaths, pathRelays, pathsFor, pathsText, pathWords, relayOfPath, relayPaths, removePath } from '../src/own-relay/paths'
import { recordPing } from '../src/push/subscriptions'
import { computer, reply, room, sent, shared } from './own-relay-fakes'

const team = 'https://relay.corp.example:8443'
const home = 'https://pc.tailnet.ts.net'
const homeToo = 'https://pc-work.tailnet.ts.net'

test('a path makes this computer reachable on another relay too: the same room, each phone registered and told, nothing moved', async () => {
  const c = await computer()
  const iphone = await c.phone('iphone')
  await c.$.store.set('relay.phones', { iphone: shared })
  await saveRelayKey(c.$, team, 'team-key')
  const result = await addPath(c.$, c.identity, shared, team)
  expect(result).toMatchObject({ told: [{ deviceId: 'iphone' }], left: [] })
  // The room under the same id there, made with that relay's key only.
  const made = c.requests.filter(r => r.url.endsWith('/v1/rooms'))
  expect(made.map(r => [r.url, r.auth, (r.body as { room: string }).room])).toEqual([[team + '/v1/rooms', 'Bearer team-key', room]])
  expect(c.requests.filter(r => r.url.startsWith(shared)).every(r => r.auth !== 'Bearer team-key')).toBe(true)
  expect(c.requests.some(r => r.url === `${team}/v1/rooms/${room}/devices` && r.method === 'POST')).toBe(true)
  // Told over the relay it listens on, kept a week like a move; the route stays.
  const frames = sent(c.requests)
  expect(frames.map(f => [f.to, f.k])).toEqual([['iphone', 'd']])
  const told = await iphone.open(frames[0]!) as { type: string; relay: string; deviceToken: string }
  expect([told.type, told.relay, told.deviceToken.length > 20]).toEqual(['relay.path', team, true])
  expect(c.requests.filter(r => r.url.endsWith('/send')).every(r => r.url.startsWith(shared))).toBe(true)
  expect(await c.$.store.get('relay.phones')).toEqual({ iphone: shared })
  expect(await relayPaths(c.$)).toEqual([{ url: team }])
  // Added twice, or the relay in use: nothing more.
  expect(await addPath(c.$, c.identity, shared, team)).toMatchObject({ problem: expect.stringContaining('already reachable') })
  expect(await addPath(c.$, c.identity, shared, shared)).toMatchObject({ problem: expect.stringContaining('already reachable') })
})

test('another name of the same relay is an alias: no room, no token, the phone told to use the one it has', async () => {
  const c = await computer()
  const iphone = await c.phone('iphone')
  await addPath(c.$, c.identity, shared, home)
  c.requests.length = 0
  expect(await addPath(c.$, c.identity, shared, homeToo, { same: home })).toMatchObject({ told: [{ deviceId: 'iphone' }] })
  expect(c.requests.filter(r => r.url.startsWith(homeToo))).toEqual([])
  expect(await iphone.open(sent(c.requests)[0]!)).toMatchObject({ type: 'relay.path', relay: homeToo, sameAs: home })
  const paths = await relayPaths(c.$)
  expect(paths).toEqual([{ url: home }, { url: homeToo, same: home }])
  // One relay behind both names: read once, written once.
  expect(relayOfPath(paths, homeToo)).toBe(home)
  expect(pathRelays(paths, shared)).toEqual([home])
  expect(await addPath(c.$, c.identity, shared, 'https://other.ts.net', { same: 'https://nowhere.example' }))
    .toMatchObject({ problem: expect.stringContaining('not one of') })
  // The relay goes after its other names.
  expect(await removePath(c.$, c.identity, shared, home)).toContain('remove it first')
})

test('a phone paired later learns every path, registered on each relay, aliases by name', async () => {
  const c = await computer()
  await c.phone('ipad')
  await addPath(c.$, c.identity, shared, team)
  await addPath(c.$, c.identity, shared, homeToo, { same: team })
  const iphone = await c.phone('iphone')
  c.requests.length = 0
  await offerPaths(c.$, c.identity, shared, ['iphone'])
  expect(c.requests.filter(r => r.method === 'POST' && r.url.endsWith('/devices')).map(r => r.url)).toEqual([`${team}/v1/rooms/${room}/devices`])
  const told = await Promise.all(sent(c.requests).map(f => iphone.open(f)))
  expect(told).toMatchObject([{ type: 'relay.path', relay: team }, { type: 'relay.path', relay: homeToo, sameAs: team }])
  expect(sent(c.requests).every(f => f.to === 'iphone')).toBe(true)
})

test('a phone paired through a Tailscale address learns the relay in use as a path, and other names of that relay by the one it has', async () => {
  const c = await computer()
  await c.phone('ipad')
  await addPath(c.$, c.identity, shared, home)
  await addPath(c.$, c.identity, shared, homeToo, { same: home })
  const iphone = await c.phone('iphone')
  await c.$.store.set('relay.phones', { iphone: home })
  c.requests.length = 0
  await offerPaths(c.$, c.identity, shared, ['iphone'], homeToo)
  // Registered only on the relay in use: its token on the relay here, where it paired, is never replaced.
  expect(c.requests.filter(r => r.url.includes('/devices')).map(r => [r.method, r.url.split('/v1/')[0]]))
    .toEqual([['DELETE', shared], ['POST', shared]])
  const told = await Promise.all(sent(c.requests).map(f => iphone.open(f)))
  expect(told).toMatchObject([{ type: 'relay.path', relay: shared }, { type: 'relay.path', relay: home, sameAs: homeToo }])
  expect(c.requests.filter(r => r.url.endsWith('/send')).every(r => r.url.startsWith(home))).toBe(true)
})

test('a phone heard on a path it was told of is routed there, off the relay in use too; never to a relay it was not told of', async () => {
  const c = await computer()
  await c.phone('iphone')
  await c.phone('ipad')
  await addPath(c.$, c.identity, shared, team)
  await c.$.store.set('relay.phones', { iphone: shared, ipad: shared })
  await c.$.store.set('relay.phones.told', { iphone: [team] })
  expect(await heardOn(c.$, 'iphone', team, shared)).toBe(true)
  expect(await heardOn(c.$, 'ipad', team, shared)).toBe(false)
  expect(await heardOn(c.$, 'iphone', 'https://elsewhere.example', shared)).toBe(false)
  // Back on the relay in use once heard there.
  expect(await heardOn(c.$, 'iphone', shared, shared)).toBe(true)
  expect(await c.$.store.get('relay.phones')).toEqual({ iphone: shared, ipad: shared })
  // Write failover: the relay in use, then each path the phone was told of.
  const order = await pathsFor(c.$, shared)
  expect([order('iphone'), order('ipad')]).toEqual([[shared, team], []])
})

test('a write the relay in use refuses goes to the phone\'s next path, the same envelope, and that relay is passed over for a while', async () => {
  const c = await computer()
  const iphone = await c.phone('iphone')
  await addPath(c.$, c.identity, shared, team)
  await c.$.store.set('relay.phones.told', { iphone: [team] })
  await recordPing(c.$, 'iphone', (await c.identity.devices())[0]!.ticketId)
  let isSharedDown = true
  c.serve(async url => url.origin === shared && url.pathname.endsWith('/send') && isSharedDown ? reply({ error: 'down' }, 503) : undefined)
  let clock = 1_000_000
  const peers = mirrorPeers(c.$, c.identity, deviceKeyCache())
  const outbox = mirrorOutbox(c.$, shared, peers, async () => ({ room, token: 'AAAA' }), false, () => clock)
  c.requests.length = 0
  expect(await outbox([{ message: { v: 1, type: 'turn.delta', sessionId: 's', rowId: 'r', text: 'one' } as never }])).toEqual([])
  const sends = c.requests.filter(r => r.url.endsWith('/send'))
  expect(sends.map(r => r.url.startsWith(team))).toEqual([false, true])
  expect(await iphone.open((sends[1]!.body as never[])[0]!)).toMatchObject({ text: 'one' })
  // Passed over: straight to the path, no wait on the relay that failed.
  c.requests.length = 0
  await outbox([{ message: { v: 1, type: 'turn.delta', sessionId: 's', rowId: 'r', text: 'two' } as never }])
  expect(c.requests.filter(r => r.url.endsWith('/send')).map(r => r.url.startsWith(team))).toEqual([true])
  // Tried again after DOWN_MS, back up.
  isSharedDown = false
  clock += DOWN_MS + 1
  c.requests.length = 0
  await outbox([{ message: { v: 1, type: 'turn.delta', sessionId: 's', rowId: 'r', text: 'three' } as never }])
  expect(c.requests.filter(r => r.url.endsWith('/send')).map(r => r.url.startsWith(shared))).toEqual([true])
})

test('removing a path tells each phone over its route and stops listening; the command reads its words', async () => {
  const c = await computer()
  const iphone = await c.phone('iphone')
  await addPath(c.$, c.identity, shared, team)
  c.requests.length = 0
  expect(await removePath(c.$, c.identity, shared, team)).toBe(`Afar no longer listens on ${team}.`)
  expect(await iphone.open(sent(c.requests)[0]!)).toMatchObject({ type: 'relay.path.drop', relay: team })
  expect(await relayPaths(c.$)).toEqual([])
  expect(await removePath(c.$, c.identity, shared, team)).toContain('is not one of')
  expect(pathWords(`add ${team} --key`)).toEqual({ verb: 'add', address: team, isKeyAsked: true })
  expect(pathWords(`remove ${team}`)).toEqual({ verb: 'remove', address: team, isKeyAsked: false })
  // A key is never taken on the command line, where the transcript would keep it.
  expect(pathWords(`add ${team} --key secret`)).toBeUndefined()
  expect(pathsText([{ relay: shared, isInUse: true, health: 'connected', phones: ['iPhone'] },
    { relay: team, isInUse: false, health: 'not answering', phones: [] },
    { relay: homeToo, isInUse: false, health: 'answers', phones: [], same: home }])).toBe(
    'Paths (each phone switches to the next when its relay stops answering):\n' +
    `- ${shared} (relay in use): connected, used now by iPhone\n- ${team}: not answering, standby\n` +
    `- ${homeToo}: answers, the same relay as ${home}`)
})
