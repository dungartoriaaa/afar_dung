import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { relayBase } from '../src/bridge/http'
import { ACCEPTED_KEY, DECLINED_KEY } from '../src/browser/helper-trust'
import { PUBLIC } from '../src/config'
import { ROW_KEY, SETTING } from '../src/privacy/remote-control'
import { doctorChecks, doctorHint, doctorReport, statusWithHint } from '../src/setup/doctor'
import { serveSetup, startSetup } from '../src/setup/index'
import type { SetupPane } from '../src/setup/serve'
import { DATA, fakeComputer, fakeHost, ROOT, sha256Hex, type FakeOptions } from './browser-fakes'

// /afar doctor and afar_doctor on 2.1.335: one line per part, fine or what is
// wrong with its fix, one relay ping, nothing changed and no secret shown.

const V = '2.1.335'
const HELPER = 'C:\\Tools\\afar-core.exe'
const BUILD = btoa('MZ a developer build of afar-core')
const NOW = Date.parse('2026-12-09T10:00:00Z')

type Doctor = FakeOptions & {
  /** What `GET /v1/info` on the relay answers; absent, the relay cannot be reached. */
  relay?: { afar: number; date?: string }
  rows?: { key: string; value: unknown }[]
  settings?: Record<string, unknown>
}

function computerFor(options: Doctor = {}) {
  const computer = fakeComputer({ version: V, ...options })
  const pings: string[] = []
  const $ = {
    ...computer.$,
    settings: { read: async () => options.settings ?? {} },
    config: { list: async () => (options.rows ?? []).map(row => ({ label: row.key, kind: 'choice', isLocked: false, ...row })) },
    session: { ...computer.$.session, surfaces: async () => ['terminal'] },
    http: {
      fetch: async (url: string, init?: object) => {
        if (!url.startsWith(relayBase(PUBLIC.relayUrl))) return computer.$.http.fetch(url, init as never)
        pings.push(url)
        if (!options.relay) throw new Error('getaddrinfo ENOTFOUND')
        return { status: 200, ok: true, headers: options.relay.date ? { date: options.relay.date } : {}, text: JSON.stringify({ afar: options.relay.afar }) }
      },
    },
  } as unknown as EngineInterface
  return { computer, $, pings }
}

const lineOf = (report: string, name: string) => report.split('\n').find(line => /^\[[a-z-]+\] +/.test(line) &&
  line.replace(/^\[[a-z-]+\] +/, '').startsWith(`${name}: `)) ?? ''

test('on a computer with nothing set up each line says what is wrong and its fix, and asks or runs nothing', async () => {
  const { $, computer, pings } = computerFor()
  const report = doctorReport(await doctorChecks($, { now: NOW }))
  expect(report.split('\n')[0]).toMatch(/^Afar doctor: \d+ things to fix\.$/)
  expect(lineOf(report, 'Claude Code')).toBe('[ok]  Claude Code: 2.1.335, supported (2.1.287 or newer).')
  expect(lineOf(report, 'Relay')).toContain('did not answer as an Afar relay. Fix: check this computer')
  // Nothing turned on needs the helper yet, so its absence is a quiet note, never a fix to chase.
  expect(lineOf(report, 'Helper')).toBe('[--]  Helper: afar-core is not on this computer yet. Nothing you turned on needs it: it only ' +
    'adds Chrome control, the direct link, instant delivery and /afar dashboard.')
  expect(lineOf(report, 'Phones')).toBe('[fix] Phones: none paired yet. Fix: type /afar and scan the QR code with your phone.')
  expect(lineOf(report, 'Keep-on')).toMatch(/^\[--\] {2}Keep-on: off/)
  expect(lineOf(report, 'Chrome')).toMatch(/^\[--\] {2}Chrome: not connected/)
  expect(lineOf(report, 'Remote Control')).toBe('[ok]  Remote Control: not available with this sign-in, so sessions stay off your Claude account.')
  // Quiet where nothing applies: no SSH line, no notifications line without a phone, no clock without the relay's Date.
  for (const name of ['SSH', 'Notifications', 'Clock']) expect(lineOf(report, name)).toBe('')
  expect(pings).toEqual([relayBase(PUBLIC.relayUrl) + '/v1/info'])
  expect(computer.asked).toEqual([])
  expect(computer.ran).toEqual([])
})

