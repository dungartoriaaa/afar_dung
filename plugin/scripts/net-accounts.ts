// One Linux server, many ways in (run by net-accounts.mjs; docs/server.md):
// a company relay at a private http address (afar-core with an access key,
// as a team keeps one), and the relay on the server itself published by two
// Tailscale identities, each a stand-in afar-net (net/identities_test.go,
// TestFakeTailnetNode: afar-net's own runner, proxy, record and lock, with a
// fake node that "funnels" on a loopback port). The mod, on the fake engine
// (fake-engine.ts) with its real writer, transport, outbox and helper:
//
//   reads each identity with the real `afar-net status`, publishes each
//   (own-relay/net-accounts.ts): one room on the relay here made through its
//   loopback port, the first address a path, the second an alias of it;
//   pairs a phone on each way in (company, identity one, identity two) and
//   one more on the company relay before the identities came up;
//   streams a session and asks decisions that every phone answers.
//
// Then the company relay dies (its phones move to a ts.net address), and
// later identity one's node (its phone moves to identity two's address).
// Phones poll over HTTP and switch paths as web/src/remote/relay-paths.ts says.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { createIdentity } from '../src/identity/index'
import { relayLink } from '../src/mirror/link'
import { createTransport, permissionTransport } from '../src/mirror/transport'
import { placePhones } from '../src/own-relay/move'
import { publishIdentity, type PathHooks } from '../src/own-relay/net-accounts'
import { parseNetStatus, publicBase } from '../src/own-relay/net'
import { addedText, addPath, offerPaths, relayOfPath, relayPaths, removePath } from '../src/own-relay/paths'
import type { RelayPlan } from '../src/own-relay/service'
import { recordPing } from '../src/push/subscriptions'
import { open, seal, type Message } from '../src/vendor/deps.js'
import { nextPaths, onPath, pathsOf, SWITCH_AFTER_MS, withPath, type RelayPath } from '../../web/src/remote/relay-paths'
import type { PairedComputer } from '../../web/src/remote/device-store'
import { fakeEngine, makeRoom, pairPhone, sleep } from './fake-engine'

const [helperBin, netBin, fakeNodeBin, secondsArg = '30'] = process.argv.slice(2)
if (!helperBin || !netBin || !fakeNodeBin) {
  throw new Error('usage: node scripts/net-accounts.mjs <afar-core> <afar-net> <afar-net test binary (go test -c)> [seconds]')
}
const SECONDS = Number(secondsArg)
const APP = 'http://127.0.0.1:5174'
const COMPANY = 'http://10.0.0.5:8788'
const ONE = 'https://afar.tail-one.ts.net'
const TWO = 'https://work.tail-two.ts.net'
const KEY = 'team-key-' + randomBytes(8).toString('hex')
const now = () => performance.now()
const children: ChildProcess[] = []

/** A relay on 127.0.0.1 with its data in `data`; RELAY_ACCESS_KEY when `key`. */
async function relay(data: string, key?: string) {
  mkdirSync(data, { recursive: true })
  const child = spawn(helperBin!, ['relay', 'serve', '--port', '0', '--data', data, '--allow-origin', APP],
    { env: { ...process.env, ...(key && { RELAY_ACCESS_KEY: key }) } })
  children.push(child)
  const port: number = await new Promise(resolve => createInterface({ input: child.stdout! }).on('line', line => {
    try { const e = JSON.parse(line); if (e.type === 'ready') resolve(e.port) } catch { /* Another line. */ }
  }))
  return { child, data, local: `http://127.0.0.1:${port}` }
}

/** A free loopback port, for a stand-in node's "Funnel". */
async function freePort(): Promise<number> {
  const { createServer } = await import('node:net')
  return new Promise(resolve => { const s = createServer().listen(0, '127.0.0.1', () => { const p = (s.address() as any).port; s.close(() => resolve(p)) }) })
}

/** One Tailscale identity: the stand-in afar-net on its own state folder, publishing the relay here at `domain`. */
async function identity(folder: string, state: string, domain: string, relayHere: string) {
  const port = await freePort()
  const child = spawn(fakeNodeBin!, ['-test.run', '^TestFakeTailnetNode$', '-test.timeout', '0'], { env: { ...process.env,
    AFAR_NET_FAKE_LISTEN: `127.0.0.1:${port}`, AFAR_NET_FAKE_DOMAIN: domain, AFAR_NET_FAKE_RELAY: relayHere.replace('http://', ''),
    AFAR_NET_FAKE_STATE: join(folder, state) } })
  children.push(child)
  return { child, local: `http://127.0.0.1:${port}`, state: join(folder, state) }
}

