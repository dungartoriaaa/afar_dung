// Chunk-to-phone delay through the mod's real code (run by stream-delay.mjs):
// the session's writer (mirror/link.ts relayLink) and transport
// (mirror/transport.ts, its outbox and, with the helper, bridge/socket.ts), a
// real relay on 127.0.0.1 (afar-core relay serve), the real helper
// (afar-core serve), and a phone WebSocket that opens each envelope with the
// pair key. The phone's drawing follows web/src/ui/thread/smooth-text.ts frame
// by frame. Everything listens on 127.0.0.1 only, so the numbers leave out the
// network: add one trip computer to relay and one relay to phone for a real link.
//
// Modes: shared (a relay elsewhere, no helper), helper (a relay elsewhere, the
// helper's socket), loopback (a relay on this computer).
import { randomBytes } from 'node:crypto'
import { createIdentity } from '../src/identity/index'
import { relayLink } from '../src/mirror/link'
import { createTransport } from '../src/mirror/transport'
import { open } from '../src/vendor/deps.js'
import { revealInterval } from '../../web/src/ui/thread/smooth-text'
import { ELSEWHERE, fakeEngine, makeRoom, pairPhone, sleep, startRelay } from './fake-engine'

const [helperBin, mode] = process.argv.slice(2) as [string, 'shared' | 'helper' | 'loopback']
if (!helperBin || !['shared', 'helper', 'loopback'].includes(mode)) throw new Error('usage: node scripts/stream-delay.mjs <absolute path to afar-core> shared|helper|loopback')

// The relay, the fake `$`, the room and one paired phone (fake-engine.ts).
const { child: relayChild, data, local } = await startRelay(helperBin)
const base = mode === 'loopback' ? local : ELSEWHERE
const { $, store } = fakeEngine({ local, ...(mode === 'helper' && { helperBin }) })
const identity = createIdentity($)
const computerRoom = await makeRoom($, local, data, base)
const room = computerRoom.room
const phone = await pairPhone(identity, local, base, computerRoom, 'phone')
const key = phone.key

// The phone: what text arrived when.
const arrivals: { at: number; length: number }[] = []
const steps = new Map<string, number>()
let received = ''
const ws = new WebSocket(`${local.replace('http', 'ws')}/v1/rooms/${room}/ws`)
await new Promise(r => { ws.onopen = r })
ws.send(JSON.stringify({ t: 'auth', id: 'phone', token: phone.token, after: 0 }))
await new Promise<void>(resolve => {
  ws.onmessage = async event => {
    const frame = JSON.parse(String(event.data))
    if (frame.t === 'ready') return resolve()
    if (!frame.envelope) return
    const at = performance.now()
    ws.send(JSON.stringify({ t: 'ack', rseq: frame.rseq }))
    const message = await open({ key, envelope: frame.envelope, expectedFrom: 'computer', self: 'phone' }) as { type: string; text?: string }
    if (message.type === 'step.update') steps.set((message as { stepId?: string }).stepId ?? '', at)
    if (message.type === 'turn.delta' && message.text) {
      received += message.text
      arrivals.push({ at, length: received.length })
    }
  }
})

// The session: its transport and writer, ticking as mirror/session.ts does.
const transport = createTransport($, identity, base) as any
const writer = relayLink({ now: Date.now, after: (ms: number, fn: () => void) => $.clock.after(ms, fn) }, () => true,
  batch => transport.send(batch), () => transport.textPace?.() ?? 1000)
const tick = setInterval(async () => {
  const interval = transport.pace ? (await transport.pace(3000)).intervalMs : 3000
  void interval
  await transport.poll('hub', 3000, async () => {}).catch(() => {})
}, 1000)
// Wait for the way the mode uses: the helper's socket connected, or nothing to wait for.
if (mode === 'helper') {
  for (let i = 0; i < 300 && !(store.get('socket.state.' + base)?.value as { live?: boolean } | undefined)?.live; i++) await sleep(100)
  if (!(store.get('socket.state.' + base)?.value as { live?: boolean } | undefined)?.live) throw new Error('the helper socket did not connect')
}
await sleep(1500)

// The model streaming: a few characters every 20 to 60 ms, as Claude Code's turn.step yields text.
// Every couple of seconds a block ends with a tool call, as Claude Code's turn.step does.
const produced: { at: number; end: number; isTail?: boolean }[] = []
const tools: { id: string; at: number }[] = []
let text = ''
const turnId = 'turn-1'
const started = performance.now()
let block = 0
let blockStarted = started
while (performance.now() - started < 20_000) {
  const piece = randomBytes(4 + Math.floor(Math.random() * 8)).toString('hex').slice(0, 4 + Math.floor(Math.random() * 10))
  text += piece
  produced.push({ at: performance.now(), end: text.length })
  writer.link.paced({ v: 1, type: 'turn.delta', sessionId: 's', rowId: 'block-' + block, text: piece } as any, turnId)
  await sleep(20 + Math.random() * 40)
  if (performance.now() - blockStarted > 1500 + Math.random() * 1000) {
    produced.at(-1)!.isTail = true
    writer.link.endBlock('block-' + block)
    const id = 'tool-' + block
    tools.push({ id, at: performance.now() })
    writer.link.now({ v: 1, type: 'step.update', sessionId: 's', stepId: id, text: 'Read', status: 'running' } as any)
    block += 1
    blockStarted = performance.now()
    await sleep(100)
  }
}
writer.link.endTurn(turnId)
for (let i = 0; i < 100 && received.length < text.length; i++) await sleep(100)

// The phone's drawing: smooth-text.ts's reveal, frame by frame at 60 fps.
const drawnAt = new Float64Array(text.length + 1).fill(NaN)
{
  let position = 0, rate = 0, interval = 250, lastGrowth = 0, next = 0
  const frame = 1000 / 60
  const end = (arrivals.at(-1)?.at ?? 0) + 5000
  for (let now = arrivals[0]?.at ?? 0; now < end; now += frame) {
    while (next < arrivals.length && arrivals[next]!.at <= now) {
      const { at, length } = arrivals[next++]!
      if (lastGrowth) interval = revealInterval(interval, at - lastGrowth)
      lastGrowth = at
      rate = (length - position) / interval
    }
    const length = arrivals[next - 1]?.length ?? 0
    const before = Math.floor(position)
    position = Math.min(length, position + rate * frame)
    for (let i = before + 1; i <= Math.floor(position); i++) if (Number.isNaN(drawnAt[i]!)) drawnAt[i] = now
  }
}
const arrivedAt = (end: number) => arrivals.find(a => a.length >= end)?.at ?? NaN
const stats = (values: number[]) => {
  const sorted = values.filter(v => !Number.isNaN(v)).sort((a, b) => a - b)
  const q = (p: number) => Math.round(sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]!)
  return { n: sorted.length, p50: q(0.5), p95: q(0.95), max: Math.round(sorted.at(-1)!) }
}
console.log(JSON.stringify({ mode, textPace: transport.textPace?.() ?? 1000, chunks: produced.length, complete: received === text,
  arrived: stats(produced.map(p => arrivedAt(p.end) - p.at)), drawn: stats(produced.map(p => drawnAt[p.end]! - p.at)),
  blockEndArrived: stats(produced.filter(p => p.isTail).map(p => arrivedAt(p.end) - p.at)),
  toolRowArrived: stats(tools.map(t => (steps.get(t.id) ?? NaN) - t.at)) }))
clearInterval(tick)
await transport.close()
ws.close()
relayChild.kill()
process.exit(0)
