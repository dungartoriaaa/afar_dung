// What the relay measurements (stream-delay.ts, many-devices.ts) share: a real
// relay on 127.0.0.1 (afar-core relay serve), a room made with its local
// secret, phones paired straight into it, and a fake `$` with an in-memory
// versioned store, real timers, real processes and fetch. A relay elsewhere is
// the same relay under another name (https://relay.test), mapped at the `$`
// boundary, so the mod takes its non-loopback paths.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { ACCEPTED_KEY } from '../src/browser/helper-trust'
import type { createIdentity } from '../src/identity/index'
import { createTicket, derivePairing, exportPublicKey, generateKeyPair } from '../src/vendor/deps.js'

export const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
export const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64url')
const hash = (b: Uint8Array) => b64(createHash('sha256').update(b).digest())
export const ELSEWHERE = 'https://relay.test'
/** A second relay elsewhere, for phones routed to another relay than the one in use (many-devices.ts). */
export const ELSEWHERE_TOO = 'https://relay-two.test'

/** A relay on loopback; `again` starts it once more on the port and data of one stopped (a relay restart, pair-paths.ts). */
export async function startRelay(helperBin: string, again?: { port: number; data: string }) {
  const data = again?.data ?? mkdtempSync(join(tmpdir(), 'afar-measure-relay-'))
  const child = spawn(helperBin, ['relay', 'serve', '--port', String(again?.port ?? 0), '--data', data, '--allow-origin', 'http://127.0.0.1:5174'])
  const port: number = await new Promise(resolve => createInterface({ input: child.stdout! }).on('line', l => {
    try { const e = JSON.parse(l); if (e.type === 'ready') resolve(e.port) } catch {}
  }))
  return { child, data, local: `http://127.0.0.1:${port}` }
}

/**
 * Requests the mod made, by where they went: the relay, or the helper's
 * loopback API (each a socket message to the relay); and the sequence blocks
 * its writers leased (each a conditional write of one shared store key).
 */
export type Counts = { relay: number; helper: number; leases: number }

export function fakeEngine(options: { local: string; helperBin?: string; counts?: Counts; children?: ChildProcess[]; second?: string;
  relays?: Record<string, string> }) {
  const { local, helperBin, counts, children, second, relays = {} } = options
  // More relays by name (multi-path.ts): each named address goes to its loopback port.
  const named = (url: string) => Object.entries(relays).find(([name]) => url.startsWith(name))
  const toLocal = (url: string) => {
    const found = named(url)
    if (found) return url.replace(found[0], found[1])
    return second && url.startsWith(ELSEWHERE_TOO) ? url.replace(ELSEWHERE_TOO, second) : url.replace(ELSEWHERE, local)
  }
  const store = new Map<string, { value: unknown; version: number }>()
  // The helper is named on purpose here, as `afar-server.sh --core-bin` names it: accepted, so the hubs run it (helper-trust.ts).
  if (helperBin) store.set(ACCEPTED_KEY, { value: { path: helperBin }, version: 1 })
  const $ = {
    session: { version: async () => ({ version: '2.1.335' }) },
    store: {
      async get(key: string, options?: { isVersioned?: boolean }) {
        const held = store.get(key)
        return options?.isVersioned ? { value: structuredClone(held?.value), version: held?.version ?? 0 } : structuredClone(held?.value)
      },
      async set(key: string, value: unknown, condition?: { ifVersion: number }) {
        const held = store.get(key)
        if (condition && (held?.version ?? 0) !== condition.ifVersion) return { isSet: false, version: held?.version ?? 0 }
        const version = (held?.version ?? 0) + 1
        store.set(key, { value: structuredClone(value), version })
        if (counts && key === 'mirror.sequence') counts.leases++
        return condition ? { isSet: true, version } : undefined
      },
      async delete(key: string, condition?: { ifVersion: number }) {
        const held = store.get(key)
        if (condition && (held?.version ?? 0) !== condition.ifVersion) return { isDeleted: false, version: held?.version ?? 0 }
        store.delete(key)
        return condition ? { isDeleted: true, version: 0 } : undefined
      },
      async keys() { return [...store.keys()] },
    },
    clock: {
      after: (ms: number, fn: () => void) => { const t = setTimeout(fn, ms); return { cancel: () => clearTimeout(t) } },
      every: (ms: number, fn: () => void) => { const t = setInterval(fn, ms); return { cancel: () => clearInterval(t) } },
      sleep,
    },
    env: { get: async (name: string) => ({ TEMP: tmpdir(), ...(helperBin && { AFAR_CORE_BIN: helperBin }) } as Record<string, string>)[name] },
    ui: { log() {}, status() {} },
    process: {
      hookEnv: async () => ({ CLAUDE_PID: String(process.pid), CLAUDE_PLUGIN_DATA: mkdtempSync(join(tmpdir(), 'afar-measure-data-')) }),
      run: async (argv: string[]) => {
        const done = spawnSync(argv[0]!, argv.slice(1), { encoding: 'utf8' })
        return { exitCode: done.status ?? 127, stdout: done.stdout ?? '', stderr: done.stderr ?? '' }
      },
      spawn(request: { argv: readonly string[]; input?: string }) {
        const child = spawn(request.argv[0]!, request.argv.slice(1).map(toLocal))
        children?.push(child)
        child.stdin.end(request.input ?? '')
        const queue: { stream: 'stdout' | 'stderr'; text: string }[] = []
        let wake: (() => void) | undefined
        let ended = false
        child.stdout.on('data', d => { queue.push({ stream: 'stdout', text: String(d) }); wake?.() })
        child.on('exit', () => { ended = true; wake?.() })
        const done = { value: { code: 0, signal: null }, done: true as const }
        return {
          async next() {
            while (!queue.length && !ended) await new Promise<void>(r => { wake = r })
            return queue.length ? { value: queue.shift()!, done: false as const } : done
          },
          async return() { child.kill(); ended = true; wake?.(); return done },
          async throw(e: unknown) { throw e },
          [Symbol.asyncIterator]() { return this },
        }
      },
    },
    fs: { exists: async () => true, stat: async () => ({ size: 1 }) },
    http: {
      async fetch(input: string, init: { method?: string; headers?: Record<string, string>; body?: string; timeoutMs?: number }) {
        const url = toLocal(input)
        if (counts) url.startsWith(local) || (second && url.startsWith(second)) || named(input) ? counts.relay++ : counts.helper++
        const response = await fetch(url, { method: init.method ?? 'GET', headers: init.headers, body: init.body,
          signal: AbortSignal.timeout(init.timeoutMs ?? 30_000) })
        return { ok: response.ok, status: response.status, text: await response.text(), headers: {} }
      },
    },
  } as any
  return { $, store }
}