/** Runs `make` with the team's access key on every request to the company relay, as a room made there carries it. */
async function withKey<T>(make: () => Promise<T>): Promise<T> {
  const plain = globalThis.fetch
  globalThis.fetch = ((input: any, init: any = {}) => String(input).startsWith(company.local + '/v1/rooms') && init.method === 'POST'
    ? plain(input, { ...init, headers: { ...init.headers, authorization: 'Bearer ' + KEY } }) : plain(input, init)) as typeof fetch
  try { return await make() } finally { globalThis.fetch = plain }
}

/** What the real `afar-net status` says of a state folder. */
function status(state: string) {
  return parseNetStatus(spawnSync(netBin!, ['status', '--state', state], { encoding: 'utf8' }).stdout)
}

// The relays and the identities: the server's relay folder holds the relay's data and each identity's state, as setup lays it out.
const folder = mkdtempSync(join(tmpdir(), 'afar-net-accounts-'))
const company = await relay(join(folder, 'company-data'), KEY)
const here = await relay(join(folder, 'data'))
const one = await identity(folder, 'net', 'afar.tail-one.ts.net', here.local)
const two = await identity(folder, 'net-work', 'work.tail-two.ts.net', here.local)
const local: Record<string, string> = { [COMPANY]: company.local, [ONE]: one.local, [TWO]: two.local }
for (let i = 0; i < 100 && !(publicBase(status(one.state)) && publicBase(status(two.state))); i++) await sleep(100)
const statuses = [status(one.state), status(two.state)]

const { $, store } = fakeEngine({ local: company.local, helperBin, children, relays: local })
const env: Record<string, string> = { AFAR_RELAY_URL: COMPANY, AFAR_RELAY_KEY: KEY, AFAR_APP_ORIGIN: APP, HOME: folder }
const engineEnv = $.env.get
$.env.get = async (name: string) => env[name] ?? engineEnv(name)
$.fs.read = async (path: string) => readFileSync(path, 'utf8')
// The helper by its path, accepted as the person accepts it in the pane (browser/helper-trust.ts).
await $.store.set('chrome.helperAccepted', { path: helperBin })
const id = createIdentity($)

// The server's room on the company relay, made with the team's access key: stage's afar-core makes rooms only for a
// program on its own computer (team mode is on feat/team-relay), so it is made here, where the mod finds it.
const keyed = await fetch(company.local + '/v1/rooms', { method: 'POST', headers: { authorization: 'Bearer ' + KEY } }).then(r => r.status)
const room = await withKey(() => makeRoom($, company.local, company.data, COMPANY))
// Phone 4 pairs on the company relay before the server publishes anything.
const p4 = await pairPhone(id, company.local, COMPANY, room, 'phone-4-company-first')
await placePhones($, [p4.deviceId], COMPANY)

// Each identity's address reaches this server's one room on the relay here, then becomes a path (net-accounts.ts).
const plan: RelayPlan = { os: 'linux', folder, separator: '/', home: folder, helper: '', port: Number(new URL(here.local).port), origin: APP }
const hooks: PathHooks = {
  add: async (url, same) => addedText(url, await addPath($, id, COMPANY, url, same ? { same } : {})),
  remove: url => removePath($, id, COMPANY, url),
}
const published = [await publishIdentity($, plan, here.local, publicBase(statuses[0])!, hooks),
  await publishIdentity($, plan, here.local, publicBase(statuses[1])!, hooks)]

type Pairing = Awaited<ReturnType<typeof pairPhone>>
/** A phone paired on `on`, one of this server's ways in, as a pairing link there leaves it (register.tsx, pairingDeps). */
async function pairOn(name: string, on: string): Promise<Pairing> {
  const relayHere = relayOfPath(await relayPaths($), on)
  const p = await pairPhone(id, on === COMPANY ? company.local : here.local, on, on === COMPANY ? room : { ...room, computerToken: Buffer.from(
    (store.get('relay.room.' + relayHere)!.value as { token: string }).token, 'base64url') }, name)
  await placePhones($, [p.deviceId], relayHere)
  await offerPaths($, id, COMPANY, [p.deviceId], on)
  return p
}
const p1 = await pairOn('phone-1-company', COMPANY)
const p2 = await pairOn('phone-2-tailnet-one', ONE)
const p3 = await pairOn('phone-3-tailnet-two', TWO)

