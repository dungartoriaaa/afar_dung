// Several paths to one computer, many computers on one path (run by
// multi-path.mjs; docs/relay-paths.md). Three relays on 127.0.0.1: A, the
// Worker under Wrangler, as the shared relay; B, `afar-core relay serve`, as a
// company relay at host:port; C, another, as the relay on the computer
// published at a ts.net name. Two computers on the fake engine (fake-engine.ts)
// with the mod's real writer, transport, outbox, permission path and helper:
//
//   computer 1, relay in use A, paths B (added by addPath) and C
//     phone 1 paired on A; phone 4 paired on A and told about B; phone 3 on C
//   computer 2, relay in use B: phone 2
//
// Every phone gets live rows and decisions and answers them, all at once.
// Halfway, A dies: phone 4 must be on B within about 5 s with nothing lost,
// phones 2 and 3 carry on, and A coming back brings phone 1 back.
import { randomBytes } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { ChildProcess } from 'node:child_process'
import { createIdentity } from '../src/identity/index'
import { relayLink } from '../src/mirror/link'
import { createTransport, permissionTransport } from '../src/mirror/transport'
import { placePhones, rememberTold } from '../src/own-relay/move'
import { addPath } from '../src/own-relay/paths'
import { recordPing } from '../src/push/subscriptions'
import { open, seal, type Message } from '../src/vendor/deps.js'
import { nextPaths, onPath, pathsOf, sweep, SWITCH_AFTER_MS, withPath, type RelayPath } from '../../web/src/remote/relay-paths'
import type { PairedComputer } from '../../web/src/remote/device-store'
import { fakeEngine, makeRoom, pairPhone, sleep, startRelay } from './fake-engine'

const [helperBin, secondsArg = '24'] = process.argv.slice(2)
if (!helperBin) throw new Error('usage: node scripts/multi-path.mjs <afar-core> [seconds]')
const SECONDS = Number(secondsArg)
const now = () => performance.now()
const SHARED = 'https://relay.test'
const TEAM = 'https://relay.corp.test:8443'
const HOME = 'https://pc.tailnet.ts.net'

