// Many computers on one relay (run by relay-load.mjs): C computers, each with
// its own room, identity and pairing keys and D devices (open or closed), all
// on ONE relay on 127.0.0.1. Each computer streams one session through the
// mod's real writer and transport (mirror/link.ts, mirror/transport.ts, plain
// HTTP as a computer without the helper does) and sends a decision every so
// often; every open device opens each envelope and answers decisions.
// Computers reach the relay as the mod does with its helper: one helper
// (`afar-core serve`) per computer holding the room's WebSocket, text paced
// four times a second (`--via helper`, the default when a helper binary is
// known), or plain HTTP with a send and a poll each second (`--via http`).
//
// The generator is split into shard processes (a Node process is one thread)
// so it does not become the bottleneck; the driver merges their samples and
// reads the relay's and the shards' CPU and memory.
//
// Relay kinds: `worker` runs the TypeScript relay (relay/) under workerd with
// relay/deploy/workerd.capnp, as relay/Dockerfile does; `home <afar-core>`
// runs `afar-core relay serve`. See relay-load.mjs for the arguments.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { monitorEventLoopDelay } from 'node:perf_hooks'
import { createRequire } from 'node:module'
import { constants, setPriority, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { createIdentity } from '../src/identity/index'
import { relayLink } from '../src/mirror/link'
import { createTransport, permissionTransport } from '../src/mirror/transport'
import { recordPing } from '../src/push/subscriptions'
import { open, seal, type Message } from '../src/vendor/deps.js'
import { ELSEWHERE, fakeEngine, makeRoom, pairPhone, sleep } from './fake-engine'

type Options = {
  kind: 'worker' | 'home'; computers: number; devices: number; closed: 'none' | 'half'; seconds: number
  decideEvery: number; shards: number; coreBin?: string; lift: boolean
  /** How computers reach the relay; `helperBin` runs their helpers. */
  via: 'helper' | 'http'; helperBin?: string
  /** A relay already running (`--url`), and its access key for making rooms. */
  url?: string; key?: string
}
const now = () => performance.now()
const shardEnv = process.env.AFAR_LOAD_SHARD

// ---------------------------------------------------------------- shard

async function shard(spec: { local: string; data?: string; from: number; to: number; options: Options; result: string }) {
  const { local, from, to, options } = spec
  const lag = monitorEventLoopDelay({ resolution: 10 })
  const errors = new Map<string, number>()
  const fail = (what: string) => errors.set(what, (errors.get(what) ?? 0) + 1)
  let requests = 0
  const timings = new Map<string, number[]>()
  const kindOf = (url: string) => (url.startsWith(local) || url.startsWith(ELSEWHERE) ? '' : 'helper ') +
    new URL(url).pathname.replace(/[a-f0-9]{32}/, ':room').replace(/\/devices\/.*/, '/devices/:id')
  const helpers: ChildProcess[] = []
  let socketMessages = 0

  type Device = ReturnType<typeof makeDevice>
  type Computer = Awaited<ReturnType<typeof makeComputer>>

  function makeDevice(computer: { room: { room: string }; index: number }, p: Awaited<ReturnType<typeof pairPhone>>, answers: boolean) {
    const texts: { at: number; length: number }[] = []
    let text = ''
    const steps = new Set<string>()
    const seqs = new Set<number>()
    const requested = new Map<string, number>()
    const resolved = new Map<string, number>()
    const state = { frames: 0, repeats: 0, evicted: 0, reconnects: 0, last: now(), closedEarly: false }
    let seq = Math.floor(Date.now() / 60_000) * 2 ** 20
    /** The last relay number this phone acknowledged: where it reads on from after dialling again, as the app does. */
    let acked = 0
    let ws: WebSocket
    let readied: () => void
    const ready = new Promise<void>(res => { readied = res })
    const send = (value: unknown) => { socketMessages++; ws.send(JSON.stringify(value)) }
    const ack = (rseq: number) => { acked = Math.max(acked, rseq); send({ t: 'ack', rseq }) }
    // A relay that restarts closes with 1012 (or drops the connection): the phone dials again.
    const dial = () => {
      ws = new WebSocket(`${local.replace('http', 'ws')}/v1/rooms/${computer.room.room}/ws`)
      ws.onopen = () => send({ t: 'auth', id: p.deviceId, token: p.token, after: acked })
      ws.onerror = () => {}
      ws.onclose = event => {
        if (state.closedEarly) return
        state.reconnects++
        setTimeout(dial, 300 + Math.random() * 700)
        if (event.code !== 1012 && event.code !== 1006) fail('ws-close-' + event.code)
      }
      ws.onmessage = event => void onFrame(JSON.parse(String(event.data)))
    }
    const onFrame = async (frame: any) => {
        if (frame.t === 'ready') return readied()
        if (frame.t === 'evicted') { state.evicted++; ack(frame.rseq); return }
        if (!frame.envelope) { if (frame.t === 'error') fail('ws-frame-error'); return }
        const at = now()
        state.frames++
        state.last = at
        ack(frame.rseq)
        if (seqs.has(frame.envelope.seq)) { state.repeats++; return }
        seqs.add(frame.envelope.seq)
        let m: any
        try { m = await open({ key: p.key, envelope: frame.envelope, expectedFrom: 'computer', self: p.deviceId }) } catch { fail('open-failed'); return }
        if (m.type === 'turn.delta' && m.text) { text += m.text; texts.push({ at, length: text.length }) }
        if (m.type === 'step.update') steps.add(m.sessionId + '/' + m.stepId)
        if (m.type === 'decision.resolved') resolved.set(m.decisionId, at)
        if (m.type === 'decision.request' && answers) {
          requested.set(m.decisionId, at)
          await sleep(50 + Math.random() * 200) // a person's thumb
          if (resolved.has(m.decisionId)) return
          const answer = { v: 1, type: 'decision.answer', sessionId: m.sessionId, decisionId: m.decisionId, choiceIds: ['yes'] }
          send(await seal({ key: p.key, room: computer.room.room, from: p.deviceId, to: 'computer', seq: ++seq, payload: answer }))
        }
    }
    dial()
    return { p, get ws() { return ws }, ready, texts, getText: () => text, steps, requested, resolved, state, seqs }
  }

  async function makeComputer(index: number) {
    const counts = { relay: 0, helper: 0, leases: 0 }
    const receipted: { to: string; seq: number }[] = []
    const { $, store } = fakeEngine({ local, counts, children: helpers, helperBin: options.via === 'helper' ? options.helperBin : undefined })
    const rawFetch = $.http.fetch
    $.http.fetch = async (input: string, init: any) => {
      requests++
      const sent = now()
      const kind = kindOf(input)
      const timed = () => { const list = timings.get(kind) ?? []; list.push(Math.round(now() - sent)); timings.set(kind, list) }
      try {
        const r = await rawFetch(input, init)
        timed()
        if (!r.ok) fail('http-' + r.status + ' ' + kind)
        // A send the relay answered has its receipt, and one the helper took is its to deliver:
        // each envelope in it must reach its phone.
        if (r.ok && (kind === '/v1/rooms/:room/send' || kind === 'helper /v1/send')) {
          for (const e of [JSON.parse(init.body)].flat()) if (e.to !== 'computer') receipted.push({ to: e.to, seq: e.seq })
        }
        return r
      } catch (e) { timed(); fail('http-throw ' + String((e as Error).name) + ' ' + kind); throw e }
    }
    const identity = createIdentity($)
    const room = await makeRoom($, local, spec.data, ELSEWHERE, undefined, options.key)
    const devices: Device[] = []
    const pairedDevices = []
    for (let d = 0; d < options.devices; d++) {
      const g = index * options.devices + d
      const isOpen = !(options.closed === 'half' && g % 2 === 1)
      pairedDevices.push({ isOpen, p: await pairPhone(identity, local, ELSEWHERE, room, `c${index}-d${d}`, isOpen ? Date.now() : Date.now() - 3_600_000) })
    }
    const ping = () => Promise.all(pairedDevices.filter(x => x.isOpen).map(x => recordPing($, x.p.deviceId, x.p.ticketId)))
    await ping()
    const self = { room, index }
    const opened = pairedDevices.filter(x => x.isOpen).map(x => makeDevice(self, x.p, true))
    const closed = pairedDevices.filter(x => !x.isOpen).map(x => x.p)
    return { index, $, store, identity, room, opened, closed, ping, errorsAt: 0, receipted }
  }

  const computers: Computer[] = []
  for (let i = from; i < to; i++) computers.push(await makeComputer(i))
  await Promise.all(computers.flatMap(c => c.opened.map(d => d.ready)))

  const runs = computers.map(c => {
    const transport = createTransport(c.$, c.identity, ELSEWHERE)
    const writer = relayLink({ now: Date.now, after: (ms: number, fn: () => void) => c.$.clock.after(ms, fn) }, () => true,
      batch => transport.send(batch), () => transport.textPace())
    const permission = permissionTransport(c.$, ELSEWHERE, c.identity, transport.keys)
    const sessionId = 's' + c.index
    const decisions = new Map<string, { sentAt: number; takenAt?: number; by?: string; late: number }>()
    const run = { c, transport, writer, permission, sessionId, decisions, text: '', chunks: [] as { at: number; end: number }[], tools: [] as string[],
      handedToComputer: 0, decisionNo: 0 }
    return run
  })
  type Run = typeof runs[number]
  const isPending = (r: Run) => [...r.decisions.values()].some(d => !d.by)
  async function receive(r: Run, deviceId: string, message: Message) {
    if (message.type !== 'decision.answer') return
    const decision = r.decisions.get(message.decisionId)
    if (!decision) return
    if (decision.by) { decision.late++; return } // first answer wins (mirror/approvals.ts)
    decision.by = deviceId
    decision.takenAt = now()
    await r.permission.send({ v: 1, type: 'decision.resolved', sessionId: r.sessionId, decisionId: message.decisionId, answeredBy: deviceId } as Message)
  }

  // The mod's own cadence: open phones ping every 20 s, pace and poll each second.
  const timers: ReturnType<typeof setInterval>[] = []
  for (const r of runs) {
    timers.push(setInterval(() => void r.c.ping().catch(() => {}), 20_000))
    timers.push(setInterval(() => {
      void (async () => {
        await r.transport.pace(isPending(r) ? 1000 : 3000)
        await r.transport.poll(r.sessionId, isPending(r) ? 1000 : 3000, (id: string, m: Message) => receive(r, id, m))
      })().catch(() => fail('poll-failed'))
    }, 1000))
  }
  // With helpers: every computer's socket connected before the clock starts.
  const isLive = (c: Computer) => (c.store.get('socket.state.' + ELSEWHERE)?.value as { live?: boolean } | undefined)?.live
  for (let i = 0; options.via === 'helper' && i < 600 && !computers.every(isLive); i++) await sleep(100)
  if (options.via === 'helper' && !computers.every(isLive)) throw new Error('helper sockets did not connect: ' + computers.filter(c => !isLive(c)).length)
  await sleep(1500)

  // Ready: wait for the driver's go.
  console.log(JSON.stringify({ ready: true, pid: process.pid, helpers: helpers.map(h => h.pid) }))
  const driverLines = createInterface({ input: process.stdin })[Symbol.asyncIterator]()
  await driverLines.next()

  const cpuBefore = process.cpuUsage()
  lag.enable()
  const started = now()
  const tickers = runs.map(r => setInterval(() => {
    const decisionId = `d${r.c.index}-${r.decisionNo++}`
    r.decisions.set(decisionId, { sentAt: now(), late: 0 })
    void r.permission.send({ v: 1, type: 'decision.request', sessionId: r.sessionId, decisionId, kind: 'tool', text: 'Run ls',
      choices: [{ choiceId: 'yes', label: 'Yes' }, { choiceId: 'no', label: 'No' }] } as Message).catch(() => { r.handedToComputer++ })
  }, options.decideEvery * 1000))

  await Promise.all(runs.map(async r => {
    await sleep(Math.random() * 1000) // computers do not start in step
    let block = 0
    let blockStarted = now()
    while (now() - started < options.seconds * 1000) {
      const piece = randomBytes(8).toString('hex').slice(0, 4 + Math.floor(Math.random() * 10))
      r.text += piece
      r.chunks.push({ at: now(), end: r.text.length })
      r.writer.link.paced({ v: 1, type: 'turn.delta', sessionId: r.sessionId, rowId: r.sessionId + '-block-' + block, text: piece } as any, r.sessionId + '-turn')
      await sleep(20 + Math.random() * 40)
      if (now() - blockStarted > 1500 + Math.random() * 1000) {
        r.writer.link.endBlock(r.sessionId + '-block-' + block)
        const stepId = 'tool-' + block
        r.tools.push(r.sessionId + '/' + stepId)
        r.writer.link.now({ v: 1, type: 'step.update', sessionId: r.sessionId, stepId, text: 'Read', status: 'running' } as any)
        block += 1
        blockStarted = now()
      }
    }
    r.writer.link.endTurn(r.sessionId + '-turn')
  }))
  tickers.forEach(clearInterval)
  const cpu = process.cpuUsage(cpuBefore)
  lag.disable()
  console.log(JSON.stringify({ streamed: true, cpuMs: Math.round((cpu.user + cpu.system) / 1000), seconds: (now() - started) / 1000, rssMb: Math.round(process.memoryUsage().rss / 2 ** 20) }))
  // The helpers end with this process: the driver reads their use first.
  await driverLines.next()

  const devices = runs.flatMap(r => r.c.opened.map(d => ({ r, d })))
  const isDone = () => devices.every(({ r, d }) => d.getText() === r.text && [...r.decisions.keys()].every(id => d.resolved.has(id)))
  for (let i = 0; i < 200 && !isDone(); i++) await sleep(100)

  // Closed devices open once at the end: what the relay kept for them.
  let storedForClosed = 0
  for (const r of runs) {
    for (const p of r.c.closed) {
      const reader = makeDevice({ room: r.c.room, index: r.c.index }, p, false)
      await reader.ready
      while (now() - reader.state.last < 1000) await sleep(200)
      storedForClosed += reader.state.frames
      reader.state.closedEarly = true
      reader.ws.close()
    }
  }

  // Samples: one delay per chunk per open device, two pointers since both lists are in order.
  const delays: number[] = []
  let worstDeviceP95 = 0
  let missing = 0
  for (const { r, d } of devices) {
    const own: number[] = []
    let k = 0
    for (const c of r.chunks) {
      while (k < d.texts.length && d.texts[k]!.length < c.end) k++
      if (k < d.texts.length) own.push(d.texts[k]!.at - c.at); else missing++
    }
    delays.push(...own)
    own.sort((a, b) => a - b)
    worstDeviceP95 = Math.max(worstDeviceP95, own[Math.floor(0.95 * own.length)] ?? 0)
  }
  const allDecisions = runs.flatMap(r => [...r.decisions.entries()].map(([id, x]) => ({ r, id, x })))
  const clear = allDecisions.flatMap(({ r, id, x }) => r.c.opened.map(d => (d.resolved.get(id) ?? NaN) - (x.takenAt ?? NaN)))
  const result = {
    computers: runs.length, devicesOpen: devices.length,
    delays: delays.map(Math.round), worstDeviceP95: Math.round(worstDeviceP95), unmatchedChunks: missing,
    complete: devices.every(({ r, d }) => d.getText() === r.text && r.tools.every(t => d.steps.has(t))),
    incompleteDevices: devices.filter(({ r, d }) => d.getText() !== r.text || !r.tools.every(t => d.steps.has(t))).length,
    // Over HTTP a receipt is the answer to a send: every receipted envelope to an open phone must have reached it.
    receipted: runs.reduce((n, r) => n + r.c.receipted.length, 0),
    receiptedNotDelivered: runs.reduce((n, r) => n + r.c.receipted.filter(({ to, seq }) => {
      const d = r.c.opened.find(o => o.p.deviceId === to)
      return d !== undefined && !d.seqs.has(seq)
    }).length, 0),
    repeats: devices.reduce((n, { d }) => n + d.state.repeats, 0),
    reconnects: devices.reduce((n, { d }) => n + d.state.reconnects, 0),
    evicted: devices.reduce((n, { d }) => n + d.state.evicted, 0),
    decisions: {
      n: allDecisions.length, takenOnce: allDecisions.every(({ x }) => x.by), handedToComputer: runs.reduce((n, r) => n + r.handedToComputer, 0),
      untaken: allDecisions.filter(({ x }) => !x.by).length,
      requestEverywhere: allDecisions.every(({ r, id }) => r.c.opened.every(d => d.requested.has(id) || d.resolved.has(id))),
      clearedEverywhere: allDecisions.every(({ r, id }) => r.c.opened.every(d => d.resolved.has(id))),
      notCleared: allDecisions.filter(({ r, id }) => !r.c.opened.every(d => d.resolved.has(id))).length,
      lateAnswersIgnored: allDecisions.reduce((n, { x }) => n + x.late, 0),
      clearAfterTaken: clear.filter(Number.isFinite).map(Math.round),
    },
    errors: Object.fromEntries(errors), timings: Object.fromEntries(timings), requests, socketMessages, storedForClosed,
    lagMs: { p50: Math.round(lag.percentile(50) / 1e6), p99: Math.round(lag.percentile(99) / 1e6), max: Math.round(lag.max / 1e6) },
  }
  writeFileSync(spec.result, JSON.stringify(result))
  timers.forEach(clearInterval)
  for (const r of runs) await r.transport.close()
  for (const { d } of devices) { d.state.closedEarly = true; d.ws.close() }
  for (const h of helpers) h.kill()
  process.exit(0)
}

// ---------------------------------------------------------------- driver

const stats = (values: number[]) => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b)
  const q = (p: number) => Math.round(sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? NaN)
  return { n: sorted.length, p50: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1) }
}