/** One phone, polling the relay it is on and switching paths as the app does (relay-paths.ts). */
function phone(p: Pairing, on: string) {
  let paired = { room: room.room, relay: on, deviceId: p.deviceId, deviceToken: p.token, computer: 'server' } as unknown as PairedComputer
  const received: string[] = []
  const seqs = new Set<number>()
  const requested = new Set<string>()
  const resolved = new Set<string>()
  const state = { switches: [] as { to: string; at: number }[], stopped: false, downSince: 0, polls: 0 }
  let seq = Math.floor(Date.now() / 60_000) * 2 ** 20
  const after = new Map<string, number>()
  const wire = (url: string) => local[url] ?? url
  const auth = () => ({ authorization: 'Bearer ' + paired.deviceToken, 'x-afar-id': p.deviceId, 'content-type': 'application/json' })
  async function say(payload: unknown) {
    const envelope = await seal({ key: p.key, room: room.room, from: p.deviceId, to: 'computer', seq: ++seq, payload: payload as Message })
    await fetch(`${wire(paired.relay)}/v1/rooms/${room.room}/send`, { method: 'POST', headers: auth(), body: JSON.stringify(envelope),
      signal: AbortSignal.timeout(5_000) }).catch(() => undefined)
  }
  async function handle(envelope: any) {
    if (seqs.has(envelope.seq)) return
    const m = await open({ key: p.key, envelope, expectedFrom: 'computer', self: p.deviceId }).catch(() => undefined) as any
    if (!m) return
    seqs.add(envelope.seq)
    if (m.type === 'relay.path') {
      // An alias carries the token of the address it names (docs/relay-paths.md).
      const token = m.sameAs ? pathsOf(paired).find(path => path.relay === m.sameAs)?.deviceToken : m.deviceToken
      if (token) paired = { ...withPath(paired, { relay: m.relay, deviceToken: token }), relay: paired.relay, deviceToken: paired.deviceToken }
    }
    if (m.type === 'turn.delta' && m.text) received.push(envelope.seq + ':' + m.text)
    if (m.type === 'decision.resolved') resolved.add(m.decisionId)
    if (m.type === 'decision.request') {
      requested.add(m.decisionId)
      await sleep(50 + Math.random() * 150)
      if (!resolved.has(m.decisionId)) await say({ v: 1, type: 'decision.answer', sessionId: m.sessionId, decisionId: m.decisionId, choiceIds: ['yes'] })
    }
  }
  async function failOver() {
    for (const path of nextPaths(paired, APP)) {
      if (!(await fetch(wire(path.relay) + '/v1/info', { signal: AbortSignal.timeout(2_000) }).then(r => r.ok, () => false))) continue
      state.switches.push({ to: path.relay, at: now() })
      paired = onPath(paired, path as RelayPath)
      await recordPing($, p.deviceId, p.ticketId)
      await say({ v: 1, type: 'ping' })
      return
    }
  }
  void (async () => {
    await say({ v: 1, type: 'ping' })
    while (!state.stopped) {
      const on = paired.relay
      try {
        const res = await fetch(`${wire(on)}/v1/rooms/${room.room}/poll?wait=1&after=${after.get(on) ?? 0}`, { headers: auth(),
          signal: AbortSignal.timeout(4_000) })
        if (!res.ok) throw new Error(String(res.status))
        const page = await res.json() as { messages?: { rseq: number; envelope?: unknown }[]; notices?: { rseq: number }[] }
        state.downSince = 0
        state.polls++
        for (const frame of [...(page.notices ?? []), ...(page.messages ?? [])]) {
          after.set(on, Math.max(after.get(on) ?? 0, frame.rseq))
          if ((frame as any).envelope) await handle((frame as any).envelope)
        }
      } catch {
        state.downSince ||= now()
        if (now() - state.downSince >= SWITCH_AFTER_MS && pathsOf(paired).length > 1) { state.downSince = 0; await failOver() }
        await sleep(500)
      }
    }
  })()
  return { p, received, requested, resolved, state, paired: () => paired, stop() { state.stopped = true } }
}
const phones = [phone(p1, COMPANY), phone(p2, ONE), phone(p3, TWO), phone(p4, COMPANY)]
const pinger = setInterval(() => { for (const x of phones) void recordPing($, x.p.deviceId, x.p.ticketId) }, 20_000)
for (const x of phones) await recordPing($, x.p.deviceId, x.p.ticketId)

// The session: a stream of text, and a decision every 2 s that the first phone to answer takes.
const transport = createTransport($, id, COMPANY)
const writer = relayLink({ now: Date.now, after: (ms: number, fn: () => void) => $.clock.after(ms, fn) }, () => true,
  batch => transport.send(batch), () => transport.textPace())
