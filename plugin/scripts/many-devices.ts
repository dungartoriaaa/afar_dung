// Many devices on one relay (run by many-devices.mjs): N open phones and C
// closed ones paired with one computer, S sessions streaming at once through
// the mod's real writer (mirror/link.ts) and transport (mirror/transport.ts,
// its outbox and, with the helper, bridge/socket.ts), decisions sent by the
// permission path and answered by every open phone at once, all through one
// relay on 127.0.0.1 (afar-core relay serve). Fake engine: fake-engine.ts.
//
// With phones on a second relay (the last argument), those are routed there
// (own-relay/move.ts): the computer writes each phone's envelopes to its own
// relay only and reads both, the second on a socket of its own with the
// helper, else by a poll a minute (a relay elsewhere). With `fail` last, the
// second relay dies halfway: every phone on the first must still get and
// answer every decision, and none may go to the computer's own prompt.
//
// Measures per phone: chunk-to-phone delay, missing and repeated messages,
// how fast a decision's card clears on every phone once the first answer is
// taken; on the computer: CPU and memory of this process (the mod and the
// simulated phones) and of the helper and relay, requests to the relay and
// the helper; and what the relay stored for the closed phones (on the Worker,
// two rows written each).
import { spawnSync, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createIdentity } from '../src/identity/index'
import { relayLink } from '../src/mirror/link'
import { createTransport, permissionTransport } from '../src/mirror/transport'
import { recordPing } from '../src/push/subscriptions'
import { open, seal, type Message } from '../src/vendor/deps.js'
import { ELSEWHERE, ELSEWHERE_TOO, fakeEngine, makeRoom, pairPhone, sleep, startRelay, type Counts } from './fake-engine'

const [helperBin, mode = 'helper', openArg = '3', sessionsArg = '1', closedArg = '0', secondsArg = '15', secondArg = '0', failArg = ''] =
  process.argv.slice(2)
if (!helperBin || !['shared', 'helper', 'loopback'].includes(mode)) {
  throw new Error('usage: node scripts/many-devices.mjs <afar-core> shared|helper|loopback [open phones] [sessions] [closed phones] ' +
    '[seconds] [open phones on a second relay] [fail]')
}
const [OPEN, SESSIONS, CLOSED, SECONDS, SECOND] = [openArg, sessionsArg, closedArg, secondsArg, secondArg].map(Number) as
  [number, number, number, number, number]
const now = () => performance.now()

const { child: relayChild, data, local } = await startRelay(helperBin)
const base = mode === 'loopback' ? local : ELSEWHERE
const counts: Counts = { relay: 0, helper: 0, leases: 0 }
const children: ChildProcess[] = []
// The second relay, elsewhere: read on a socket of its own whenever the helper is there (a relay on this computer has none of its own).
const two = SECOND ? await startRelay(helperBin) : undefined
const { $, store } = fakeEngine({ local, counts, children, ...((mode === 'helper' || (two && mode === 'loopback')) && { helperBin }),
  ...(two && { second: two.local }) })
const identity = createIdentity($)
const room = await makeRoom($, local, data, base)
const roomTwo = two && await makeRoom($, two.local, two.data, ELSEWHERE_TOO, room.room)
const paired = []
// Closed phones were paired long ago; open ones ping.
for (let i = 0; i < OPEN + CLOSED; i++) {
  paired.push(await pairPhone(identity, local, base, room, (i < OPEN ? 'open-' : 'closed-') + i, i < OPEN ? Date.now() : Date.now() - 3_600_000))
}
// Phones on the second relay: paired there, and routed there.
const routedThere: string[] = []
for (let i = 0; two && roomTwo && i < SECOND; i++) {
  paired.splice(OPEN + i, 0, { ...await pairPhone(identity, two.local, ELSEWHERE_TOO, roomTwo, 'two-' + i), local: two.local })
  routedThere.push('two-' + i)
}
if (routedThere.length) await $.store.set('relay.phones', Object.fromEntries(routedThere.map(id => [id, ELSEWHERE_TOO])))
const opens = paired.slice(0, OPEN + SECOND)
// Open phones ping every 30 s (web/src/remote/live.ts); the mod records each (mirror/commands.ts).
const ping = () => Promise.all(opens.map(p => recordPing($, p.deviceId, p.ticketId)))
await ping()
const pinger = setInterval(() => void ping(), 20_000)

type Paired = Awaited<ReturnType<typeof pairPhone>> & { local?: string }
let socketMessages = 0

