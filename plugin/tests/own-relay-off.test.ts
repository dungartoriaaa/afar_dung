import { expect, test } from 'claude-code/testing'
import { loadConfig } from '../src/config'
import { useRelay } from '../src/own-relay/flow'
import { HERE_KEY, RETIRE_KEY } from '../src/own-relay/home'
import {
  IN_USE, KEEP_SIGNED_IN, LATER_TEXT, NOT_SET_UP, OFF_TEXT, publishesRelay, relayOff, retireHere, SIGN_OUT, SIGN_OUT_QUESTION, turnOffHere,
} from '../src/own-relay/off'
import { recordPing } from '../src/push/subscriptions'
import { computer, shared, type ComputerOptions } from './own-relay-fakes'

// Turning off the relay on this computer: by /afar relay off or net_setup's
// off, and by itself once the phones moved away from it have switched. Its
// login items and afar-net's go, both stop, only Afar's own Funnel mapping is
// taken down, and afar-net signs out only after the person's yes.

const HOME_BASE = 'https://box.tail1.ts.net'
const FOLDER = '/home/me/.claude/afar-relay'
const NET = FOLDER + '/afar-net'
const room = '0123456789abcdef0123456789abcdef'
const DAY = 86_400_000

/** Tailscale's Serve config with port 443's root sent to `target`, as `tailscale serve status --json` prints it. */
const serveConfig = (target: string, port = 443) => JSON.stringify({ TCP: { [port]: { HTTPS: true } },
  Web: { [`box.tail1.ts.net:${port}`]: { Handlers: { '/': { Proxy: target } } } }, AllowFunnel: { [`box.tail1.ts.net:${port}`]: true } })

type Ran = { exitCode: number; stdout: string; stderr: string }
const ok = (stdout = ''): Ran => ({ exitCode: 0, stdout, stderr: '' })

/**
 * A computer whose phones use the relay on it, published by the Tailscale app;
 * `serve` is what `tailscale serve status --json` prints, `os` what uname says.
 */
async function homeComputer(options: { serve?: string; os?: 'Linux' | 'Darwin'; net?: object; answers?: string[]; phones?: number } = {}) {
  const run: ComputerOptions['run'] = argv => {
    if (argv[0] === 'uname') return ok((options.os ?? 'Linux') + '\n')
    if (argv[0] === 'tailscale' && argv[1] === 'status') return ok(JSON.stringify({ BackendState: 'Running', Self: { DNSName: 'box.tail1.ts.net.' } }))
    if (argv[0] === 'tailscale' && argv[1] === 'serve') return ok(options.serve ?? serveConfig('http://127.0.0.1:8788'))
    if (argv[0] === NET && argv[1] === 'status') return ok(JSON.stringify(options.net ?? { state: 'logged-out' }) + '\n')
    return ok()
  }
  const c = await computer({ env: { HOME: '/home/me' }, run, answers: options.answers ?? [], ...(options.net && { files: { [NET]: '' } }) })
  for (let i = 0; i < (options.phones ?? 1); i++) await c.phone(i ? 'pixel' : 'iphone')
  await c.$.store.set('relay.room.' + HOME_BASE, { room, token: 'CCCC' })
  await c.$.store.set(HERE_KEY, { base: HOME_BASE, port: 8788 })
  await c.$.store.set('relay.url', HOME_BASE)
  return c
}

/** The scripts run through `sh -c`, with their first argument (the unit or label they act on). */
const scripts = (c: { ran: { argv: string[] }[] }) => c.ran.filter(r => r.argv[0] === 'sh').map(r => [r.argv[2], r.argv[4]])

test('only port 443\'s root sent to the relay\'s loopback port counts as Afar\'s Funnel mapping', () => {
  expect(publishesRelay(serveConfig('http://127.0.0.1:8788'), 8788)).toBe(true)
  expect(publishesRelay(serveConfig('http://localhost:8788/'), 8788)).toBe(true)
  for (const other of [serveConfig('http://127.0.0.1:3000'), serveConfig('http://127.0.0.1:8788', 8443), serveConfig('https://example.com'), '{}', 'not json']) {
    expect(publishesRelay(other, 8788)).toBe(false)
  }
})