/** CPU milliseconds, working set and peak working set (Windows), by process id. */
async function usage(ids: number[]) {
  const script = `Get-Process -Id ${ids.join(',')} | ForEach-Object { '{0} {1} {2} {3}' -f $_.Id,$_.TotalProcessorTime.TotalMilliseconds,$_.WorkingSet64,$_.PeakWorkingSet64 }`
  const ps = spawn('pwsh', ['-NoProfile', '-Command', script], { stdio: ['ignore', 'pipe', 'ignore'] })
  let out = ''
  ps.stdout.on('data', d => { out += String(d) })
  await new Promise(res => ps.once('close', res))
  return new Map(out.split('\n').map(line => line.trim()).filter(Boolean).map(line => {
    const [id, cpu, ws, peak] = line.split(' ').map(Number)
    return [id!, { cpu: cpu!, mb: Math.round(ws! / 2 ** 20), peakMb: Math.round(peak! / 2 ** 20) }] as const
  }))
}

/** A background tool process on Windows can be throttled for tens of seconds; the relay and generator should not be. */
function raise(pid: number | undefined) {
  try { if (pid) setPriority(pid, constants.priority.PRIORITY_HIGH) } catch {}
}

const freePort = () => new Promise<number>(res => {
  const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as { port: number }; s.close(() => res(port)) })
})

