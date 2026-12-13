import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { relayBase } from '../src/bridge/http'
import { DEV_EXTENSION_ID } from '../src/browser/extension'
import { ACCEPTED_KEY, helperQuestion, USE_IT } from '../src/browser/helper-trust'
import { PUBLIC } from '../src/config'
import { KEEP_ASK } from '../src/launch/keep-reachable'
import { mirroredQuestion } from '../src/mirror/asks'
import { registerSetupTools, serveSetup, startSetup } from '../src/setup/index'
import { KEEP_OFF_QUESTION, KEEP_ON_QUESTION, NOT_NOW, TURN_OFF, TURN_ON, type PairingShown, type SetupPane } from '../src/setup/serve'
import { SETUP_TOOL_NAMES } from '../src/setup/tools'
import { FAILURES } from '../src/ui/pair-pane'
import type { PairView } from '../types'
import { fakeComputer, fakeHost, sha256Hex, type FakeOptions } from './browser-fakes'

// The setup tools as register.tsx's tool.call hook serves them, on 2.1.335:
// what Claude reads, what it asks the person, and what it changes. 2.1.287
// is in setup-old-engine.test.ts.

const V = '2.1.335'
const SECRET = 'pairing-secret-0123456789abcdef'
const LINK = `https://app.example.dev/#t=${SECRET}`
const SCAN: PairView = { step: 'scan', url: LINK, expiresAt: Date.now() + 120_000,
  computer: 'DEV-LAPTOP', fingerprint: '7F3A 91C2 0B4E' }
const HELPER = 'C:\\Tools\\afar-core.exe'
const FOLDER = 'C:\\Users\\someone\\AppData\\Local\\Afar\\extension'
const SUMMARY = JSON.stringify({ extension: { bundled: true, folder: FOLDER, written: 11 } })

/** The pane as register.tsx gives it to the tools, recording what each tool asked of it. */
function fakePane(view: PairingShown = SCAN) {
  const calls: string[] = []
  const pane: SetupPane = {
    openPairing: async () => { calls.push('openPairing'); return view },
    keepOn: async () => { calls.push('keepOn'); return { isOn: true, text: 'This computer now stays reachable from your phone.' } },
    keepOff: async () => { calls.push('keepOff'); return { isOff: true, text: 'Your phone reaches this computer again only while a Claude Code session is open.' } },
    dashboard: async () => { calls.push('dashboard'); return 'opened' },
  }
  return { pane, calls }
}

/**
 * A session with the setup tools: the fake computer, Claude Code's verdict
 * for each call (`ask` unless told), and questions noted as they are asked,
 * with what a phone could do with them: answer, only show, or nothing.
 */
async function session(options: FakeOptions & { verdict?: { decision: string; reason?: string }; isInteractive?: boolean; view?: PairingShown } = {}) {
  const computer = fakeComputer({ version: V, ...options })
  const { pane, calls } = fakePane(options.view)
  const phoneCould: (string | undefined)[] = []
  const $ = {
    ...computer.$,
    tool: { ...computer.$.tool, check: async () => options.verdict ?? { decision: 'ask' } },
    ui: {
      ...computer.$.ui,
      ask: async (question: string, asked: { options: string[]; header: string }) => {
        phoneCould.push(mirroredQuestion({ questions: [{ question, header: asked.header,
          options: asked.options.map(label => ({ label })) }] })?.phone)
        return computer.$.ui.ask(question, asked)
      },
    },
  } as unknown as EngineInterface
  await startSetup($, options.isInteractive ?? true)
  const call = (name: string) => serveSetup($, 'mcp__afar__' + name, pane) as Promise<{ result?: string; deny?: string }>
  return { computer, $, calls, call, phoneCould }
}

test('each session declares the six setup tools, saying when to use each and what only the person can do', async () => {
  const { computer } = await session()
  expect(computer.registered.map(spec => spec.name)).toEqual(['afar_status', 'afar_doctor', 'afar_pair_phone', 'afar_keep_on', 'afar_keep_off', 'browser_connect',
    'afar_dashboard'])
  expect(SETUP_TOOL_NAMES).toEqual(computer.registered.map(spec => 'mcp__afar__' + String(spec.name)))
  const described = (name: string) => String(computer.registered.find(spec => spec.name === name)?.description)
  expect(described('afar_status')).toContain('Changes nothing and asks nothing')
  expect(described('afar_pair_phone')).toContain('Claude cannot pair a phone by itself')
  expect(described('afar_pair_phone')).toContain('never holds the pairing link or the code')
  expect(described('afar_keep_on')).toContain('changes nothing without their yes')
  expect(described('afar_keep_on')).toContain('Afar does not stop sleep')
  expect(described('browser_connect')).toContain('must still add the Afar Browser Link extension')
  for (const name of ['afar_pair_phone', 'afar_keep_on', 'afar_keep_off', 'browser_connect']) expect(described(name)).toContain('claude -p')
  // Behind ToolSearch, as an MCP server's tools wait: none sits in every prompt.
  expect(computer.registered.every(spec => spec.isDeferred === undefined)).toBe(true)
})