/** One phone's socket: acknowledges every frame, opens each envelope, answers decisions. */
function phone(p: Paired, answers: boolean) {
  const texts = new Map<string, { at: number; length: number }[]>()
  const received = new Map<string, string>()
  const steps = new Set<string>()
  const seqs = new Set<number>()
  const requested = new Map<string, number>()
  const resolved = new Map<string, number>()
  const state = { frames: 0, repeats: 0, evicted: 0, last: now() }
  let seq = Math.floor(Date.now() / 60_000) * 2 ** 20
  const ws = new WebSocket(`${(p.local ?? local).replace('http', 'ws')}/v1/rooms/${room.room}/ws`)
  const send = (value: unknown) => { socketMessages++; ws.send(JSON.stringify(value)) }
  const ready = new Promise<void>(resolve => {
    ws.onopen = () => send({ t: 'auth', id: p.deviceId, token: p.token, after: 0 })
    // In arrival order, as the phone's socket hands frames on: opened concurrently, a later frame could land first.
    let inOrder = Promise.resolve()
    ws.onmessage = event => { inOrder = inOrder.then(() => onFrame(event)).catch(() => {}) }
    const onFrame = async (event: MessageEvent) => {
      const frame = JSON.parse(String(event.data))
      if (frame.t === 'ready') return resolve()
      if (frame.t === 'evicted') { state.evicted++; send({ t: 'ack', rseq: frame.rseq }); return }
      if (!frame.envelope) return
      const at = now()
      state.frames++
      state.last = at
      send({ t: 'ack', rseq: frame.rseq })
      if (seqs.has(frame.envelope.seq)) { state.repeats++; return }
      seqs.add(frame.envelope.seq)
      const m = await open({ key: p.key, envelope: frame.envelope, expectedFrom: 'computer', self: p.deviceId }) as any
      if (m.type === 'turn.delta' && m.text) {
        const text = (received.get(m.sessionId) ?? '') + m.text
        received.set(m.sessionId, text)
        texts.set(m.sessionId, [...(texts.get(m.sessionId) ?? []), { at, length: text.length }])
      }
      if (m.type === 'step.update') steps.add(m.sessionId + '/' + m.stepId)
      if (m.type === 'decision.resolved') resolved.set(m.decisionId, at)
      if (m.type === 'decision.request' && answers) {
        requested.set(m.decisionId, at)
        // A person's thumb: every open phone answers within a few hundred milliseconds, while later frames go on arriving.
        void (async () => {
          await sleep(50 + Math.random() * 200)
          if (resolved.has(m.decisionId)) return
          const answer = { v: 1, type: 'decision.answer', sessionId: m.sessionId, decisionId: m.decisionId, choiceIds: ['yes'] }
          send(await seal({ key: p.key, room: room.room, from: p.deviceId, to: 'computer', seq: ++seq, payload: answer }))
        })()
      }
    }
  })
  return { p, ws, ready, texts, received, steps, requested, resolved, state }
}

const phones = opens.map(p => phone(p, true))
await Promise.all(phones.map(p => p.ready))

// The sessions, each with its own transport and writer, ticking as mirror/session.ts does.
const sessions = Array.from({ length: SESSIONS }, (_, i) => {
  const transport = createTransport($, identity, base)
  const writer = relayLink({ now: Date.now, after: (ms: number, fn: () => void) => $.clock.after(ms, fn) }, () => true,
    batch => transport.send(batch), () => transport.textPace())
  return { id: 's' + i, transport, writer, text: '', chunks: [] as { at: number; end: number }[], tools: [] as string[] }
})
const permission = permissionTransport($, base, identity, sessions[0]!.transport.keys)
const decisions = new Map<string, { sentAt: number; takenAt?: number; by?: string; late: number }>()
/** Answers the computer read, by the relay their phone is on: the second relay is read too. */
const answersRead = { first: 0, second: 0 }
async function receive(deviceId: string, message: Message) {
  if (message.type !== 'decision.answer') return
  answersRead[routedThere.includes(deviceId) ? 'second' : 'first']++
  const decision = decisions.get(message.decisionId)
  if (!decision) return
  // First answer wins (mirror/approvals.ts); every other phone's card clears on the resolved.
  if (decision.by) { decision.late++; return }
  decision.by = deviceId
  decision.takenAt = now()
  await permission.send({ v: 1, type: 'decision.resolved', sessionId: 's0', decisionId: message.decisionId, answeredBy: deviceId } as Message)
}
const isPending = () => [...decisions.values()].some(d => !d.by)
/** Decisions whose request reached no phone: mirror/approvals.ts would hand them to the computer's own prompt. */
let handedToComputer = 0
const ticker = setInterval(() => {
  for (const s of sessions) {
    void (async () => {
      await s.transport.pace(isPending() ? 1000 : 3000)
      await s.transport.poll(s.id, isPending() ? 1000 : 3000, receive)
    })().catch(() => {})
  }
}, 1000)
const isLive = (relay: string) => (store.get('socket.state.' + relay)?.value as { live?: boolean } | undefined)?.live
for (const relay of [...(mode === 'helper' ? [base] : []), ...(two && mode !== 'shared' ? [ELSEWHERE_TOO] : [])]) {
  for (let i = 0; i < 300 && !isLive(relay); i++) await sleep(100)
  if (!isLive(relay)) throw new Error('the helper socket to ' + relay + ' did not connect')
}
await sleep(1500)

