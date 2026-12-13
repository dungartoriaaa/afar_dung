import { expect, test } from 'claude-code/testing'
import { loadConfig, saveRelay } from '../src/config'
import {
  asksFirst, backToWays, clearEndedSetup, confirmWay, reopenFirstChoice, endFirst, envRelayLine, firstChoice, firstStep, pickWay, quickStart,
  typeAddress, type FirstDeps,
} from '../src/own-relay/first'
import { CHOICES, firstWays, relayFlow, WHERE_QUESTION, waysFor, type FlowDeps, type Said } from '../src/own-relay/flow'
import type { FirstView } from '../types'
import { deviceKeyCache } from '../src/bridge/device-keys'
import { servePhoneCards, type PhoneMay } from '../src/mirror/asks'
import { computer, info, own, reply, sent, shared } from './own-relay-fakes'

// The Pair tab's question before the first QR (own-relay/first.ts): when it
// is asked, its ways and their order, and what each press does.

type Computer = Awaited<ReturnType<typeof computer>>

/**
 * The question as register.tsx holds it: its step, the QR made (with the relay it was made on), the Relay row's
 * setup with the signal it was given, and how often the row was freed of a setup left.
 */
function question(c: Computer, start: FirstView = { step: 'choose', ways: firstWays({ docker: false }) }) {
  let now = start
  const made: Promise<string>[] = []
  const lines: string[] = []
  const signals: AbortSignal[] = []
  const freed: AbortSignal[] = []
  const deps: FirstDeps = {
    take: async edit => {
      const next = edit(now)
      if (!next) return undefined
      const was = now
      now = next
      return was
    },
    pair: () => { made.push(loadConfig(c.$).then(config => config.relayUrl)) },
    setUp: (run, signal) => {
      signals.push(signal)
      return run({ identity: c.identity, log: line => lines.push(line), signal })
    },
    free: async signal => { freed.push(signal) },
  }
  return { deps, lines, signals, freed, view: () => now, pairedOn: () => Promise.all(made) }
}

/** A promise the test settles when it likes. */
function later<T = void>() {
  let settle!: (value: T) => void
  const promise = new Promise<T>(resolve => { settle = resolve })
  return { promise, settle }
}

/** Lets every step already able to run, run. */
const settle = async () => { for (let i = 0; i < 50; i++) await Promise.resolve() }

test('the question is asked only where no phone was ever paired, no relay was chosen and AFAR_RELAY_URL is not set', async () => {
  const fresh = await computer()
  expect(await asksFirst(fresh.$)).toBe(true)
  expect(await asksFirst((await computer({ env: { AFAR_RELAY_URL: own } })).$)).toBe(false)
  // The quick start chosen: nothing is saved as the relay, but the choice is kept.
  const quick = await computer()
  await saveRelay(quick.$, shared)
  expect(await quick.$.store.get('relay.url')).toBeUndefined()
  expect(await asksFirst(quick.$)).toBe(false)
  // A relay of one's own saved before the choice was kept on its own.
  const before = await computer()
  await before.$.store.set('relay.url', own)
  expect(await asksFirst(before.$)).toBe(false)
  // A phone paired once and removed since: still a computer that paired.
  const removed = await computer()
  await removed.phone('iphone')
  await removed.identity.removeDevice('iphone')
  expect(await removed.identity.devices()).toEqual([])
  expect(await asksFirst(removed.$)).toBe(false)
})

test('/afar asks again before the first pairing after a quick start, but never once a phone paired, for a relay of their own or one AFAR_RELAY_URL names', async () => {
  const quick = await computer()
  await saveRelay(quick.$, shared)
  expect(await asksFirst(quick.$)).toBe(false)
  await reopenFirstChoice(quick.$)
  expect(await asksFirst(quick.$)).toBe(true)
  const mine = await computer()
  await saveRelay(mine.$, own)
  await reopenFirstChoice(mine.$)
  expect(await asksFirst(mine.$)).toBe(false)
  const paired = await computer()
  await saveRelay(paired.$, shared)
  await paired.phone('iphone')
  await paired.identity.removeDevice('iphone')
  await reopenFirstChoice(paired.$)
  expect(await asksFirst(paired.$)).toBe(false)
  const named = await computer({ env: { AFAR_RELAY_URL: own } })
  await saveRelay(named.$, shared)
  await reopenFirstChoice(named.$)
  expect(await asksFirst(named.$)).toBe(false)
})