/** The Worker (relay/src) under Wrangler on 127.0.0.1, its rooms kept on disk so it can die and come back on its port. */
const wrangler = await import(pathToFileURL(createRequire(new URL('../../relay/package.json', import.meta.url)).resolve('wrangler')).href)
const persist = mkdtempSync(join(tmpdir(), 'afar-multi-path-worker-'))
async function startWorker(port = 0) {
  const worker = await wrangler.unstable_startWorker({ config: new URL('../../relay/wrangler.toml', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'),
    bindings: { ALLOWED_APP_ORIGINS: { type: 'plain_text', value: 'http://127.0.0.1:5174' } },
    dev: { server: { hostname: '127.0.0.1', port }, persist, inspector: false, watch: false, logLevel: 'error' } })
  await worker.ready
  return { worker, local: String((await worker.url).href).replace(/\/$/, '') }
}
let a = await startWorker()
const aPort = Number(new URL(a.local).port)
const b = await startRelay(helperBin)
const c = await startRelay(helperBin)
const local: Record<string, string> = { [SHARED]: a.local, [TEAM]: b.local, [HOME]: c.local }
const children: ChildProcess[] = []

// Computer 1: phone 4 paired on A, then B added as a path through the mod's own addPath, then phones 1 and 3.
const one = fakeEngine({ local: a.local, helperBin, children, relays: local })
const idOne = createIdentity(one.$)
const roomA = await makeRoom(one.$, a.local, undefined, SHARED)
const p4 = await pairPhone(idOne, a.local, SHARED, roomA, 'phone-4')
await placePhones(one.$, ['phone-4'], SHARED)
// Stage's afar-core makes rooms for a program on its own computer only (team mode is not merged): made here under
// the same id, where addPath finds it and goes on to register and tell the phones.
await makeRoom(one.$, b.local, b.data, TEAM, roomA.room)
const added = await addPath(one.$, idOne, SHARED, TEAM)
if ('problem' in added) throw new Error(added.problem)
const p1 = await pairPhone(idOne, a.local, SHARED, roomA, 'phone-1')
await placePhones(one.$, ['phone-1'], SHARED)
const roomC = await makeRoom(one.$, c.local, c.data, HOME, roomA.room)
const p3 = await pairPhone(idOne, c.local, HOME, roomC, 'phone-3')
// Phone 3 listens on the computer's own relay: a path of computer 1's, its route there.
await one.$.store.set('relay.paths', [...((await one.$.store.get('relay.paths')) as unknown[]), { url: HOME }])
await rememberTold(one.$, ['phone-3'], HOME)
await placePhones(one.$, ['phone-3'], HOME)

// Computer 2: its own room on B, the relay it uses.
const two = fakeEngine({ local: b.local, helperBin, children, relays: local })
const idTwo = createIdentity(two.$)
const roomB = await makeRoom(two.$, b.local, b.data, TEAM)
const p2 = await pairPhone(idTwo, b.local, TEAM, roomB, 'phone-2')
await placePhones(two.$, ['phone-2'], TEAM)

type Pairing = Awaited<ReturnType<typeof pairPhone>>
/**
 * One phone, as web/src/remote/live.ts runs paths: one socket on the path in
 * use, a switch to the next that answers once it stayed down SWITCH_AFTER_MS,
 * a ping there so the computer hears it, and one read of the other relay paths
 * each time the link comes up (and every 3 s here, the app's minute
 * compressed to the run).
 */
function phone(name: string, p: Pairing, room: string, relay: string, $: any) {
  let paired = { room, relay, deviceId: p.deviceId, deviceToken: p.token, computer: name } as unknown as PairedComputer
  const received = new Map<string, string>()
  /** Each delta as it came: a delta read late from another path lands out of order, and the app reads the thread again. */
  const pieces: { seq: number; text: string }[] = []
  const steps = new Set<string>()
  const seqs = new Set<number>()
  const requested = new Set<string>()
  const resolved = new Set<string>()
  const state = { repeats: 0, frames: 0, switches: [] as { to: string; at: number; firstAt?: number }[], connects: 0, stopped: false,
    afterBack: 0, closedAt: 0 }
  let seq = Math.floor(Date.now() / 60_000) * 2 ** 20
  let ws: WebSocket | undefined
  let downTimer: ReturnType<typeof setTimeout> | undefined
  const wire = (url: string) => local[url] ?? url
  async function handle(envelope: any, via: string) {
    if (seqs.has(envelope.seq)) { state.repeats++; return }
    const m = await open({ key: p.key, envelope, expectedFrom: 'computer', self: p.deviceId }).catch(() => undefined) as any
    if (!m) return
    seqs.add(envelope.seq)
    state.frames++
    const sw = state.switches.at(-1)
    if (sw && via === sw.to && sw.firstAt === undefined) sw.firstAt = now()
    if (aBackAt && via === SHARED) state.afterBack++
    if (m.type === 'relay.path') paired = { ...withPath(paired, { relay: m.relay, deviceToken: m.deviceToken }), relay: paired.relay, deviceToken: paired.deviceToken }
    if (m.type === 'turn.delta' && m.text) {
      received.set(m.sessionId, (received.get(m.sessionId) ?? '') + m.text)
      pieces.push({ seq: envelope.seq, text: m.text })
    }
    if (m.type === 'step.update') steps.add(m.sessionId + '/' + m.stepId)
    if (m.type === 'decision.resolved') resolved.add(m.decisionId)
    if (m.type === 'decision.request') {
      requested.add(m.decisionId)
      await sleep(50 + Math.random() * 200)
      if (resolved.has(m.decisionId)) return
      await say({ v: 1, type: 'decision.answer', sessionId: m.sessionId, decisionId: m.decisionId, choiceIds: ['yes'] })
    }
  }
  async function say(payload: unknown) {
    const envelope = await seal({ key: p.key, room, from: p.deviceId, to: 'computer', seq: ++seq, payload: payload as Message })
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(envelope))
  }
  async function sweepOthers() {
    for (const path of pathsOf(paired)) {
      if (path.relay === paired.relay || path.deviceToken === paired.deviceToken) continue
      const found = await sweep<{ rseq: number; envelope?: unknown }>({ ...paired, relay: wire(path.relay) } as PairedComputer,
        { relay: wire(path.relay), deviceToken: path.deviceToken })
      for (const item of found ?? []) if (item.envelope) await handle(item.envelope, path.relay)
    }
  }
  function connect() {
    if (state.stopped) return
    const on = paired.relay
    const socket = new WebSocket(`${wire(on).replace('http', 'ws')}/v1/rooms/${room}/ws`)
    ws = socket
    socket.onopen = () => socket.send(JSON.stringify({ t: 'auth', id: p.deviceId, token: paired.deviceToken, after: 0 }))
    socket.onmessage = async event => {
      const frame = JSON.parse(String(event.data))
      if (frame.t === 'ready') {
        state.connects++
        clearTimeout(downTimer)
        downTimer = undefined
        await recordPing($, p.deviceId, p.ticketId)
        void say({ v: 1, type: 'ping' })
        void sweepOthers()
        return
      }
      if (frame.rseq) socket.send(JSON.stringify({ t: 'ack', rseq: frame.rseq }))
      if (frame.envelope) await handle(frame.envelope, on)
    }
    socket.onclose = () => {
      if (state.stopped || ws !== socket) return
      state.closedAt ||= now()
      // The app's socket redials its relay; with another path, the switch comes after SWITCH_AFTER_MS.
      if (pathsOf(paired).length > 1) downTimer ??= setTimeout(() => void failOver(), SWITCH_AFTER_MS)
      setTimeout(() => { if (ws === socket) connect() }, 1000)
    }
  }
  async function failOver() {
    downTimer = undefined
    if (ws?.readyState === WebSocket.OPEN) return
    for (const path of nextPaths(paired, 'http://127.0.0.1:5174')) {
      const answers = await fetch(wire(path.relay) + '/v1/info').then(r => r.ok, () => false)
      if (!answers) continue
      state.switches.push({ to: path.relay, at: now() })
      paired = onPath(paired, path as RelayPath)
      const old = ws
      ws = undefined
      old?.close()
      connect()
      return
    }
    downTimer = setTimeout(() => void failOver(), 5_000)
  }
  connect()
  const sweeper = setInterval(() => void sweepOthers(), 3_000)
  return {
    name, p, received, pieces, steps, requested, resolved, state, paired: () => paired,
    stop() { state.stopped = true; clearInterval(sweeper); clearTimeout(downTimer); ws?.close() },
  }
}