/** CPU milliseconds and working set of the helper and relay processes (Windows), by process id. */
function usage(list: (ChildProcess | undefined)[]) {
  const ids = list.map(c => c?.pid).filter(Boolean)
  const script = `Get-Process -Id ${ids.join(',')} | ForEach-Object { '{0} {1} {2}' -f $_.Id,$_.TotalProcessorTime.TotalMilliseconds,$_.WorkingSet64 }`
  const out = spawnSync('pwsh', ['-NoProfile', '-Command', script], { encoding: 'utf8' }).stdout ?? ''
  return new Map(out.trim().split(/\r?\n/).filter(Boolean).map(line => {
    const [id, cpu, ws] = line.split(' ')
    return [Number(id), { cpu: Number(cpu), mb: Math.round(Number(ws) / 2 ** 20) }] as const
  }))
}
const helpers = children.filter(c => c.spawnargs.includes('serve') && !c.spawnargs.includes('relay'))
const helper = helpers[0]
const helperTwo = helpers[1]
const before = { cpu: process.cpuUsage(), counts: { ...counts }, socketMessages, others: usage([helper, helperTwo, relayChild, two?.child]) }

// The streaming: each session a few characters every 20 to 60 ms, a tool row every couple of seconds.
const started = now()
let decisionNo = 0
const decider = setInterval(() => {
  const decisionId = 'd' + decisionNo++
  decisions.set(decisionId, { sentAt: now(), late: 0 })
  void permission.send({ v: 1, type: 'decision.request', sessionId: 's0', decisionId, kind: 'tool', text: 'Run ls',
    choices: [{ choiceId: 'yes', label: 'Yes' }, { choiceId: 'no', label: 'No' }] } as Message).catch(() => { handedToComputer++ })
}, 4000)
// The second relay dies halfway through.
const isFailing = failArg === 'fail' && two !== undefined
const failer = isFailing ? setTimeout(() => two.child.kill(), SECONDS * 500) : undefined
await Promise.all(sessions.map(async s => {
  let block = 0
  let blockStarted = now()
  while (now() - started < SECONDS * 1000) {
    const piece = randomBytes(8).toString('hex').slice(0, 4 + Math.floor(Math.random() * 10))
    s.text += piece
    s.chunks.push({ at: now(), end: s.text.length })
    s.writer.link.paced({ v: 1, type: 'turn.delta', sessionId: s.id, rowId: s.id + '-block-' + block, text: piece } as any, s.id + '-turn')
    await sleep(20 + Math.random() * 40)
    if (now() - blockStarted > 1500 + Math.random() * 1000) {
      s.writer.link.endBlock(s.id + '-block-' + block)
      const stepId = 'tool-' + block
      s.tools.push(s.id + '/' + stepId)
      s.writer.link.now({ v: 1, type: 'step.update', sessionId: s.id, stepId, text: 'Read', status: 'running' } as any)
      block += 1
      blockStarted = now()
    }
  }
  s.writer.link.endTurn(s.id + '-turn')
}))
clearInterval(decider)
/** The phones judged: with `fail`, those on the relay that stayed up. */
const watched = isFailing ? phones.filter(p => !routedThere.includes(p.p.deviceId)) : phones
const isDone = () => watched.every(p => sessions.every(s => p.received.get(s.id) === s.text) &&
  [...decisions.keys()].every(id => p.resolved.has(id)))
for (let i = 0; i < 150 && !isDone(); i++) await sleep(100)
const after = { cpu: process.cpuUsage(before.cpu), others: usage([helper, helperTwo, relayChild, two?.child]) }
const elapsed = (now() - started) / 1000