test("the ways are the person's own relays first, the relay here where it can work, else their Cloudflare relay; the shared relay last; Docker only when it answers", async () => {
  expect(firstWays({ docker: false })).toEqual([CHOICES.cloudflare, CHOICES.home, CHOICES.address, CHOICES.keep])
  expect(firstWays({ docker: true })).toEqual([CHOICES.cloudflare, CHOICES.home, CHOICES.here, CHOICES.address, CHOICES.keep])
  expect(firstWays({ docker: false }, 'ready')).toEqual([CHOICES.home, CHOICES.cloudflare, CHOICES.address, CHOICES.keep])
  expect(firstWays({ docker: true }, 'ready')).toEqual([CHOICES.home, CHOICES.here, CHOICES.cloudflare, CHOICES.address, CHOICES.keep])
  // No afar-core to run it: the relay here is no way at all, never a press that ends in a dead end.
  expect(firstWays({ docker: false }, 'no-helper')).toEqual([CHOICES.cloudflare, CHOICES.address, CHOICES.keep])
  for (const docker of [false, true]) {
    for (const home of ['ready', 'needs-app'] as const) {
      const ways = firstWays({ docker }, home)
      expect(ways.at(-1)).toBe(CHOICES.keep)
      expect(ways.filter(way => way !== CHOICES.keep).sort()).toEqual(waysFor({ docker }).filter(way => way !== CHOICES.server).sort())
    }
  }
  const CORE = { AFAR_CORE_BIN: '/opt/afar/afar-core' }
  const withDocker = await computer({ env: CORE, run: argv => argv[0] === 'docker' ? { exitCode: 0, stdout: '27.0.1\n', stderr: '' } : undefined })
  expect(await firstChoice(withDocker.$)).toEqual({ step: 'choose', ways: firstWays({ docker: true }) })
  // The pane waits on Docker for a few seconds at most.
  expect(withDocker.ran[0]).toMatchObject({ argv: ['docker', 'version', '--format', '{{.Server.Version}}'], timeoutMs: 3000 })
  expect(await firstChoice((await computer({ env: CORE })).$)).toEqual({ step: 'choose', ways: firstWays({ docker: false }) })
})

test('the relay on this computer is recommended only where it can work: afar-core, and the Tailscale app or the built-in node', async () => {
  const CORE = { AFAR_CORE_BIN: '/opt/afar/afar-core' }
  const signedOut = (argv: readonly string[]) => argv[1] === 'status' ? { exitCode: 0, stdout: JSON.stringify({ BackendState: 'NeedsLogin' }), stderr: '' } : undefined
  const app = await computer({ env: CORE, run: signedOut })
  expect(await firstChoice(app.$)).toEqual({ step: 'choose', ways: firstWays({ docker: false }, 'ready') })
  // The pane waits on Tailscale's answer for a few seconds at most.
  expect(app.ran.find(run => run.argv[1] === 'status')).toMatchObject({ argv: ['tailscale', 'status', '--json'], timeoutMs: 3000 })
  // No Tailscale app, but the built-in node can be had: one sign-in link, nothing to install.
  const builtIn = await computer({ env: { ...CORE, AFAR_NET_BIN: '/opt/afar/afar-net' } })
  expect(await firstChoice(builtIn.$)).toEqual({ step: 'choose', ways: firstWays({ docker: false }, 'ready') })
  // A missing command that ends with 1, as under Claude Desktop on Windows, is no Tailscale app: installing it is the one step left.
  const missing = await computer({ env: CORE, run: argv => argv[1] === 'status' ? { exitCode: 1, stdout: '', stderr: '' } : undefined })
  expect(await firstChoice(missing.$)).toEqual({ step: 'choose', ways: firstWays({ docker: false }) })
  // The app, but no afar-core to run the relay in this release: their own Cloudflare relay comes first, the relay here is not offered.
  const noHelper = await computer({ run: signedOut })
  expect(await firstChoice(noHelper.$)).toEqual({ step: 'choose', ways: [CHOICES.cloudflare, CHOICES.address, CHOICES.keep] })
})

