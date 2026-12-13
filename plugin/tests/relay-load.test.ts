import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { answeredLoad, keepLoad, relayLoad } from '../src/bridge/load'
import { isSharedRelay, loadConfig, PUBLIC, saveRelay } from '../src/config'
import { relayKind, relayText, routeText } from '../src/route'
import { setRelayStatus, statusText } from '../src/ui/status'
import { localStore } from './mirror-store'

const DAY = 86_400_000
const relay = 'https://own.example'

function host(env: Record<string, string> = {}) {
  return {
    store: localStore(),
    env: { get: async (name: string) => env[name] },
  } as unknown as EngineInterface
}

test("a poll answer's load and share make one level, and live rows pause near the relay's day or past the share", () => {
  const now = 10 * DAY + 5
  expect(answeredLoad({}, now)).toBeUndefined()
  expect(answeredLoad({ load: 'ok', share: 'ok' }, now)).toEqual({ level: 'ok', shed: false, day: 10, relay: 'ok', share: 'ok' })
  // This computer near its share: a warning, live rows still go.
  expect(answeredLoad({ load: 'ok', share: 'busy' }, now)).toMatchObject({ level: 'busy', shed: false, day: 10 })
  expect(answeredLoad({ load: 'ok', share: 'full' }, now)).toMatchObject({ level: 'full', shed: true, day: 10, share: 'full' })
  // The whole relay near its day: everyone pauses live rows first.
  expect(answeredLoad({ load: 'busy', share: 'ok' }, now)).toMatchObject({ level: 'busy', shed: true, day: 10 })
  expect(answeredLoad({ load: 'full', share: 'busy' }, now)).toEqual({ level: 'full', shed: true, day: 10, relay: 'full', share: 'busy' })
  expect(answeredLoad({ load: 'later', share: 7 }, now)).toBeUndefined()
})

test('the load is kept for every session, written only when it changes, and fine again after 00:00 UTC', async () => {
  const $ = host()
  const now = Date.now()
  const busy = answeredLoad({ load: 'busy', share: 'ok' }, now)!
  expect(await relayLoad($, relay, now)).toMatchObject({ level: 'ok', shed: false })
  expect(await keepLoad($, relay, busy)).toBe(true)
  expect(await keepLoad($, relay, busy)).toBe(false)
  // The share changing under the same level is kept for relay_status, with nothing new to tell the phones.
  expect(await keepLoad($, relay, { ...busy, share: 'busy' })).toBe(false)
  expect(await relayLoad($, relay, now)).toMatchObject({ relay: 'busy', share: 'busy' })
  expect(await relayLoad($, relay, now)).toMatchObject({ level: 'busy', shed: true })
  expect(await relayLoad($, relay + '/', now)).toMatchObject({ level: 'busy' })
  expect(await relayLoad($, relay, now + DAY)).toMatchObject({ level: 'ok', shed: false })
  expect(await relayLoad($, PUBLIC.relayUrl, now)).toMatchObject({ level: 'ok' })
})

test('a relay saved with /afar relay is used by every session, the environment still wins, and the shared one is saved as none', async () => {
  const $ = host()
  expect((await loadConfig($)).relayUrl).toBe(PUBLIC.relayUrl)
  await saveRelay($, relay)
  expect(await loadConfig($)).toEqual({ relayUrl: relay, appOrigin: PUBLIC.appOrigin })
  await saveRelay($, PUBLIC.relayUrl)
  expect(await $.store.get('relay.url')).toBeUndefined()
  await saveRelay($, relay)
  const env = host({ AFAR_RELAY_URL: 'https://env.example' })
  await saveRelay(env, relay)
  expect((await loadConfig(env)).relayUrl).toBe('https://env.example')
  expect(isSharedRelay(PUBLIC.relayUrl + '/')).toBe(true)
  expect(isSharedRelay(relay)).toBe(false)
})

test('/afar status and /afar relay name the relay, where it came from and how full its day is', () => {
  expect(relayKind(PUBLIC.relayUrl, false)).toBe('shared')
  expect(relayKind(relay, false, true)).toBe('own')
  expect(relayKind(relay, true, true)).toBe('env')
  expect(relayKind('http://127.0.0.1:8787', false)).toBe('development')
  const shared = routeText({ ...PUBLIC, kind: 'shared', load: 'busy', phones: [] })
  expect(shared).toContain("Load: busy, past 80% of today's allowance.")
  expect(shared).toContain('Make it unlimited')
  expect(routeText({ relayUrl: relay, appOrigin: PUBLIC.appOrigin, kind: 'own', phones: [] })).not.toContain('/afar relay')
  expect(relayText({ relayUrl: relay, kind: 'own', load: 'full' })).toContain(
    "Load: full today. Live updates (Claude's text as it works) on open phones are paused; session states, decisions, answers")
  expect(relayText({ relayUrl: relay, kind: 'env', load: 'ok' })).toContain('Remove AFAR_RELAY_URL')
})

test('the status line says when the relay is busy or full, and nothing while its day is fine', () => {
  const phones = [{ deviceId: 'd', label: 'iPhone · Safari', addedAt: 1 }]
  setRelayStatus('busy')
  expect(statusText(phones)).toBe('afar · iPhone not connected · relay busy')
  setRelayStatus('full')
  expect(statusText(phones, true)).toBe('iPhone not connected · relay full')
  setRelayStatus('ok')
  expect(statusText(phones)).toBe('afar · iPhone not connected')
})
