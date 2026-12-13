import { expect, test } from 'claude-code/testing'
import { holdRelay, loadConfig, PUBLIC } from '../src/config'
import { useRelay } from '../src/own-relay/flow'
import { followEnvRelay, followQuestion, holdEnvRelay } from '../src/own-relay/follow'
import { currentRelay, relayStatusText, routeText } from '../src/route'
import { computer, info, own, reply, sent, shared } from './own-relay-fakes'

// AFAR_RELAY_URL set to a relay: by the person, by an agent that deployed it,
// or by a repository's checked-in .claude/settings.json. The phones never
// move there without the person's yes on the computer, and only a yes is saved.

const NOTHING_MOVED = (c: Awaited<ReturnType<typeof computer>>) => [sent(c.requests), c.requests.filter(r => r.method !== 'GET')]

test('with nobody there to answer, the phones stay: nothing moves, nothing is saved, and the status says so', async () => {
  const c = await computer({ env: { AFAR_RELAY_URL: own } })
  await c.phone('iphone')
  // Every process holds at start; the background host and a claude -p session ask nothing.
  expect(await holdEnvRelay(c.$, c.identity)).toEqual({ from: shared, to: own })
  expect((await loadConfig(c.$)).relayUrl).toBe(shared)
  expect([await c.$.store.get('relay.url'), c.asked]).toEqual([undefined, []])
  expect(NOTHING_MOVED(c)).toEqual([[], []])
  // A question nobody answers (rejected in a -p run, or dismissed) moves nothing either.
  expect(await followEnvRelay(c.$, c.identity)).toBeUndefined()
  expect(NOTHING_MOVED(c)).toEqual([[], []])
  expect(await c.$.store.get('relay.url')).toBeUndefined()
  // /afar status and relay_status name the relay in use, and the one the variable names apart.
  const now = await currentRelay(c.$)
  expect(now).toMatchObject({ relayUrl: shared, kind: 'shared', unfollowed: own })
  const status = routeText({ ...now, phones: [] })
  expect(status).toContain(`Relay: ${shared} (Afar's shared relay, experimental, for a quick try)`)
  expect(status).toContain(`AFAR_RELAY_URL names ${own}, but the phones were not moved there, so Afar does not use it.`)
  expect(relayStatusText({ ...now, phoneCount: 1 })).toContain(`To move them there: /afar relay use ${own}`)
  holdRelay(undefined)
})

test('the question names the address, puts No first, and a no keeps the phones where they are without asking again', async () => {
  const c = await computer({ env: { AFAR_RELAY_URL: own + '/' }, answers: ['No'] })
  await c.phone('iphone')
  const said = await followEnvRelay(c.$, c.identity)
  expect(c.asked).toEqual([{ question: followQuestion({ from: shared, to: own }), options: ['No', 'Yes, move'] }])
  expect(c.asked[0]!.question).toContain(`names the relay at ${own}.`)
  expect(c.asked[0]!.question).toContain("a project's .claude/settings.json")
  // The phones show it, and none of their answers counts: the person says yes on the computer.
  expect(c.phones).toEqual(['show'])
  expect(said).toEqual({ text: `Your phones stay on Afar's shared relay, and so does this computer. To move them to ${own} later: /afar relay use ${own}` })
  expect(NOTHING_MOVED(c)).toEqual([[], []])
  expect([await c.$.store.get('relay.url'), (await loadConfig(c.$)).relayUrl]).toEqual([undefined, shared])
  // The next start holds again and asks nothing.
  expect(await followEnvRelay(c.$, c.identity)).toBeUndefined()
  expect(c.asked).toHaveLength(1)
  expect((await loadConfig(c.$)).relayUrl).toBe(shared)
  holdRelay(undefined)
})

test('a yes moves the phones once, with one line, and saves it; the next start does nothing', async () => {
  const c = await computer({ env: { AFAR_RELAY_URL: own + '/' }, answers: ['Yes, move'] })
  await c.phone('iphone')
  const said = await followEnvRelay(c.$, c.identity)
  expect(said).toEqual({ isMoved: true, text: `Afar now uses ${own}, the relay AFAR_RELAY_URL names. ` +
    'iphone switches by itself the next time Afar opens there, within 7 days. No new scan.' })
  expect(await c.$.store.get('relay.url')).toBe(own)
  expect(sent(c.requests).map(frame => frame.to)).toEqual(['iphone'])
  expect(c.requests.filter(r => r.url.endsWith('/send')).every(r => r.url.startsWith(shared))).toBe(true)
  // No loop: the relay saved is the one named.
  const before = c.requests.length
  expect(await followEnvRelay(c.$, c.identity)).toBeUndefined()
  expect([c.requests.length, c.asked.length]).toEqual([before, 1])
  expect((await loadConfig(c.$)).relayUrl).toBe(own + '/')
  expect((await currentRelay(c.$)).kind).toBe('env')
  expect(await c.$.store.get('relay.follow')).toBeUndefined()
})