test('the quick start keeps the shared relay as the choice and makes the QR there at once, for one press only', async () => {
  const c = await computer()
  const q = question(c)
  await pickWay(c.$, CHOICES.keep, q.deps)
  await pickWay(c.$, CHOICES.keep, q.deps)
  expect(q.view()).toEqual({ step: 'none' })
  expect(await q.pairedOn()).toEqual([shared])
  expect(await asksFirst(c.$)).toBe(false)
  expect(c.asked).toEqual([])
  // A relay chosen meanwhile in another terminal stays: the QR is made there, and nothing is saved over it.
  const elsewhere = await computer()
  await saveRelay(elsewhere.$, own)
  const e = question(elsewhere)
  await quickStart(elsewhere.$, e.deps)
  expect(await e.pairedOn()).toEqual([own])
  expect(await elsewhere.$.store.get('relay.url')).toBe(own)
})

test("a server's address typed in the pane moves this computer there and makes the QR on it, with no question asked", async () => {
  const c = await computer()
  const q = question(c)
  await typeAddress(q.deps)
  expect(q.view()).toEqual({ step: 'address', ways: firstWays({ docker: false }) })
  await pickWay(c.$, own, q.deps)
  expect(q.view()).toEqual({ step: 'none' })
  expect(await q.pairedOn()).toEqual([own])
  expect(c.asked).toEqual([])
  expect(c.requests.some(r => r.url === own + '/v1/info')).toBe(true)
  expect(q.lines).toEqual([`Afar now uses ${own}. Scan the QR code in the Afar pane to pair your phone (/afar opens it).`])
  expect(await asksFirst(c.$)).toBe(false)
})

test('a way that stops says why and offers the quick start, which then pairs on the shared relay', async () => {
  const c = await computer({ answers: ['Yes, run it'], env: { HOME: '/home/someone' }, run: argv => {
    if (argv[1] === 'version') return { exitCode: 0, stdout: '27.0.1', stderr: '' }
    if (argv[1] === 'run') return { exitCode: 125, stdout: '', stderr: 'Error response from daemon: manifest unknown' }
    if (argv[0] === 'sh' || argv[0] === 'chmod') return { exitCode: 0, stdout: '', stderr: '' }
    return undefined
  } })
  const ways = firstWays({ docker: true })
  const q = question(c, { step: 'choose', ways })
  await pickWay(c.$, CHOICES.here, q.deps)
  // The pane's pick answered the first question: the Docker step asks its own yes, and nothing else.
  expect(c.asked.map(a => a.question)).toEqual(['Afar starts the relay in Docker here. Go ahead?'])
  expect(q.view()).toMatchObject({ step: 'failed', ways, way: CHOICES.here, text: expect.stringContaining('is not published yet') })
  expect(await asksFirst(c.$)).toBe(true)
  await quickStart(c.$, q.deps)
  expect(q.view()).toEqual({ step: 'none' })
  expect(await q.pairedOn()).toEqual([shared])

  const down = await computer()
  down.serve(async url => url.origin === own ? reply({ error: 'not-found' }, 404) : undefined)
  const d = question(down, { step: 'address', ways })
  await pickWay(down.$, own, d.deps)
  expect(d.view()).toMatchObject({ step: 'failed', way: own, text: expect.stringContaining('No Afar relay answers') })
  await backToWays(d.deps)
  expect(d.view()).toEqual({ step: 'choose', ways })
  expect(await d.pairedOn()).toEqual([])
})

test('saying no to a way goes back to the ways and changes nothing', async () => {
  const c = await computer({ answers: ['No'] })
  const q = question(c)
  await pickWay(c.$, CHOICES.cloudflare, q.deps)
  expect(c.asked).toHaveLength(1)
  expect(c.asked[0]!.question).toContain('Afar puts a relay on your free Cloudflare account')
  expect(c.asked[0]!.question).not.toBe(WHERE_QUESTION)
  expect(q.view()).toEqual({ step: 'choose', ways: firstWays({ docker: false }) })
  expect(await q.pairedOn()).toEqual([])
  expect(await asksFirst(c.$)).toBe(true)
})

test('another way pressed while one is set up is ignored, and a relay chosen elsewhere ends the question with one QR', async () => {
  const c = await computer()
  const q = question(c, { step: 'working', ways: firstWays({ docker: false }), way: CHOICES.home })
  await pickWay(c.$, CHOICES.cloudflare, q.deps)
  await typeAddress(q.deps)
  expect(q.view().step).toBe('working')
  expect(c.asked).toEqual([])
  await endFirst(q.deps)
  await endFirst(q.deps)
  expect(q.view()).toEqual({ step: 'none' })
  expect(await q.pairedOn()).toHaveLength(1)
})