test('a paired phone without notifications, a slow clock and Remote Control on for every session are each a fix', async () => {
  const { $, computer } = computerFor({
    relay: { afar: 1, date: new Date(NOW - 10 * 60_000).toUTCString() },
    rows: [{ key: ROW_KEY, value: 'true' }],
    hosts: [fakeHost(6101, 'Work')],
    env: { AFAR_CORE_BIN: HELPER },
  })
  // The helper AFAR_CORE_BIN names, accepted at these bytes (browser/helper-trust.ts).
  computer.files.set(HELPER, { base64: BUILD })
  await computer.$.store.set(ACCEPTED_KEY, { path: HELPER, sha256: await sha256Hex(BUILD) })
  await computer.$.store.set('identity.devices', [
    { deviceId: 'd1', label: 'iPhone · Safari', addedAt: 1, lastPing: Date.now() },
    { deviceId: 'd2', label: 'Pixel · Chrome', addedAt: 1, lastPing: Date.now() - 3 * 3_600_000,
      subscription: { endpoint: 'https://push.example/x', p256dh: 'k', auth: 'a' } },
  ])
  const report = doctorReport(await doctorChecks($, { now: NOW }))
  expect(lineOf(report, 'Relay')).toContain("answers; its day is fine.")
  expect(lineOf(report, 'Clock')).toBe("[fix] Clock: 10 min ahead of the relay's, which can make notifications fail. Fix: turn on " +
    'automatic date and time in the system settings.')
  expect(lineOf(report, 'Helper')).toMatch(/^\[ok\] {2}Helper: afar-core from AFAR_CORE_BIN/)
  expect(lineOf(report, 'Phones')).toContain('2 paired: iPhone · Safari (connected now), Pixel · Chrome (')
  expect(lineOf(report, 'Notifications')).toContain('[fix] Notifications: off on iPhone · Safari.')
  expect(lineOf(report, 'Chrome')).toBe('[ok]  Chrome: connected (Work).')
  expect(lineOf(report, 'Remote Control')).toContain('[fix] Remote Control: connects every new session')
  expect(lineOf(report, 'Remote Control')).toContain(`press Turn off for this computer, or add "${SETTING}": true`)
  // No secret in a report meant for bug reports: no pairing link, token or key.
  expect(report).not.toMatch(/#t=|token|p256dh|Bearer/i)
})

test('over SSH outside tmux the doctor warns with the exact command, and Remote Control set off is fine', async () => {
  const { $ } = computerFor({ relay: { afar: 1 }, settings: { [SETTING]: true }, env: { SSH_CONNECTION: '192.0.2.10 50000 192.0.2.20 22' } })
  const report = doctorReport(await doctorChecks($, { now: NOW }))
  expect(lineOf(report, 'SSH')).toContain('[fix] SSH: this session runs outside tmux or screen. Fix: Closing this SSH window ends the session.')
  expect(lineOf(report, 'SSH')).toContain('tmux new -s claude')
  expect(lineOf(report, 'Remote Control')).toMatch(/^\[ok\] {2}Remote Control: off for every session/)
})

test('/afar status stays short and names what needs a look, without pinging the relay', async () => {
  const { $, pings } = computerFor({ env: { SSH_TTY: '/dev/pts/1' } })
  const text = await statusWithHint($, [])
  expect(text).toContain('Phones: No phone paired yet.')
  expect(text.split('\n').at(-1)).toBe('Needs a look: Phones, SSH. Type /afar doctor for each problem and its fix.')
  expect(pings).toEqual([])
  expect(doctorHint([{ name: 'Relay', level: 'ok', text: 'fine.' }])).toBeUndefined()
})

test("Claude Code's default Remote Control is a note with its hint, and a fresh install's status names only pairing", async () => {
  const { $ } = computerFor({ relay: { afar: 1 }, rows: [{ key: ROW_KEY, value: 'false' }] })
  const report = doctorReport(await doctorChecks($, { now: NOW }))
  expect(lineOf(report, 'Remote Control')).toBe('[--]  Remote Control: off at start; /remote-control can still connect a session here ' +
    'to your Claude account. To keep it off for good, type /afar and press Turn off for this computer, or add ' +
    `"${SETTING}": true to your Claude Code settings file.`)
  // No line says its own name twice, and only a fix carries the word.
  for (const line of report.split('\n').slice(1)) {
    const [, name, text] = /^\[[a-z-]+\] +([^:]+): (.*)$/.exec(line) ?? []
    expect([line, text?.startsWith(name!)]).toEqual([line, false])
    if (!line.startsWith('[fix]')) expect(line).not.toContain('Fix:')
  }
  expect(report.split('\n')[0]).toBe('Afar doctor: 1 thing to fix.')
  expect(doctorHint(await doctorChecks($, { isQuick: true }))).toBe('Needs a look: Phones. Type /afar doctor for each problem and its fix.')
})

test('a helper AFAR_CORE_BIN names at a path not accepted is a note saying why and where to accept it; an accepted one shows its SHA-256', async () => {
  const { $, computer } = computerFor({ relay: { afar: 1 }, env: { AFAR_CORE_BIN: HELPER } })
  const helper = () => doctorChecks($, { now: NOW }).then(checks => lineOf(doctorReport(checks), 'Helper'))
  const waiting = await helper()
  expect(waiting.startsWith('[--]  Helper: ')).toBe(true)
  expect(waiting).toContain(`afar-core from AFAR_CORE_BIN (${HELPER}) is not accepted on this computer, so Afar does not run it; ` +
    'phones use the pinned helper or the relay meanwhile.')
  expect(waiting).toContain('press Use it in the Afar pane (/afar), or run /afar chrome connect.')
  await computer.$.store.set(DECLINED_KEY, { path: HELPER })
  expect(await helper()).toContain('is not accepted on this computer: it was declined, so Afar does not run it')
  computer.files.set(HELPER, { base64: BUILD })
  const sha256 = await sha256Hex(BUILD)
  await computer.$.store.set(ACCEPTED_KEY, { path: HELPER, sha256 })
  expect(await helper()).toContain(`[ok]  Helper: afar-core from AFAR_CORE_BIN, accepted with SHA-256 ${sha256.slice(0, 12)}, `)
})

test('a missing helper is a fix once something the person turned on needs it: Chrome connected before, or the relay here', async () => {
  const chrome = computerFor({ relay: { afar: 1 }, hosts: [fakeHost(6101, 'Work', { isExtensionGone: true })] })
  expect(lineOf(doctorReport(await doctorChecks(chrome.$, { now: NOW })), 'Helper')).toBe('[fix] Helper: afar-core has no release ' +
    'pinned in this Afar build, and Chrome control needs it. Fix: set AFAR_CORE_BIN to the full path of an afar-core build, or update Afar.')
  // A pinned release with no build for this computer follows the same rule.
  const pin = { version: '1.2.3', baseUrl: 'https://example.com/', sha256: {} }
  expect(lineOf(doctorReport(await doctorChecks(chrome.$, { now: NOW, pin })), 'Helper'))
    .toContain('[fix] Helper: afar-core has no build for this computer, and Chrome control needs it.')
  const quiet = computerFor({ relay: { afar: 1 } })
  expect(lineOf(doctorReport(await doctorChecks(quiet.$, { now: NOW, pin })), 'Helper')).toMatch(/^\[--\] {2}Helper: afar-core is not on this computer yet\./)
})

test('a helper a test build came with is named as bundled and pinned: waiting to be set up, then here and running', async () => {
  const { $, computer } = computerFor({ relay: { afar: 1 }, machine: { sysname: 'Windows_NT', machine: 'x86_64' } })
  const pin = { version: '0.1.0-test', baseUrl: '', sha256: { 'x86_64-pc-windows-msvc': await sha256Hex(BUILD) } }
  const helper = () => doctorChecks($, { now: NOW, pin }).then(checks => lineOf(doctorReport(checks), 'Helper'))
  expect(await helper()).toBe('[--]  Helper: afar-core is not on this computer yet. Nothing you turned on needs it: ' +
    'it only adds Chrome control, the direct link, instant delivery and /afar dashboard.')
  computer.files.set(ROOT + '\\bin\\afar-core-x86_64-pc-windows-msvc.exe', { base64: BUILD })
  expect(await helper()).toBe('[--]  Helper: afar-core 0.1.0-test is bundled with this Afar and matches its pinned SHA-256. ' +
    'Afar sets it up the first time something needs it.')
  computer.files.set(DATA + '\\bin\\afar-core.exe', { base64: BUILD })
  await computer.$.store.set('socket.state.' + relayBase(PUBLIC.relayUrl), { port: 1, token: 't', owner: 'o', live: true, at: Date.now() })
  expect(await helper()).toBe('[ok]  Helper: afar-core 0.1.0-test, bundled with this Afar, is here and matches its pinned SHA-256, running now.')
  expect(lineOf(doctorReport(await doctorChecks($, { now: NOW, pin, isQuick: true })), 'Helper'))
    .toBe('[ok]  Helper: afar-core 0.1.0-test pinned, bundled with this Afar, running now.')
  expect(computer.ran).toEqual([])
})

test('afar_doctor is declared with the setup tools and answers the report, even where nobody can answer', async () => {
  const { $, computer } = computerFor({ relay: { afar: 1 } })
  const pane = {} as SetupPane
  await startSetup($, false)
  const described = String(computer.registered.find(spec => spec.name === 'afar_doctor')?.description)
  expect(described).toContain('Changes nothing and asks nothing')
  expect(described).toContain('holds no secrets')
  const reply = await serveSetup($, 'mcp__afar__afar_doctor', pane) as { result?: string }
  expect(reply.result?.split('\n')[0]).toMatch(/^Afar doctor: /)
  expect(computer.asked).toEqual([])
})

test("the relay on this computer's last update has a line of its own while that relay is set up", async () => {
  const { $ } = computerFor()
  expect(lineOf(doctorReport(await doctorChecks($, { now: NOW })), 'Relay update')).toBe('')
  await $.store.set('relay.here', { base: 'https://box.tail1.ts.net', port: 8788 })
  await $.store.set('relay.here.updated', { at: NOW, text: 'Updated the relay on this computer to afar-core 0.2.0.', level: 'ok' })
  expect(lineOf(doctorReport(await doctorChecks($, { now: NOW })), 'Relay update'))
    .toBe('[ok]  Relay update: Updated the relay on this computer to afar-core 0.2.0. (2026-12-09)')
  // While phones reconnect after a slow restart, and once it stays down, doctor says what the transcript said.
  await $.store.set('relay.here.updated', { at: NOW, text: 'Afar updated the relay on this computer and started it again; phones are reconnecting.', level: 'note' })
  expect(lineOf(doctorReport(await doctorChecks($, { now: NOW })), 'Relay update'))
    .toBe('[--]  Relay update: Afar updated the relay on this computer and started it again; phones are reconnecting. (2026-12-09)')
  await $.store.set('relay.here.updated', { at: NOW, text: 'The relay on this computer runs afar-core 0.2.0, but phones have not reached it.', level: 'fix' })
  expect(doctorReport(await doctorChecks($, { now: NOW }))).toContain('[fix] Relay update: The relay on this computer runs afar-core 0.2.0')
})

test('a newer relay waiting for quiet says so on the Relay update line, with how to have it now', async () => {
  const { $ } = computerFor()
  await $.store.set('relay.here.ready', { since: NOW - 60_000, until: NOW + 60_000 })
  // Only while the relay here is set up.
  expect(lineOf(doctorReport(await doctorChecks($, { now: NOW })), 'Relay update')).toBe('')
  await $.store.set('relay.here', { base: 'https://box.tail1.ts.net', port: 8788 })
  await $.store.set('relay.here.updated', { at: NOW, text: 'Updated the relay on this computer to afar-core 0.2.0.', level: 'ok' })
  expect(lineOf(doctorReport(await doctorChecks($, { now: NOW })), 'Relay update'))
    .toBe('[ok]  Relay update: A newer relay is ready. It updates when sessions are quiet. /afar relay update updates it now.')
  // A wait whose session ended without renewing it is over: the last update's line again.
  expect(lineOf(doctorReport(await doctorChecks($, { now: NOW + 120_000 })), 'Relay update'))
    .toBe('[ok]  Relay update: Updated the relay on this computer to afar-core 0.2.0. (2026-12-09)')
})