test('off is refused while the phones use the relay here; going back waits for each phone, then turns everything off', async () => {
  const c = await homeComputer()
  expect(await turnOffHere(c.$, c.identity)).toEqual({ text: IN_USE, isError: true })
  expect(scripts(c)).toEqual([])
  // Back to the shared relay: the phone reads the move from the relay here, so it stays on for now.
  const said = await useRelay(c.$, c.identity, shared)
  expect(said).toMatchObject({ isMoved: true, text: expect.stringContaining("Afar now uses Afar's shared relay.") })
  expect(said.text.endsWith(LATER_TEXT)).toBe(true)
  expect((await loadConfig(c.$)).relayUrl).toBe(shared)
  expect(scripts(c)).toEqual([])
  expect(await retireHere(c.$, c.identity)).toBeUndefined()
  // The phone pings on the shared relay once it has switched: the relay here is not needed any more.
  const device = (await c.identity.devices())[0]!
  await recordPing(c.$, device.deviceId, device.ticketId)
  const off = await retireHere(c.$, c.identity, Date.now() + 1)
  expect(off).toEqual({ text: OFF_TEXT })
  expect(scripts(c).map(([, unit]) => unit)).toEqual(['afar-net.service', 'afar-relay.service'])
  expect(scripts(c).every(([script]) => script!.startsWith('systemctl --user disable --now "$1"'))).toBe(true)
  // Only the mapping `tailscale funnel --bg 8788` made is taken down, never `funnel reset`.
  expect(c.ran.filter(r => r.argv[0] === 'tailscale' && r.argv[1] !== 'status').map(r => r.argv.join(' ')))
    .toEqual(['tailscale serve status --json', 'tailscale funnel --https=443 off'])
  expect([await c.$.store.get(HERE_KEY), await c.$.store.get(RETIRE_KEY)]).toEqual([undefined, undefined])
  expect(await retireHere(c.$, c.identity)).toBeUndefined()
})

test('a phone that never opens Afar holds the relay here for 7 days at most, then is named to pair again', async () => {
  const c = await homeComputer({ phones: 2 })
  await useRelay(c.$, c.identity, shared)
  const since = (await c.$.store.get(RETIRE_KEY) as { since: number }).since
  const pixel = (await c.identity.devices()).find(d => d.deviceId === 'pixel')!
  await recordPing(c.$, pixel.deviceId, pixel.ticketId)
  expect(await retireHere(c.$, c.identity, since + 6 * DAY)).toBeUndefined()
  expect(await retireHere(c.$, c.identity, since + 7 * DAY)).toEqual({ text: `${OFF_TEXT} Pair again with /afar: iphone.` })
})

test('going back with no phone to tell turns it off at once; a relay in use again is never turned off', async () => {
  const none = await homeComputer({ phones: 0 })
  expect((await useRelay(none.$, none.identity, shared)).text).toContain(OFF_TEXT)
  expect(scripts(none)).toHaveLength(2)

  const back = await homeComputer()
  await useRelay(back.$, back.identity, shared)
  await back.$.store.set('relay.url', HOME_BASE)
  expect(await retireHere(back.$, back.identity, Date.now() + 8 * DAY)).toBeUndefined()
  expect([scripts(back), await back.$.store.get(RETIRE_KEY)]).toEqual([[], undefined])
})

test('someone else\'s Funnel or Serve mapping is left alone, and nothing set up is said plainly', async () => {
  const c = await homeComputer({ serve: serveConfig('http://127.0.0.1:3000') })
  await c.$.store.set('relay.url', shared)
  expect(await turnOffHere(c.$, c.identity)).toEqual({ text: OFF_TEXT })
  expect(c.ran.some(r => r.argv.includes('funnel'))).toBe(false)
  expect(await turnOffHere(c.$, c.identity)).toEqual({ text: NOT_SET_UP })
  // Its room is set aside, so no revoke tries a relay that is gone; setting it up again takes it back (home.ts).
  expect([await c.$.store.get('relay.room.' + HOME_BASE), await c.$.store.get('relay.roomOff.' + HOME_BASE)])
    .toEqual([undefined, { room, token: 'CCCC' }])
})