test('the quick start leaves a setup under way at once: the QR is made on the shared relay, and what the setup finds later moves nothing', async () => {
  // A server's address that takes its time to answer, as a sign-in left in the browser does.
  const c = await computer()
  const answer = later()
  c.serve(async url => (url.origin === own && url.pathname === '/v1/info' ? (await answer.promise, info()) : undefined))
  const q = question(c, { step: 'address', ways: firstWays({ docker: false }) })
  const picking = pickWay(c.$, own, q.deps)
  await settle()
  expect(q.view().step).toBe('working')
  await quickStart(c.$, q.deps)
  expect(q.view()).toEqual({ step: 'none' })
  expect(await q.pairedOn()).toEqual([shared])
  expect(q.signals[0]!.aborted).toBe(true)
  expect(q.freed).toEqual([q.signals[0]])
  // The phone pairs from that QR, then the relay answers after all: the setup ends having changed nothing.
  await c.phone('iphone')
  answer.settle()
  await picking
  expect(q.view()).toEqual({ step: 'none' })
  expect((await loadConfig(c.$)).relayUrl).toBe(shared)
  expect(await c.$.store.get('relay.url')).toBeUndefined()
  expect(c.requests.some(r => r.url.startsWith(own) && r.url !== own + '/v1/info')).toBe(false)
  expect(sent(c.requests)).toEqual([])
  expect(await asksFirst(c.$)).toBe(false)
  expect(await q.pairedOn()).toEqual([shared])
})

test('choosing another way leaves the setup under way, and an answer it still gets in Claude Code\'s dialog starts nothing', async () => {
  const c = await computer()
  const dialog = later<string>()
  Object.assign(c.$.ui, { ask: () => dialog.promise })
  const q = question(c)
  const picking = pickWay(c.$, CHOICES.cloudflare, q.deps)
  await settle()
  expect(q.view()).toMatchObject({ step: 'working', way: CHOICES.cloudflare })
  await backToWays(q.deps)
  expect(q.view()).toEqual({ step: 'choose', ways: firstWays({ docker: false }) })
  expect(q.freed).toEqual([q.signals[0]])
  // The dialog cannot be taken back; a yes given there afterwards looks for no Node and deploys nothing.
  const looked = c.ran.length
  dialog.settle('Yes, set it up')
  await picking
  expect(c.ran.slice(looked)).toEqual([])
  expect(q.view()).toEqual({ step: 'choose', ways: firstWays({ docker: false }) })
  expect(await q.pairedOn()).toEqual([])
  expect(await asksFirst(c.$)).toBe(true)
})

test('a step shown while Docker is asked stays: a way picked meanwhile is not put back to the ways', async () => {
  const c = await computer()
  const docker = later<object>()
  Object.assign(c.$.process, { run: () => docker.promise })
  const q = question(c, { step: 'none' })
  const setUp = later<Said>()
  q.deps.setUp = (_run, signal) => { q.signals.push(signal); return setUp.promise }
  // One /afar asks Docker while another already showed the ways, and a way is picked from them.
  const asking = firstStep(c.$, q.deps, { step: 'none' })
  await q.deps.take(() => ({ step: 'choose', ways: firstWays({ docker: false }) }))
  const picking = pickWay(c.$, CHOICES.home, q.deps)
  await settle()
  docker.settle({ exitCode: 0, stdout: '27.0.1\n', stderr: '' })
  expect(await asking).toMatchObject({ step: 'working', way: CHOICES.home })
  expect(q.view()).toMatchObject({ step: 'working', way: CHOICES.home })
  // A step under way that no setup here runs any more (a reload ended it) is asked again.
  setUp.settle({ text: 'Nothing changed.' })
  await picking
  const ended: FirstView = { step: 'working', ways: firstWays({ docker: false }), way: CHOICES.home }
  const fresh = await computer()
  const f = question(fresh, ended)
  // Back to the ways as this computer has them: no afar-core here, so without the relay on this computer.
  expect(await firstStep(fresh.$, f.deps, ended)).toEqual({ step: 'choose', ways: firstWays({ docker: false }, 'no-helper') })
  expect(f.view()).toEqual({ step: 'choose', ways: firstWays({ docker: false }, 'no-helper') })
})