async function startWorkerRelay(work: string, lift: boolean) {
  const relayDir = process.env.AFAR_RELAY_DIR!
  const require = createRequire(join(relayDir, 'package.json'))
  const wranglerManifest = require.resolve('wrangler/package.json')
  const cli = resolve(dirname(wranglerManifest), require(wranglerManifest).bin.wrangler)
  const dist = join(work, 'dist')
  const built = spawnSync(process.execPath, [cli, 'deploy', '--dry-run', '--outdir', dist], { cwd: relayDir, encoding: 'utf8' })
  if (built.status !== 0) throw new Error('wrangler dry run failed: ' + built.stderr)
  const code = readFileSync(join(dist, 'index.js'), 'utf8')
  mkdirSync(join(work, 'data'), { recursive: true }); mkdirSync(join(work, 'web'), { recursive: true })
  writeFileSync(join(work, 'index.js'), code)
  copyFileSync(join(relayDir, 'deploy', 'workerd.capnp'), join(work, 'workerd.capnp'))
  const workerdManifest = createRequire(wranglerManifest)('workerd')
  const bin: string = workerdManifest.default
  const port = await freePort()
  const child = spawn(bin, ['serve', '--experimental', '--socket-addr', `http=127.0.0.1:${port}`, 'workerd.capnp'], {
    cwd: work, stdio: ['ignore', 'ignore', 'pipe'],
    // relay/Dockerfile's defaults. Every generated computer is 127.0.0.1, one address, so its room limit is lifted.
    env: { ...process.env, DAILY_REQUEST_BUDGET: '0', ROOM_DAILY_BUDGET: '0', ALLOWED_APP_ORIGINS: '', TURN_MONTHLY_GB_STOP: '800',
      ...(lift && { RELAY_ROOMS_PER_HOUR: '0' }) },
  })
  const stderr: string[] = []
  child.stderr!.on('data', d => stderr.push(String(d)))
  const local = `http://127.0.0.1:${port}`
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(local + '/v1/info')).ok) return { child, local, stderr } } catch {}
    await sleep(200)
  }
  throw new Error('workerd did not start: ' + stderr.join(''))
}