/**
 * The computer's room on the relay, saved where the mod looks for it under
 * `base`; under `id` when given, as a move makes it; with the relay's access
 * key when given.
 */
export async function makeRoom($: any, local: string, data: string | undefined, base: string, id?: string, key?: string) {
  const computerToken = randomBytes(32)
  // The relay on the computer wants its local secret to make a room; the Worker takes none (relay-load.ts).
  const secret = data && readFileSync(join(data, 'local-secret'), 'utf8').trim()
  const { room } = await fetch(local + '/v1/rooms', { method: 'POST',
    headers: { 'content-type': 'application/json', ...(secret && { 'x-afar-local-secret': secret }), ...(key && { authorization: 'Bearer ' + key }) },
    body: JSON.stringify({ computerTokenHash: hash(computerToken), ...(id && { room: id }) }) }).then(r => r.json()) as { room: string }
  await $.store.set('relay.room.' + base, { room, token: b64(computerToken) })
  return { room, computerToken }
}

/**
 * A phone paired as the mod records one, registered on the relay with its own
 * token; its pair key and token. `addedAt` over a minute ago: a phone the mod
 * no longer counts as open on its pairing screen.
 */
export async function pairPhone(identity: ReturnType<typeof createIdentity>, local: string, base: string,
  room: { room: string; computerToken: Uint8Array }, deviceId: string, addedAt = Date.now()) {
  const keys = await generateKeyPair()
  const publicKey = await exportPublicKey(keys.publicKey)
  const machine = await identity.machineKeys()
  const ticket = await createTicket({ room: room.room, relay: base, machinePublicKey: machine.publicKey })
  await identity.addDevice({ deviceId, label: deviceId, publicKey, addedAt, ticketId: ticket.ticketId, ticketSecret: ticket.secret })
  const { key } = await derivePairing({ role: 'device', ownPrivateKey: keys.privateKey, ownPublicKey: publicKey,
    peerPublicKey: machine.publicKey, ticketId: ticket.ticketId, ticketSecret: ticket.secret })
  const token = randomBytes(32)
  await fetch(`${local}/v1/rooms/${room.room}/devices`, { method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + b64(room.computerToken), 'x-afar-id': 'computer' },
    body: JSON.stringify({ deviceId, deviceTokenHash: hash(token) }) })
  return { deviceId, key, token: b64(token), ticketId: ticket.ticketId }
}