// The closed phones open once at the end: what the relay kept for them.
let storedForClosed = 0
let evictedForClosed = 0
for (const p of paired.slice(OPEN + SECOND)) {
  const reader = phone(p, false)
  await reader.ready
  while (now() - reader.state.last < 1000) await sleep(200)
  storedForClosed += reader.state.frames
  evictedForClosed += reader.state.evicted
  reader.ws.close()
}

const stats = (values: number[]) => {
  const sorted = values.filter(v => Number.isFinite(v)).sort((a, b) => a - b)
  const q = (p: number) => Math.round(sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? NaN)
  return { n: sorted.length, p50: q(0.5), p95: q(0.95), max: q(1) }
}
const perPhone = phones.map(p => {
  const delays = sessions.flatMap(s => s.chunks.map(c => (p.texts.get(s.id)?.find(a => a.length >= c.end)?.at ?? NaN) - c.at))
  return stats(delays)
})
const cpu = (u: NodeJS.CpuUsage) => Math.round((u.user + u.system) / 1000)
const other = (child: ChildProcess | undefined) => {
  const a = before.others.get(child?.pid ?? -1), b = after.others.get(child?.pid ?? -1)
  return a && b ? { cpuMs: Math.round(b.cpu - a.cpu), mb: b.mb } : undefined
}
const decided = [...decisions.entries()]
/** The median of the phones' p50s and the worst p95, of the phones on one relay. */
const arrivedOn = (isThere: boolean) => {
  const group = perPhone.filter((_, i) => routedThere.includes(phones[i]!.p.deviceId) === isThere)
  return group.length ? { ...stats(group.map(s => s.p50)), worstP95: Math.max(...group.map(s => s.p95)) } : undefined
}
console.log(JSON.stringify({
  mode, open: OPEN, closed: CLOSED, sessions: SESSIONS, seconds: Math.round(elapsed), onSecondRelay: SECOND,
  textPace: sessions[0]!.transport.textPace(),
  arrived: { ...stats(perPhone.map(s => s.p50)), worstP95: Math.max(...perPhone.map(s => s.p95)) },
  ...(two && { arrivedOnFirst: arrivedOn(false), arrivedOnSecond: arrivedOn(true),
    // The routes at the end: the phones heard only on the second relay stayed routed to it.
    routesKept: (store.get('relay.phones')?.value as Record<string, string> | undefined) ?? {} }),
  ...(isFailing && { failedSecondRelayAt: SECONDS / 2, judged: watched.length }),
  complete: watched.every(p => sessions.every(s => p.received.get(s.id) === s.text && s.tools.every(t => p.steps.has(t)))),
  repeats: phones.reduce((n, p) => n + p.state.repeats, 0),
  decisions: {
    n: decided.length, takenOnce: decided.every(([, d]) => d.by), handedToComputer,
    requestEverywhere: decided.every(([id]) => watched.every(p => p.requested.has(id) || p.resolved.has(id))),
    clearedEverywhere: decided.every(([id]) => watched.every(p => p.resolved.has(id))),
    lateAnswersIgnored: decided.reduce((n, [, d]) => n + d.late, 0), answersRead,
    takenFromSecond: decided.filter(([, d]) => d.by && routedThere.includes(d.by)).length,
    requestToPhone: stats(decided.flatMap(([id, d]) => phones.map(p => (p.requested.get(id) ?? NaN) - d.sentAt))),
    clearAfterTaken: stats(decided.flatMap(([id, d]) => phones.map(p => (p.resolved.get(id) ?? NaN) - (d.takenAt ?? NaN)))),
  },
  computer: {
    processCpuMsPerS: Math.round(cpu(after.cpu) / elapsed), rssMb: Math.round(process.memoryUsage().rss / 2 ** 20),
    helper: other(helper), relay: other(relayChild), ...(two && { helperTwo: other(helperTwo), relayTwo: other(two.child) }),
    relayRequests: counts.relay - before.counts.relay, helperSends: counts.helper - before.counts.helper,
    sequenceLeases: counts.leases,
  },
  phoneSocketMessages: socketMessages - before.socketMessages,
  framesToOpenPhones: phones.reduce((n, p) => n + p.state.frames, 0),
  storedForClosed, evictedForClosed,
}))
clearInterval(ticker)
clearInterval(pinger)
clearTimeout(failer)
for (const s of sessions) await s.transport.close()
for (const p of phones) p.ws.close()
for (const c of children) c.kill()
relayChild.kill()
two?.child.kill()
process.exit(0)