async function startHomeRelay(bin: string, work: string) {
  const data = join(work, 'data'); mkdirSync(data, { recursive: true })
  // A team relay's caps: one person's (64 rooms, 256 connections) hold 64 computers at most.
  const child = spawn(bin, ['relay', 'serve', '--team', '--port', '0', '--data', data, '--allow-origin', 'http://127.0.0.1:5174'],
    { stdio: ['ignore', 'pipe', 'inherit'] })
  const port: number = await new Promise(res => createInterface({ input: child.stdout! }).on('line', l => {
    try { const e = JSON.parse(l); if (e.type === 'ready') res(e.port) } catch {}
  }))
  return { child, local: `http://127.0.0.1:${port}`, stderr: [] as string[], data }
}

/** Creates rooms directly until the relay refuses: where the per-address and per-relay limits sit. */
async function probeRooms(local: string, secret: string | undefined, count: number) {
  const refusals = new Map<string, number>()
  let firstRefused: number | undefined
  for (let i = 0; i < count; i++) {
    const r = await fetch(local + '/v1/rooms', { method: 'POST',
      headers: { 'content-type': 'application/json', ...(secret && { 'x-afar-local-secret': secret }) },
      body: JSON.stringify({ computerTokenHash: Buffer.from(randomBytes(32)).toString('base64url') }) })
    if (!r.ok) {
      const key = r.status + ' ' + (await r.text()).slice(0, 60)
      refusals.set(key, (refusals.get(key) ?? 0) + 1)
      firstRefused ??= i + 1
    }
  }
  return { attempted: count, firstRefused, refusals: Object.fromEntries(refusals) }
}

