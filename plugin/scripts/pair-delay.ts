// Pairing's scan to code step, timed (run by pair-delay.mjs): a relay on
// 127.0.0.1 (afar-core relay serve), the mod's real mirror sessions and Pair
// tab code (pair-delay-process.ts) in one or two "processes" on the fake
// engine (fake-engine.ts) sharing one store, and a phone that says hello as
// the app does. Measures, per pairing, the phone's hello answered by the relay
// (the phone shows its code then) to the pane's code field. `here`: the relay
// runs on this computer, published at an address of its own (as through
// Funnel) and read on loopback; `elsewhere`: a relay elsewhere, polled by HTTP.
// Layouts: `same`, the Pair tab in the hub's session; `other`, in another
// session; `idle`, in another session with both idle for over 10 minutes;
// `closed`, as idle, then the hub's session ends and lets go of the room;
// `gone`, as idle, then the hub's process stops answering without letting go
// (a terminal killed, a process stopped or stalled). Both last one run: the
// pane's session holds the room after it.
// `ask` instead of `pair`: a paired phone's message (a new-session ask, a
// prompt, a decision all travel alike) from its sending to the first read of
// the computer that brings it, in the same layouts.
// Exits 1 when a code field, or a pickup, took longer than BOUND_MS.
import { pathToFileURL } from 'node:url'
import { createIdentity } from '../src/identity/index'
import { derivePairing, exportPublicKey, generateKeyPair, seal, sealWithTicket } from '../src/vendor/deps.js'
import type { PairView } from '../types'
import { ELSEWHERE, fakeEngine, makeRoom, pairPhone, sleep, startRelay } from './fake-engine'

const [helperBin, relayKind = 'here', layout = 'other', runsArg = '5', what = 'pair'] = process.argv.slice(2)
const processes = (process.env.AFAR_PAIR_PROCESSES ?? '').split(';').filter(Boolean)
if (!helperBin || !['here', 'elsewhere'].includes(relayKind) || !['same', 'other', 'idle', 'closed', 'gone'].includes(layout) ||
    processes.length < 2 || !['pair', 'ask'].includes(what)) {
  throw new Error('usage: node scripts/pair-delay.mjs <afar-core> here|elsewhere same|other|idle|closed|gone [runs] [pair|ask]')
}
const BOUND_MS = 1000
const RUNS = Number(runsArg)

type Computer = ReturnType<typeof import('./pair-delay-process').computerProcess>
const load = async (path: string) => (await import(pathToFileURL(path).href)).computerProcess as typeof import('./pair-delay-process').computerProcess

const relay = await startRelay(helperBin)
const hubEngine = fakeEngine({ local: relay.local })
const paneEngine = fakeEngine({ local: relay.local })
/** Each phone message by its ciphertext, resolved when a read of either process first brings it. */
const pickups = new Map<string, () => void>()
for (const engine of [hubEngine, paneEngine]) {
  const fetch0 = engine.$.http.fetch
  engine.$.http.fetch = async (url: string, init: any) => {
    const answer = await fetch0(url, init)
    // A read the hub began before it ended or stopped brings nothing to anyone.
    const isHeard = engine !== hubEngine || !isHubOut
    if (isHeard && url.includes('/poll')) for (const [ct, picked] of pickups) if (answer.text.includes(ct)) picked()
    return answer
  }
}
// Two processes, one store: as every Claude Code process of the computer shares the plugin's.
paneEngine.$.store = hubEngine.$.store
const $ = hubEngine.$
/** Set when the hub's process stops answering: its timers, requests and store calls then never come back. */
let isGone = false
/** Set once the hub's session ended or stopped. */
let isHubOut = false
const never = () => new Promise<never>(() => {})
const answering = <F extends (...args: any[]) => any>(call: F) => ((...args: any[]) => isGone ? never() : call(...args)) as F
const hubStore = paneEngine.$.store
const hub$ = { ...hubEngine.$,
  store: Object.fromEntries(Object.entries(hubStore).map(([name, call]) => [name, answering((call as any).bind(hubStore))])),
  http: { ...hubEngine.$.http, fetch: answering(hubEngine.$.http.fetch) },
  clock: { ...hubEngine.$.clock,
    after: (ms: number, fn: () => void) => hubEngine.$.clock.after(ms, () => { if (!isGone) fn() }),
    every: (ms: number, fn: () => void) => hubEngine.$.clock.every(ms, () => { if (!isGone) fn() }) } }
if (relayKind === 'here') await $.store.set('relay.here', { base: ELSEWHERE, port: Number(new URL(relay.local).port) })
const identity = createIdentity($)
const room = await makeRoom($, relay.local, relay.data, ELSEWHERE)
// A phone paired before, as on the owner's computer: the hub reads the room all along.
const before = await pairPhone(identity, relay.local, ELSEWHERE, room, 'phone-before', Date.now() - 120_000)