test('at a load, a step left under way by a setup a reload ended goes back to the ways; one running here stays', async () => {
  const c = await computer()
  const ways = firstWays({ docker: false })
  const ended = question(c, { step: 'working', ways, way: CHOICES.cloudflare })
  await clearEndedSetup(ended.deps)
  expect(ended.view()).toEqual({ step: 'choose', ways })
  const q = question(c)
  const setUp = later<Said>()
  q.deps.setUp = () => setUp.promise
  const picking = pickWay(c.$, CHOICES.home, q.deps)
  await settle()
  await clearEndedSetup(q.deps)
  expect(q.view()).toMatchObject({ step: 'working', way: CHOICES.home })
  setUp.settle({ text: 'Nothing changed.' })
  await picking
  expect(q.view()).toEqual({ step: 'choose', ways })
})

test("keeping the shared relay in /afar relay's question is the choice too, so the pane does not ask again", async () => {
  const c = await computer({ answers: [CHOICES.keep] })
  const lines: string[] = []
  const flow: FlowDeps = { identity: c.identity, log: line => lines.push(line) }
  expect(await relayFlow(c.$, flow)).toEqual({ text: 'Afar keeps the shared relay.' })
  expect(await asksFirst(c.$)).toBe(false)
  expect(await c.$.store.get('relay.url')).toBeUndefined()
  expect(lines).toEqual(['Afar keeps the shared relay.'])
})

test('AFAR_RELAY_URL in use is named with the first QR instead of the question', async () => {
  expect(await envRelayLine((await computer({ env: { AFAR_RELAY_URL: own + '/' } })).$))
    .toBe(`It pairs on ${own}, the relay AFAR_RELAY_URL names.`)
  expect(await envRelayLine((await computer()).$)).toBeUndefined()
})

test('the relay here with a program AFAR_CORE_BIN names is named in the pane first; Go ahead sets it up with no dialog', async () => {
  const c = await computer({ env: { AFAR_CORE_BIN: '/opt/afar/afar-core' } })
  const q = question(c)
  await pickWay(c.$, CHOICES.home, q.deps)
  const view = q.view()
  expect(view).toMatchObject({ step: 'confirm', way: CHOICES.home, text: expect.stringContaining('/opt/afar/afar-core (AFAR_CORE_BIN)') })
  expect(q.signals).toHaveLength(0)
  // Another way, or the quick start, is still one press away.
  await backToWays(q.deps)
  expect(q.view().step).toBe('choose')
  await pickWay(c.$, CHOICES.home, q.deps)
  await confirmWay(c.$, q.deps)
  expect(q.signals).toHaveLength(1)
  expect(c.asked).toEqual([])
  // A second Go ahead starts nothing more.
  await confirmWay(c.$, q.deps)
  expect(q.signals).toHaveLength(1)
})

test('with every program pinned, the press on the relay here is the yes: no confirm step', async () => {
  const c = await computer()
  const q = question(c)
  await pickWay(c.$, CHOICES.home, q.deps)
  expect(q.view().step).not.toBe('confirm')
  expect(q.signals).toHaveLength(1)
})

test("the pane's Go ahead under a named program shows on the paired phones for the computer alone, and clears when the step ends", async () => {
  const shown: { question: string; phone: PhoneMay; signal: AbortSignal }[] = []
  servePhoneCards(() => ({ url: 'https://relay.example', keys: deviceKeyCache(), question: async (_dialog, asked, _onComputer, signal, phone) => {
    shown.push({ question: asked.question, phone, signal })
    return { [asked.question]: 'Go ahead' }
  } }))
  try {
    const c = await computer({ env: { AFAR_CORE_BIN: '/opt/afar/afar-core' } })
    const q = question(c)
    await pickWay(c.$, CHOICES.home, q.deps)
    expect(shown.map(s => [s.question.includes('AFAR_CORE_BIN'), s.phone])).toEqual([[true, 'show']])
    await settle()
    // A phone's answer to it starts nothing: the step still waits for the pane's Go ahead.
    expect(q.view().step).toBe('confirm')
    expect(q.signals).toHaveLength(0)
    await backToWays(q.deps)
    expect(shown[0]!.signal.aborted).toBe(true)
  } finally {
    servePhoneCards(undefined)
  }
})