/** Round trip of each kind of request, over every shard. */
function requestMs(shardsOut: any[]) {
  const kinds = new Map<string, number[]>()
  for (const s of shardsOut) for (const [k, v] of Object.entries(s.timings as Record<string, number[]>)) kinds.set(k, [...(kinds.get(k) ?? []), ...v])
  return Object.fromEntries([...kinds].map(([k, v]) => [k, stats(v)]))
}

async function driver() {
  const [kind = 'worker', ...rest] = process.argv.slice(2)
  const args = new Map<string, string>()
  const flags = new Set<string>()
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i]!
    if (!a.startsWith('--')) continue
    if (['--no-lift', '--probe'].includes(a)) flags.add(a); else args.set(a, rest[++i]!)
  }
  const helperBin = args.get('--helper') ?? args.get('--core')
  if (kind !== 'worker' && kind !== 'home') throw new Error('first argument: worker or home (with --core <afar-core>)')
  const options: Options = {
    kind, computers: Number(args.get('--computers') ?? 10), devices: Number(args.get('--devices') ?? 3),
    closed: args.get('--closed') === 'half' ? 'half' : 'none', seconds: Number(args.get('--seconds') ?? 30),
    decideEvery: Number(args.get('--decide-every') ?? 8), shards: 0, coreBin: args.get('--core'), lift: !flags.has('--no-lift'),
    via: args.get('--via') === 'http' || !helperBin ? 'http' : 'helper', helperBin,
    url: args.get('--url'), key: args.get('--key') ?? process.env.RELAY_ACCESS_KEY,
  }
  options.shards = Number(args.get('--shards') ?? Math.max(1, Math.ceil(options.computers / 10)))
  const work = mkdtempSync(join(args.get('--tmp') ?? tmpdir(), 'afar-relay-load-'))
  // `--url`: a relay already running elsewhere (another machine, a VM), measured from outside only.
  const relay: { child?: ChildProcess; local: string; stderr: string[]; data?: string } = options.url
    ? { local: options.url.replace(/\/$/, ''), stderr: [] }
    : kind === 'worker' ? await startWorkerRelay(work, options.lift) : await startHomeRelay(options.coreBin!, work)
  const secret = kind === 'home' && !options.url ? readFileSync(join(work, 'data', 'local-secret'), 'utf8').trim() : undefined
  const relayPid = relay.child?.pid ?? -1
  raise(process.pid); raise(relay.child?.pid)
  try {
    if (flags.has('--probe')) {
      console.log(JSON.stringify({ kind, probe: await probeRooms(relay.local, secret, options.computers) }))
      return
    }
    const scriptPath = process.argv[1]!
    const per = Math.ceil(options.computers / options.shards)
    const children: { child: ChildProcess; result: string; lines: string[]; waiters: Map<string, () => void>; exited: number | null | undefined }[] = []
    for (let s = 0; s < options.shards; s++) {
      const from = s * per, to = Math.min(options.computers, from + per)
      if (from >= to) break
      const result = join(work, `shard-${s}.json`)
      const spec = JSON.stringify({ local: relay.local, data: 'data' in relay ? relay.data : undefined, from, to, options, result })
      // Helpers' data folders go under the run's folder, not the system's temp.
      const child = spawn(process.execPath, [scriptPath], { env: { ...process.env, AFAR_LOAD_SHARD: spec, TEMP: work, TMP: work },
        stdio: ['pipe', 'pipe', 'inherit'] })
      const entry = { child, result, lines: [] as string[], waiters: new Map<string, () => void>(), exited: undefined as number | null | undefined }
      child.once('exit', code => { entry.exited = code })
      createInterface({ input: child.stdout! }).on('line', line => {
        entry.lines.push(line)
        try { const j = JSON.parse(line); for (const k of Object.keys(j)) entry.waiters.get(k)?.() } catch {}
      })
      raise(child.pid)
      children.push(entry)
    }
    const reached = (key: string) => Promise.all(children.map(c => new Promise<void>((res, rej) => {
      if (c.lines.some(l => l.includes(`"${key}"`))) return res()
      if (c.exited !== undefined) return rej(new Error('shard exited early ' + c.exited + ' ' + c.lines.join('|')))
      c.waiters.set(key, res)
      c.child.once('exit', code => rej(new Error('shard exited early ' + code + ' ' + c.lines.join('|'))))
    })))
    await reached('ready')
    const helperIds: number[] = children.flatMap(c => JSON.parse(c.lines.find(l => l.includes('"ready"'))!).helpers)
    const ids = [relayPid, ...children.map(c => c.child.pid!), ...helperIds].filter(id => id > 0)
    const before = await usage(ids)
    const t0 = now()
    for (const c of children) c.child.stdin!.write('go\n')
    // `--disrupt "<command>" --disrupt-after <s>`: stop or kill the relay mid-stream (a restart, kill -9).
    const disrupted: { atS?: number; exit?: number | null; tookMs?: number } = {}
    const disrupt = args.get('--disrupt')
    if (disrupt) {
      setTimeout(() => {
        const t = now()
        disrupted.atS = Math.round((t - t0) / 1000)
        disrupted.exit = spawnSync(disrupt, { shell: true, stdio: 'ignore' }).status
        disrupted.tookMs = Math.round(now() - t)
      }, Number(args.get('--disrupt-after') ?? 10) * 1000)
    }
    // The relay's CPU every few seconds: a flat line near one core means its thread is the limit.
    const timeline: number[] = []
    let last = before.get(relayPid)?.cpu ?? 0
    let lastAt = now()
    const sampler = setInterval(() => relayPid > 0 && void usage([relayPid]).then(m => {
      const u = m.get(relayPid)
      if (u) { timeline.push(+((u.cpu - last) / (now() - lastAt)).toFixed(2)); last = u.cpu; lastAt = now() }
    }), 4000)
    await reached('streamed')
    clearInterval(sampler)
    const elapsed = (now() - t0) / 1000 // the driver sees it a moment late; the shards' own `seconds` are exact
    const after = await usage(ids)
    for (const c of children) c.child.stdin!.write('measured\n')
    await Promise.all(children.map(c => c.exited !== undefined ? undefined : new Promise<void>(res => c.child.once('exit', () => res()))))
    const shardsOut = children.map(c => JSON.parse(readFileSync(c.result, 'utf8')))
    const streamed = children.map(c => JSON.parse(c.lines.find(l => l.includes('"streamed"'))!))
    const delta = (pid: number) => { const a = before.get(pid), b = after.get(pid); return a && b ? { cpuS: +((b.cpu - a.cpu) / 1000).toFixed(1), avgCores: +((b.cpu - a.cpu) / 1000 / elapsed).toFixed(2), mb: b.mb, peakMb: b.peakMb } : undefined }
    const generatorCpuS = streamed.reduce((n, s) => n + s.cpuMs, 0) / 1000
    const sum = (f: (s: any) => number) => shardsOut.reduce((n, s) => n + f(s), 0)
    const errors: Record<string, number> = {}
    for (const s of shardsOut) for (const [k, v] of Object.entries(s.errors as Record<string, number>)) errors[k] = (errors[k] ?? 0) + v
    const delays = shardsOut.flatMap(s => s.delays as number[])
    const clear = shardsOut.flatMap(s => s.decisions.clearAfterTaken as number[])
    const relayUse = delta(relayPid)
    const helperUse = helperIds.map(delta).filter(Boolean) as NonNullable<ReturnType<typeof delta>>[]
    console.log(JSON.stringify({
      kind, via: options.via, ...(disrupt && { disrupted }), computers: options.computers, devicesEach: options.devices, closed: options.closed, seconds: Math.round(elapsed),
      shards: children.length, decideEverySeconds: options.decideEvery,
      devicesOpen: sum(s => s.devicesOpen), devicesClosed: options.computers * options.devices - sum(s => s.devicesOpen),
      delayMs: { ...stats(delays), worstDeviceP95: Math.max(...shardsOut.map(s => s.worstDeviceP95)) },
      complete: shardsOut.every(s => s.complete), incompleteDevices: sum(s => s.incompleteDevices), repeats: sum(s => s.repeats),
      phoneReconnects: sum(s => s.reconnects), evictedNotices: sum(s => s.evicted),
      receipted: sum(s => s.receipted), receiptedNotDelivered: sum(s => s.receiptedNotDelivered),
      unmatchedChunks: sum(s => s.unmatchedChunks),
      decisions: {
        n: sum(s => s.decisions.n), takenOnce: shardsOut.every(s => s.decisions.takenOnce), untaken: sum(s => s.decisions.untaken),
        handedToComputer: sum(s => s.decisions.handedToComputer), clearedEverywhere: shardsOut.every(s => s.decisions.clearedEverywhere),
        notCleared: sum(s => s.decisions.notCleared), requestEverywhere: shardsOut.every(s => s.decisions.requestEverywhere),
        lateAnswersIgnored: sum(s => s.decisions.lateAnswersIgnored), clearAfterTakenMs: stats(clear),
      },
      relay: { ...relayUse, coresPer4s: timeline }, generator: { cpuS: +generatorCpuS.toFixed(1), avgCores: +(generatorCpuS / elapsed).toFixed(2),
        loopLagMs: shardsOut.map(s => s.lagMs), rssMbTotal: streamed.reduce((n, s) => n + s.rssMb, 0) },
      helpers: { n: helperUse.length, cpuS: +helperUse.reduce((n, h) => n + h.cpuS, 0).toFixed(1), mbTotal: helperUse.reduce((n, h) => n + h.mb, 0) },
      requests: sum(s => s.requests), socketMessages: sum(s => s.socketMessages), storedForClosed: sum(s => s.storedForClosed),
      errors, requestMs: requestMs(shardsOut),
    }))
  } finally {
    relay.child?.kill()
    if (relay.stderr.length) console.error('relay stderr:', relay.stderr.join('').slice(0, 2000))
  }
}

if (shardEnv) await shard(JSON.parse(shardEnv)); else { await driver(); process.exit(0) }