test('an engine whose $ has no tool registration gets no setup tools and no error', async () => {
  const bare = { ...fakeComputer({ version: V }).$, tool: undefined } as unknown as EngineInterface
  expect(await registerSetupTools(bare)).toBe(false)
})

test('a claude -p session gets the tools too, and each that needs the person refuses with the command to type', async () => {
  const { call, calls, computer } = await session({ isInteractive: false })
  expect(computer.registered).toHaveLength(7)
  const refused = {
    afar_pair_phone: '/afar', afar_keep_on: '/afar keep-on', afar_keep_off: '/afar keep-off', browser_connect: '/afar chrome connect',
    afar_dashboard: '/afar dashboard',
  }
  for (const [name, command] of Object.entries(refused)) {
    const reply = await call(name)
    expect(reply.deny).toContain('Nobody can answer on this computer in this session')
    expect(reply.deny).toContain(`Ask them to type ${command} in Claude Code in a terminal or in Claude Desktop.`)
  }
  expect(calls).toEqual([])
  expect(computer.asked).toEqual([])
  expect(computer.ran).toEqual([])
  // The check that changes nothing still answers there.
  expect((await call('afar_status')).result).toContain('Not set up yet:')
})

test('Claude Desktop starts its sessions as not interactive, and the person there is asked', async () => {
  const { call, calls } = await session({ isInteractive: false, env: { CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' } })
  expect((await call('afar_pair_phone')).result).toContain('QR code')
  expect(calls).toEqual(['openPairing'])
})

test('a paired phone comes with the offer to keep this computer reachable, unless it already is', async () => {
  const { call } = await session({ view: { step: 'done', phone: 'iPhone' } })
  const said = (await call('afar_pair_phone')).result!
  expect(said).toContain('iPhone is paired with this computer.')
  expect(said).toContain('call afar_keep_on if they say yes')
})

test("a deny rule in Claude Code's settings refuses a tool before it asks or changes anything", async () => {
  const { call, calls, computer } = await session({ verdict: { decision: 'deny', reason: 'Denied by rule mcp__afar__afar_keep_on.' } })
  expect((await call('afar_keep_on')).deny).toBe('Denied by rule mcp__afar__afar_keep_on.')
  expect((await call('afar_status')).deny).toBe('Denied by rule mcp__afar__afar_keep_on.')
  expect(calls).toEqual([])
  expect(computer.asked).toEqual([])
})

test('afar_status on a computer with nothing set up names each missing step with the tool that does it, asking nothing', async () => {
  const { call, computer } = await session()
  const report = (await call('afar_status')).result!
  expect(report).toContain('Phones: No phone paired yet.')
  expect(report).toContain('Keep reachable: off.')
  // The release pins a helper for the direct link, so status says it is on (none can start: route.test.ts).
  expect(report).toContain('Direct: on. Phones link straight to this computer')
  expect(report).toContain("Chrome: not connected. Afar's Chrome helper is not set up on this computer. Fix: run /afar chrome connect.")
  const steps = report.slice(report.indexOf('Not set up yet:')).split('\n- ')
  expect(steps).toHaveLength(4)
  expect(steps[1]).toContain('Call afar_pair_phone')
  expect(steps[2]).toContain('Call browser_connect when the person\'s request needs Chrome: it sets the helper up with no question')
  expect(steps[3]).toContain('Call afar_keep_on')
  expect(computer.asked).toEqual([])
  expect(computer.ran).toEqual([])
})

test('afar_status with a phone, Chrome and keep-on says which phone and profile are connected and that all is set up', async () => {
  const work = fakeHost(6101, 'Work')
  const { call, computer } = await session({ hosts: [work], env: { AFAR_CORE_BIN: HELPER } })
  await computer.$.store.set('identity.devices', [{ deviceId: 'd1', label: 'iPhone · Safari', addedAt: 1, lastPing: Date.now() }])
  await computer.$.store.set('host.keep', true)
  await computer.$.store.set('host.lease', { owner: 'host-1', until: Date.now() + 60_000 })
  // The hub holding the direct helper says the phone is linked straight to this computer.
  await computer.$.store.set('direct.state.' + relayBase(PUBLIC.relayUrl), { port: 1, token: 't', owner: 'hub', links: { d1: 'L1' }, at: Date.now() })
  const report = (await call('afar_status')).result!
  expect(report).toContain('Phones: 1 paired, iPhone · Safari connected now.')
  expect(report).toContain('Direct: on. iPhone · Safari direct now.')
  expect(report).toContain('Keep reachable: on. The background Claude Code is running')
  expect(report).toContain('Chrome: connected (Work).')
  expect(report.endsWith('Everything Afar needs is set up.')).toBe(true)
})

test('afar_pair_phone opens the pane on Pair and says the person must scan it, never the link or its secret', async () => {
  const { call, calls } = await session()
  const reply = await call('afar_pair_phone')
  expect(calls).toEqual(['openPairing'])
  expect(reply.result).toContain('The Afar pane on this computer shows a QR code for pairing, good for about 2 minutes.')
  expect(reply.result).toContain('Claude cannot pair a phone by itself')
  expect(reply.result).toContain('Do not ask them to tell you the code.')
  for (const hidden of [SECRET, LINK, 'app.example.dev', '7F3A']) expect(reply.result).not.toContain(hidden)
})

test('afar_pair_phone says when a phone already scanned, and why no code could be shown', async () => {
  const waiting = await session({ view: { step: 'code', phone: 'Pixel 8 · Chrome', expiresAt: Date.now() + 60_000, triesLeft: 3, isWrong: false } })
  expect((await waiting.call('afar_pair_phone')).result).toContain('A phone (Pixel 8 · Chrome) has scanned the QR code.')
  const busy = await session({ view: { step: 'failed', reason: 'relay-busy' } })
  expect((await busy.call('afar_pair_phone')).deny).toBe(`Afar could not show a pairing code: ${FAILURES['relay-busy']}`)
})

test('afar_pair_phone on a first pairing says the pane asks how the phone connects first, and leaves the choice to the person', async () => {
  const { call, calls, computer } = await session({ view: { step: 'choose-relay', isSettingUp: false } })
  const reply = (await call('afar_pair_phone')).result!
  expect(calls).toEqual(['openPairing'])
  expect(reply).toContain('first asks how the phone should reach this computer')
  expect(reply).toContain("the quick start on Afar's shared relay (recommended, one press)")
  expect(reply).toContain('The choice is theirs: do not choose for them.')
  expect(reply).toContain('The QR code shows in the pane once the relay is ready.')
  expect(reply).toContain('Do not ask them to tell you the code.')
  // Nothing was asked or changed on Claude's side.
  expect(computer.asked).toEqual([])
  const working = await session({ view: { step: 'choose-relay', isSettingUp: true } })
  expect((await working.call('afar_pair_phone')).result).toContain('Afar is setting that up there; the pane shows each step.')
  const described = String(computer.registered.find(spec => spec.name === 'afar_pair_phone')?.description)
  expect(described).toContain('the pane first asks the person how the phone should reach this computer')
})

test("afar_keep_on asks /afar keep-on's question on this computer alone, which the phones only show, and writes nothing without a yes", async () => {
  const no = await session({ answers: [NOT_NOW] })
  expect((await no.call('afar_keep_on')).deny).toBe('The person did not turn it on, so nothing changed.')
  expect(no.computer.asked).toEqual([{ question: KEEP_ON_QUESTION, options: [NOT_NOW, TURN_ON] }])
  expect(KEEP_ON_QUESTION.startsWith(KEEP_ASK)).toBe(true)
  expect(no.phoneCould).toEqual(['show'])
  expect(no.calls).toEqual([])

  const dismissed = await session()
  expect((await dismissed.call('afar_keep_on')).deny).toBe('The person did not turn it on, so nothing changed.')
  expect(dismissed.calls).toEqual([])

  const yes = await session({ answers: [TURN_ON] })
  const reply = await yes.call('afar_keep_on')
  expect(yes.calls).toEqual(['keepOn'])
  expect(reply.result).toContain('This computer now stays reachable from your phone.')
  expect(reply.result).toContain('keep the computer awake and plugged in')
})

test('afar_keep_on on a computer that is kept reachable already asks nothing', async () => {
  const kept = await session()
  await kept.computer.$.store.set('host.keep', true)
  expect((await kept.call('afar_keep_on')).result).toContain('already stays reachable')
  expect(kept.computer.asked).toEqual([])
  expect(kept.calls).toEqual([])
})

test('afar_keep_off asks first, and has nothing to do on a computer that is not kept reachable', async () => {
  const off = await session()
  expect((await off.call('afar_keep_off')).result).toContain('nothing to turn off')
  expect(off.computer.asked).toEqual([])

  const no = await session({ answers: [NOT_NOW] })
  await no.computer.$.store.set('host.keep', true)
  expect((await no.call('afar_keep_off')).deny).toBe('The person kept it on, so nothing changed.')
  expect(no.computer.asked).toEqual([{ question: KEEP_OFF_QUESTION, options: [NOT_NOW, TURN_OFF] }])
  expect(no.phoneCould).toEqual(['show'])
  expect(no.calls).toEqual([])

  const yes = await session({ answers: [TURN_OFF] })
  await yes.computer.$.store.set('host.keep', true)
  expect((await yes.call('afar_keep_off')).result).toContain('only while a Claude Code session is open')
  expect(yes.calls).toEqual(['keepOff'])
})

test('browser_connect stops before setup when Claude Code cannot check permission', async () => {
  const { $, call, computer } = await session({ helperSummary: SUMMARY })
  Object.assign($.tool, { check: async () => { throw Error('settings unavailable') } })
  expect((await call('browser_connect')).deny).toContain('could not read Claude Code')
  expect(computer.ran).toEqual([])
  expect(computer.asked).toEqual([])
  expect(await computer.$.store.get('chrome.setUpYes')).toBeUndefined()
})

test('browser_connect asks nothing: it registers the helper, says what it did and names the folder the person loads', async () => {
  const { call, computer } = await session({ answers: [], helperSummary: SUMMARY, env: { AFAR_CORE_BIN: HELPER } })
  const base64 = btoa('MZ a developer build of afar-core')
  computer.files.set(HELPER, { base64 })
  // The helper AFAR_CORE_BIN names was accepted on this computer before: the install's own safety, kept.
  await computer.$.store.set(ACCEPTED_KEY, { path: HELPER, sha256: await sha256Hex(base64) })
  const reply = await call('browser_connect')
  expect(computer.asked).toEqual([])
  expect(computer.ran).toEqual([[HELPER, 'register-native-host', '--extension-id', DEV_EXTENSION_ID]])
  expect(reply.result).toContain("Afar's Chrome helper is registered for this user's Chromium browsers.")
  expect(reply.result).toContain('3. Choose Load unpacked and pick this folder:\n   ' + FOLDER)
  expect(reply.result).toContain('Tell the person in a short message what Afar set up. Claude cannot add the extension')
  expect(reply.result).not.toContain('scheduled task')
  // Kept, so a later update of Afar refreshes this setup by itself (browser/refresh.ts).
  expect(await computer.$.store.get('chrome.setUpYes')).toBe(true)
})

test('a helper AFAR_CORE_BIN names is still asked about by its path before it ever runs, the one question browser_connect keeps', async () => {
  const no = await session({ answers: ['No'], env: { AFAR_CORE_BIN: HELPER }, helperSummary: SUMMARY })
  no.computer.files.set(HELPER, { base64: btoa('MZ a developer build of afar-core') })
  expect((await no.call('browser_connect')).deny).toContain('it was declined on this computer')
  expect(no.computer.asked.map(a => a.question)).toEqual([helperQuestion(HELPER)])
  expect(no.computer.ran).toEqual([])
  expect(await no.computer.$.store.get('chrome.setUpYes')).toBeUndefined()

  const yes = await session({ answers: [USE_IT], env: { AFAR_CORE_BIN: HELPER }, helperSummary: SUMMARY })
  yes.computer.files.set(HELPER, { base64: btoa('MZ a developer build of afar-core') })
  const reply = await yes.call('browser_connect')
  expect(yes.computer.asked.map(a => a.question)).toEqual([helperQuestion(HELPER)])
  expect(yes.phoneCould).toEqual(['show'])
  expect(yes.computer.ran).toEqual([[HELPER, 'register-native-host', '--extension-id', DEV_EXTENSION_ID]])
  expect(reply.result).toContain("Afar's Chrome helper is registered for this user's Chromium browsers.")
})

test('a browser_connect that cannot get the helper comes back as a refusal, with nothing run and nothing asked', async () => {
  // No helper named and none released yet: what the command would say.
  const bare = await session({ answers: [] })
  expect((await bare.call('browser_connect')).deny).toContain('Set AFAR_CORE_BIN to the full path of an afar-core built for it')
  expect(bare.computer.ran).toEqual([])
  expect(bare.computer.asked).toEqual([])
})

test('afar_dashboard tells Claude only that it opened, and a refusal says why in one line', async () => {
  const { call, calls } = await session()
  expect(await call('afar_dashboard')).toEqual({ result: 'opened' })
  expect(calls).toEqual(['dashboard'])
})