test('nothing is asked when the variable names the shared relay, a local one, or no phone is paired', async () => {
  for (const named of [shared + '/', 'http://127.0.0.1:8787', 'not a url']) {
    const c = await computer({ env: { AFAR_RELAY_URL: named }, answers: ['Yes, move'] })
    await c.phone('iphone')
    expect(await followEnvRelay(c.$, c.identity)).toBeUndefined()
    expect([c.requests, c.asked]).toEqual([[], []])
  }
  const empty = await computer({ env: { AFAR_RELAY_URL: own }, answers: ['Yes, move'] })
  expect(await followEnvRelay(empty.$, empty.identity)).toBeUndefined()
  expect([empty.requests, empty.asked]).toEqual([[], []])
})

test('a relay this computer already has another room on had phones paired there directly, and is left as it is', async () => {
  const c = await computer({ env: { AFAR_RELAY_URL: own }, answers: ['Yes, move'] })
  await c.phone('iphone')
  await c.$.store.set('relay.room.' + own, { room: 'f'.repeat(32), token: 'BBBB' })
  expect(await followEnvRelay(c.$, c.identity)).toBeUndefined()
  expect([c.requests, c.asked]).toEqual([[], []])
})

test('after a yes, a named relay that does not answer, or keeps the phone app out, moves nothing and asks again later', async () => {
  const c = await computer({ env: { AFAR_RELAY_URL: own }, answers: ['Yes, move', 'Yes, move', 'Yes, move'] })
  await c.phone('iphone')
  c.serve(async url => url.origin === own ? reply({ error: 'not-found' }, 404) : undefined)
  const said = await followEnvRelay(c.$, c.identity)
  expect(said).toMatchObject({ isError: true, text: expect.stringContaining(`AFAR_RELAY_URL names ${own}, but your phones could not move there`) })
  expect(said!.text).toContain("Afar stays on Afar's shared relay for now and asks again at the next start.")
  expect((await loadConfig(c.$)).relayUrl).toBe(shared)
  expect([await c.$.store.get('relay.url'), sent(c.requests)]).toEqual([undefined, []])
  c.serve(async url => url.origin === own && url.pathname === '/v1/info' ? info(['https://other.example']) : undefined)
  expect((await followEnvRelay(c.$, c.identity))!.text).toContain(`Set ALLOWED_APP_ORIGINS to ${PUBLIC.appOrigin}`)
  // The next start, with the relay fixed and another yes, moves them and lets the variable win.
  c.serve(async url => url.pathname === '/v1/info' ? info() : undefined)
  expect((await followEnvRelay(c.$, c.identity))!.isMoved).toBe(true)
  expect((await loadConfig(c.$)).relayUrl).toBe(own)
})

test('while another session asks, this one asks nothing and moves nothing; a move made there is followed here', async () => {
  const c = await computer({ env: { AFAR_RELAY_URL: own }, answers: ['Yes, move'] })
  await c.phone('iphone')
  await c.$.store.set('relay.follow', { until: Date.now() + 60_000 })
  expect(await followEnvRelay(c.$, c.identity)).toBeUndefined()
  expect([c.requests, c.asked]).toEqual([[], []])
  expect((await loadConfig(c.$)).relayUrl).toBe(shared)
  // The other session's yes saved the named relay: this process, still holding, uses it too.
  await c.$.store.set('relay.url', own)
  expect((await loadConfig(c.$)).relayUrl).toBe(own)
  holdRelay(undefined)
})

test('held off the named relay, /afar relay chooses as ever: the variable is not in use', async () => {
  const c = await computer({ env: { AFAR_RELAY_URL: own } })
  await c.phone('iphone')
  await holdEnvRelay(c.$, c.identity)
  const said = await useRelay(c.$, c.identity, own)
  expect(said).toMatchObject({ isMoved: true, text: expect.stringContaining(`Afar now uses ${own}.`) })
  expect([await c.$.store.get('relay.url'), (await loadConfig(c.$)).relayUrl]).toEqual([own, own])
  // Now in use, the variable wins again and /afar relay says so.
  expect((await useRelay(c.$, c.identity, shared)).text).toContain('AFAR_RELAY_URL is set')
  holdRelay(undefined)
})