const permission = permissionTransport($, COMPANY, id, transport.keys)
const decisions = new Map<string, { by?: string }>()
const answeredBy = new Map<string, Set<string>>()
async function receive(deviceId: string, message: Message) {
  if (message.type !== 'decision.answer') return
  answeredBy.set(deviceId, (answeredBy.get(deviceId) ?? new Set()).add(message.decisionId))
  const decision = decisions.get(message.decisionId)
  if (!decision || decision.by) return
  decision.by = deviceId
  await permission.send({ v: 1, type: 'decision.resolved', sessionId: 's0', decisionId: message.decisionId, answeredBy: deviceId } as Message)
}
const isPending = () => [...decisions.values()].some(d => !d.by)
const ticker = setInterval(() => {
  void (async () => {
    await transport.pace(isPending() ? 1000 : 3000)
    await transport.poll('s0', isPending() ? 1000 : 3000, receive, undefined, false, isPending())
  })().catch(() => {})
}, 500)
await sleep(3000)

const started = now()
const events: Record<string, number> = {}
const phases = [
  setTimeout(() => { events.companyKilledS = (now() - started) / 1000; company.child.kill('SIGTERM') }, SECONDS * 350),
  setTimeout(() => { events.identityOneKilledS = (now() - started) / 1000; one.child.kill('SIGTERM') }, SECONDS * 650),
]
let decisionNo = 0
const decider = setInterval(() => {
  const decisionId = 'd' + decisionNo++
  decisions.set(decisionId, {})
  void permission.send({ v: 1, type: 'decision.request', sessionId: 's0', decisionId, kind: 'tool', text: 'Run ls',
    choices: [{ choiceId: 'yes', label: 'Yes' }, { choiceId: 'no', label: 'No' }] } as Message).catch(() => {})
}, 2000)
let text = ''
let block = 0
while (now() - started < SECONDS * 1000) {
  const piece = randomBytes(4).toString('hex')
  text += piece
  writer.link.paced({ v: 1, type: 'turn.delta', sessionId: 's0', rowId: 's0-block-' + block, text: piece } as any, 's0-turn')
  await sleep(100)
  if (text.length % 400 < 8) writer.link.endBlock('s0-block-' + block++)
}
writer.link.endTurn('s0-turn')
clearInterval(decider)
const whole = (x: (typeof phones)[number]) => x.received.map(r => [Number(r.split(':')[0]), r.split(':')[1]] as const)
  .sort((a, b) => a[0] - b[0]).map(r => r[1]).join('') === text
for (let i = 0; i < 100 && !phones.every(whole); i++) await sleep(100)
const late = [...decisions.keys()].slice(-3)
for (let i = 0; i < 100 && !phones.every(x => late.every(d => x.resolved.has(d))); i++) await sleep(100)

const routes = (store.get('relay.phones')?.value ?? {}) as Record<string, string>
const result = {
  seconds: SECONDS,
  companyRoomWithoutKey: keyed,
  identities: statuses.map(s => ({ state: s?.state, url: s?.url, running: s?.running })),
  published,
  paths: (store.get('relay.paths')?.value ?? []) as unknown,
  oneRoomForBothNames: (store.get('relay.room.' + ONE)?.value as any)?.room === room.room &&
    (store.get('relay.room.' + TWO)?.value as any)?.room === room.room,
  events,
  phones: phones.map(x => ({
    phone: x.p.deviceId, on: x.paired().relay, knows: pathsOf(x.paired()).map(path => path.relay), route: routes[x.p.deviceId],
    switches: x.state.switches.map(s => ({ to: s.to, atS: Math.round((s.at - started) / 100) / 10 })),
    wholeText: whole(x),
    decisionsAnswered: answeredBy.get(x.p.deviceId)?.size ?? 0,
    lastDecisionsCleared: late.every(d => x.resolved.has(d)),
  })),
  decisions: decisions.size, decisionsTaken: [...decisions.values()].filter(d => d.by).length,
  takenBy: Object.fromEntries([...new Set([...decisions.values()].map(d => d.by))].map(by => [by, [...decisions.values()].filter(d => d.by === by).length])),
}
console.log(JSON.stringify(result, null, 1))
for (const t of phases) clearTimeout(t)
clearInterval(pinger)
clearInterval(ticker)
for (const x of phones) x.stop()
await transport.close()
// Only what this run started: each child it spawned, by its own handle.
for (const child of children) child.kill('SIGTERM')
process.exit(0)