const phones = [
  phone('computer-1', p1, roomA.room, SHARED, one.$),
  phone('computer-1', p4, roomA.room, SHARED, one.$),
  phone('computer-1', p3, roomA.room, HOME, one.$),
  phone('computer-2', p2, roomB.room, TEAM, two.$),
]
const [phone1, phone4, phone3, phone2] = phones as [ReturnType<typeof phone>, ReturnType<typeof phone>, ReturnType<typeof phone>, ReturnType<typeof phone>]
for (let i = 0; i < 100 && phones.some(x => !x.state.connects); i++) await sleep(100)
// Open phones ping every 30 s (web/src/remote/live.ts); the mod records each (mirror/commands.ts).
const pinger = setInterval(() => {
  for (const x of phones) void recordPing(x.name === 'computer-1' ? one.$ : two.$, x.p.deviceId, x.p.ticketId)
}, 20_000)

/** One computer's session, writer and decisions, ticking as mirror/session.ts does. */
function computer(name: string, $: any, identity: ReturnType<typeof createIdentity>, base: string) {
  const transport = createTransport($, identity, base)
  const writer = relayLink({ now: Date.now, after: (ms: number, fn: () => void) => $.clock.after(ms, fn) }, () => true,
    batch => transport.send(batch), () => transport.textPace())
  const permission = permissionTransport($, base, identity, transport.keys)
  const decisions = new Map<string, { by?: string; late: number; sentAt: number }>()
  const s = { name, transport, writer, permission, decisions, text: '', tools: [] as string[], handedToComputer: 0 }
  async function receive(deviceId: string, message: Message) {
    if (message.type !== 'decision.answer') return
    const decision = decisions.get(message.decisionId)
    if (!decision) return
    if (decision.by) { decision.late++; return }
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
  return { ...s, stop: () => clearInterval(ticker) }
}
const computers = [computer('computer-1', one.$, idOne, SHARED), computer('computer-2', two.$, idTwo, TEAM)]
const isLive = (store: Map<string, any>, relay: string) => store.get('socket.state.' + relay)?.value?.live
for (const [store, relays] of [[one.store, [SHARED, TEAM, HOME]], [two.store, [TEAM]]] as const) {
  for (const relay of relays) {
    for (let i = 0; i < 300 && !isLive(store, relay); i++) await sleep(100)
    if (!isLive(store, relay)) throw new Error('the helper socket to ' + relay + ' did not connect')
  }
}
await sleep(1500)

// Streaming and decisions on both computers at once; A dies at 40% of the run and comes back at 65%.
const started = now()
let killedAt = 0
let aBackAt = 0
const killer = setTimeout(() => { killedAt = now(); void a.worker.dispose() }, SECONDS * 400)
const reviver = setTimeout(() => void startWorker(aPort).then(next => { a = next; aBackAt = now() }), SECONDS * 650)
let decisionNo = 0
const decider = setInterval(() => {
  for (const s of computers) {
    const decisionId = s.name + '-d' + decisionNo
    s.decisions.set(decisionId, { late: 0, sentAt: now() })
    void s.permission.send({ v: 1, type: 'decision.request', sessionId: 's0', decisionId, kind: 'tool', text: 'Run ls',
      choices: [{ choiceId: 'yes', label: 'Yes' }, { choiceId: 'no', label: 'No' }] } as Message).catch(() => { s.handedToComputer++ })
  }
  decisionNo++
}, 3000)
await Promise.all(computers.map(async s => {
  let block = 0
  let blockStarted = now()
  while (now() - started < SECONDS * 1000) {
    const piece = randomBytes(8).toString('hex').slice(0, 4 + Math.floor(Math.random() * 10))
    s.text += piece
    s.writer.link.paced({ v: 1, type: 'turn.delta', sessionId: 's0', rowId: 's0-block-' + block, text: piece } as any, 's0-turn')
    await sleep(20 + Math.random() * 40)
    if (now() - blockStarted > 1500 + Math.random() * 1000) {
      s.writer.link.endBlock('s0-block-' + block)
      const stepId = 'tool-' + block
      s.tools.push('s0/' + stepId)
      s.writer.link.now({ v: 1, type: 'step.update', sessionId: 's0', stepId, text: 'Read', status: 'running' } as any)
      block += 1
      blockStarted = now()
    }
  }
  s.writer.link.endTurn('s0-turn')
}))
clearInterval(decider)
const ofComputer = (x: ReturnType<typeof phone>) => computers[x.name === 'computer-1' ? 0 : 1]!
/** The text as the writer sent it: its deltas by sequence number, each writer's numbers rising in the order it sends. */
const inSendOrder = (x: ReturnType<typeof phone>) => [...x.pieces].sort((m, n) => m.seq - n.seq).map(m => m.text).join('')
/** Phones judged whole: every one but phone 1, which has no other path and is judged on what came after A was back. */
const whole = [phone4, phone3, phone2]
const isDone = () => whole.every(x => inSendOrder(x) === ofComputer(x).text &&
  [...ofComputer(x).decisions.keys()].every(id => x.resolved.has(id)))
for (let i = 0; i < 150 && !isDone(); i++) await sleep(100)

/** Where a phone's text first differs from what was written, and how much is missing: what a lost row looks like. */
function gapOf(got: string, sent: string) {
  let at = 0
  while (at < got.length && got[at] === sent[at]) at++
  return { at, got: got.length, sent: sent.length, atS: Math.round(at / sent.length * SECONDS * 10) / 10 }
}
const routes = (one.store.get('relay.phones')?.value ?? {}) as Record<string, string>
const switched = phone4.state.switches[0]
const result = {
  seconds: SECONDS, killedAtS: Math.round((killedAt - started) / 100) / 10, backAtS: Math.round((aBackAt - started) / 100) / 10,
  phones: phones.map(x => ({
    phone: x.p.deviceId, computer: x.name, on: x.paired().relay, paths: pathsOf(x.paired()).map(path => path.relay),
    // Every row once: each delta and each tool row, whatever path it came by.
    complete: inSendOrder(x) === ofComputer(x).text && ofComputer(x).tools.every(t => x.steps.has(t)),
    inArrivalOrder: x.received.get('s0') === ofComputer(x).text,
    decisionsSeen: [...ofComputer(x).decisions.keys()].filter(id => x.requested.has(id) || x.resolved.has(id)).length,
    decisionsCleared: [...ofComputer(x).decisions.keys()].filter(id => x.resolved.has(id)).length,
    repeatsDropped: x.state.repeats, frames: x.state.frames,
    ...(inSendOrder(x) !== ofComputer(x).text && { gap: gapOf(inSendOrder(x), ofComputer(x).text) }),
  })),
  phone4: {
    socketClosedAfterKillMs: Math.round(phone4.state.closedAt - killedAt), switchedTo: switched?.to, switchAfterKillMs: switched && Math.round(switched.at - killedAt),
    firstMessageOnNewPathAfterKillMs: switched?.firstAt && Math.round(switched.firstAt - killedAt),
    routeNow: routes['phone-4'],
  },
  phone1AfterBack: { framesOnA: phone1.state.afterBack, reconnects: phone1.state.connects },
  computers: computers.map(s => ({
    computer: s.name, decisions: s.decisions.size, takenOnce: [...s.decisions.values()].every(d => d.by),
    takenBy: Object.fromEntries([...new Set([...s.decisions.values()].map(d => d.by))].map(by => [by, [...s.decisions.values()].filter(d => d.by === by).length])),
    lateAnswersIgnored: [...s.decisions.values()].reduce((n, d) => n + d.late, 0), handedToComputer: s.handedToComputer,
  })),
  manyComputersOnB: { computer1Room: roomA.room, computer2Room: roomB.room },
}
console.log(JSON.stringify(result, null, 1))
clearTimeout(killer)
clearTimeout(reviver)
clearInterval(pinger)
for (const x of phones) x.stop()
for (const s of computers) { s.stop(); await s.transport.close() }
for (const child of children) child.kill()
b.child.kill()
c.child.kill()
await a.worker.dispose().catch(() => {})
process.exit(0)