const isIdle = layout === 'idle' || layout === 'closed' || layout === 'gone'
const status = isIdle ? 'idle' : 'working'
const hub: Computer = (await load(processes[0]!))(hub$, ELSEWHERE, 'session-hub', status)
await hub.start()
let pane = hub
if (layout !== 'same') {
  pane = (await load(processes[1]!))(paneEngine.$, ELSEWHERE, 'session-pane', status)
  await pane.start()
}
if (isIdle) {
  // Nothing done in either session for 11 minutes: the hub keeps its slowest pace.
  const rows = (await $.store.get('mirror.sessions')) as { activity: number }[]
  await $.store.set('mirror.sessions', rows.map(row => ({ ...row, activity: Date.now() - 11 * 60_000 })))
}
// The hub settles at its pace: held polls on loopback, short polls elsewhere.
await sleep(3000)
if (layout === 'gone') isGone = true
if (layout === 'closed') await hub.close()
isHubOut = layout === 'gone' || layout === 'closed'

/** The phone's side: hello as the app sends it, then the code it shows, then the welcome read. */
async function phoneScans(url: string) {
  const fragment = new URLSearchParams(url.split('#')[1])
  const ticket = { ticketId: fragment.get('ticketId')!, secret: fragment.get('secret')! }
  const keys = await generateKeyPair()
  const devicePublicKey = await exportPublicKey(keys.publicKey)
  const sealed = await sealWithTicket(ticket, { v: 1, kind: 'hello', devicePublicKey, label: 'iPhone' })
  const answer = await fetch(relay.local + '/v1/tickets/' + ticket.ticketId + '/hello', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sealed }) })
  if (answer.status !== 201) throw new Error('hello refused: ' + answer.status)
  const saidAt = Date.now()
  const machinePublicKey = fragment.get('mk')!
  const { confirmCode } = await derivePairing({ role: 'device', ownPrivateKey: keys.privateKey, ownPublicKey: devicePublicKey,
    peerPublicKey: machinePublicKey, ticketId: ticket.ticketId, ticketSecret: ticket.secret })
  return { saidAt, confirmCode, readWelcome: () => fetch(relay.local + '/v1/tickets/' + ticket.ticketId + '/reply?wait=10') }
}

/** The paired phone's message over HTTP, as the app sends one with no socket open: how long from sending it to its first read. */
let seq = 0
async function phoneAsks() {
  const envelope = await seal({ key: before.key, room: room.room, from: before.deviceId, to: 'computer', seq: ++seq,
    payload: { v: 1, type: 'ping' } })
  const ct = (envelope as { ct: string }).ct
  const read = new Promise<number>(resolve => pickups.set(ct, () => resolve(Date.now())))
  const sentAt = Date.now()
  const answer = await fetch(relay.local + '/v1/rooms/' + room.room + '/send', { method: 'POST', body: JSON.stringify(envelope),
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + before.token, 'x-afar-id': before.deviceId } })
  if (!answer.ok) throw new Error('send refused: ' + answer.status)
  return (await Promise.race([read, sleep(240_000).then(() => Infinity)])) - sentAt
}

const delays: number[] = []
try {
  for (let run = 0; run < RUNS && what === 'ask'; run++) {
    await sleep(1000 + Math.random() * 3000)
    delays.push(await phoneAsks())
    console.error(`ask ${run + 1}: read ${delays.at(-1)} ms after it was sent`)
  }
  for (let run = 0; run < RUNS && what === 'pair'; run++) {
    let scan: (url: string) => void = () => {}
    let code: () => void = () => {}
    let done: () => void = () => {}
    const scanned = new Promise<string>(resolve => { scan = resolve })
    const coded = new Promise<number>(resolve => { code = () => resolve(Date.now()) })
    const paired = new Promise<void>(resolve => { done = resolve })
    const pairing = pane.pair((view: PairView) => {
      if (view.step === 'scan') scan(view.url)
      if (view.step === 'code') code()
      if (view.step === 'done' || view.step === 'failed') done()
    })
    const url = await scanned
    // The person lifts the phone and scans: a while after the QR shows.
    await sleep(1000 + Math.random() * 3000)
    const phone = await phoneScans(url)
    const shownAt = await Promise.race([coded, sleep(240_000).then(() => Infinity)])
    delays.push(shownAt - phone.saidAt)
    console.error(`pairing ${run + 1}: code field ${shownAt - phone.saidAt} ms after the hello`)
    if (shownAt === Infinity) { await pairing.cancel(); continue }
    await pairing.submit(phone.confirmCode)
    await (await phone.readWelcome()).text()
    await paired
  }
} finally {
  if (!isGone && layout !== 'closed') await hub.close().catch(() => {})
  if (pane !== hub) await pane.close().catch(() => {})
  relay.child.kill()
}
const sorted = [...delays].sort((a, b) => a - b)
const result = { what, relay: relayKind, layout, runs: delays.length, medianMs: sorted[Math.floor(sorted.length / 2)], maxMs: sorted.at(-1),
  boundMs: BOUND_MS, delaysMs: delays }
console.log(JSON.stringify(result))
process.exit(sorted.at(-1)! > BOUND_MS ? 1 : 0)