test('macOS boots out both LaunchAgents and removes their plists, so neither comes back at the next login', async () => {
  const c = await homeComputer({ os: 'Darwin' })
  await c.$.store.set('relay.url', shared)
  expect((await turnOffHere(c.$, c.identity)).text).toBe(OFF_TEXT)
  expect(scripts(c)).toEqual([
    ['launchctl bootout "gui/$(id -u)/$1" 2>/dev/null; rm -f "$2"', 'dev.afar.net'],
    ['launchctl bootout "gui/$(id -u)/$1" 2>/dev/null; rm -f "$2"', 'dev.afar.relay'],
  ])
  expect(c.ran.filter(r => r.argv[0] === 'sh').map(r => r.argv[5]))
    .toEqual(['/home/me/Library/LaunchAgents/dev.afar.net.plist', '/home/me/Library/LaunchAgents/dev.afar.relay.plist'])
})

test('the built-in node signs out only after the person says so, Keep it signed in first', async () => {
  const lines: string[] = []
  const kept = await homeComputer({ net: { state: 'stopped', running: false }, answers: [KEEP_SIGNED_IN] })
  await kept.$.store.set('relay.url', shared)
  const said = await relayOff(kept.$, { identity: kept.identity, log: text => lines.push(text) })
  expect(kept.asked).toEqual([{ question: SIGN_OUT_QUESTION, options: [KEEP_SIGNED_IN, SIGN_OUT] }])
  // Signing out is the computer's call: the phones only show it.
  expect(kept.phones).toEqual(['show'])
  expect(said.text).toContain('still signed in to Tailscale')
  expect(kept.ran.some(r => r.argv[1] === 'logout')).toBe(false)
  expect(lines).toEqual([said.text])
  // Dismissed is the same as kept.
  const dismissed = await homeComputer({ net: { state: 'stopped', running: false } })
  await dismissed.$.store.set('relay.url', shared)
  await relayOff(dismissed.$, { identity: dismissed.identity, log: () => {} })
  expect(dismissed.ran.some(r => r.argv[1] === 'logout')).toBe(false)

  const out = await homeComputer({ net: { state: 'stopped', running: false }, answers: [SIGN_OUT] })
  await out.$.store.set('relay.url', shared)
  expect((await relayOff(out.$, { identity: out.identity, log: () => {} })).text)
    .toBe(`${OFF_TEXT} Afar's built-in Tailscale node is signed out; its keys are gone from this computer.`)
  expect(out.ran.at(-1)!.argv).toEqual([NET, 'logout', '--state', FOLDER + '/net'])
})

test('a setup asking on the Relay row or the dashboard page gets the sign-out question there, never a dialog, shown only on the phones', async () => {
  const c = await homeComputer({ net: { state: 'stopped', running: false } })
  await c.$.store.set('relay.url', shared)
  const asked: unknown[] = []
  const said = await relayOff(c.$, { identity: c.identity, log: () => {}, ask: async (question, options, phone) => {
    asked.push([question, options, phone])
    return SIGN_OUT
  } })
  expect(asked).toEqual([[SIGN_OUT_QUESTION, [KEEP_SIGNED_IN, SIGN_OUT], 'show']])
  expect(c.asked).toEqual([])
  expect(said.text).toBe(`${OFF_TEXT} Afar's built-in Tailscale node is signed out; its keys are gone from this computer.`)
})

test('a phone routed here holds the relay here even while it pings, since the hub reads it here too; off routes the rest away', async () => {
  const c = await homeComputer({ phones: 2 })
  await c.$.store.set('relay.phones', { iphone: HOME_BASE, pixel: HOME_BASE })
  await useRelay(c.$, c.identity, shared)
  const since = (await c.$.store.get(RETIRE_KEY) as { since: number }).since
  // Pinging on the relay here, before it switched: still waited for.
  for (const device of await c.identity.devices()) await recordPing(c.$, device.deviceId, device.ticketId)
  expect(await retireHere(c.$, c.identity, since + 1)).toBeUndefined()
  // The pixel was heard on the shared relay; the iPhone never was, and after 7 days it is named to pair again.
  await c.$.store.set('relay.phones', { iphone: HOME_BASE, pixel: shared })
  expect(await retireHere(c.$, c.identity, since + 6 * DAY)).toBeUndefined()
  expect(await retireHere(c.$, c.identity, since + 7 * DAY)).toEqual({ text: `${OFF_TEXT} Pair again with /afar: iphone.` })
  // Nothing answers here now: the hub stops reading this relay for it.
  expect(await c.$.store.get('relay.phones')).toEqual({ iphone: shared, pixel: shared })
})
