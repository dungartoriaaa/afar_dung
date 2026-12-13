import type { EngineInterface } from 'claude-code'
import { CORE_RELEASE, type CorePin } from '../browser/core-release'
import { hookEnvironment, namedHelper } from '../browser/folders'
import { isAcceptedHelper } from '../browser/helper-trust'
import { fetchCompat } from '../compat/http'
import { versionedStore } from '../compat/store'
import type { Marks, Message } from '../vendor/deps.js'
import { ringBell } from './hub'
import { hubHelper } from './socket'

// The direct link on the computer (docs/direct-link.md). The mod has no
// sockets, so the session holding the relay lease starts `afar-core direct`,
// hands it each phone's offer (which came sealed through the relay) and reads
// the phones' envelopes from its stdout. Every session's outbox then sends a
// phone's envelopes to the helper's loopback API while that phone's link is
// open, and by the relay otherwise (bridge/outbox.ts).

/**
 * Where the helper listens and the phones it holds a link with, as the hub
 * that started it wrote them: `links` open, `dialing` answered and not open
 * yet, `quiet` open but not heard from for a few seconds (a network change,
 * an ICE restart under way).
 */
export type DirectState = {
  port: number; token: string; owner: string; links: Record<string, string>; at: number
  dialing?: Record<string, string>; quiet?: Record<string, true>
}
export type DirectPeer = { peer: string; linkId: string; state: string; ack: Marks | null }
type Rtc = Extract<Message, { type: 'rtc.offer' | 'rtc.answer' | 'rtc.ice' | 'rtc.bye' }>

/** The hub writes the state again this often; one not written for STALE_MS is a hub that ended without saying. */
const STATE_EVERY_MS = 10_000
const STALE_MS = 30_000
const HEARTBEAT_MS = 5_000
/** A helper that would not start is not tried again for this long. */
const RETRY_START_MS = 60_000
const READY_MS = 10_000

const stateKey = (base: string) => 'direct.state.' + base
/** `/afar direct off` sets it: phones are told no, and everything goes by the relay. */
export const DIRECT_OFF_KEY = 'direct.off'

export async function directState($: EngineInterface, base: string): Promise<DirectState | undefined> {
  const state = await versionedStore($).get(stateKey(base)) as DirectState | undefined
  return state && Date.now() - state.at < STALE_MS ? state : undefined
}

export async function isDirectOff($: EngineInterface): Promise<boolean> {
  return (await $.store.get(DIRECT_OFF_KEY)) === true
}

/**
 * True when every phone with Afar open now has an open direct link that is
 * heard from: their messages arrive without the relay's polls. A quiet link
 * keeps the fast pace, so an ICE restart's offer, which comes by the relay, is
 * read in time.
 */
export function directCovers(state: DirectState | undefined, devices: readonly { deviceId: string; lastPing?: number }[], now = Date.now()) {
  if (!state) return false
  const open = devices.filter(d => d.lastPing !== undefined && now - d.lastPing < 60_000)
  return open.length > 0 && open.every(d => state.links[d.deviceId] !== undefined && !state.quiet?.[d.deviceId])
}

/** Why no helper can start on this computer, when that is so: phones are then answered no, and everything goes by the relay. */
export async function directUnavailable($: EngineInterface, pin: CorePin = CORE_RELEASE): Promise<string | undefined> {
  if (await namedHelper($) || pin.version) return undefined
  return "Afar's helper (afar-core) is not on this computer yet"
}

/** The helper's loopback API: bearer token, 127.0.0.1 only, short waits. */
export function directApi($: EngineInterface, endpoint: Pick<DirectState, 'port' | 'token'>) {
  async function call(path: string, body?: object): Promise<{ status: number; body: Record<string, unknown> | undefined }> {
    const response = await fetchCompat($, `http://127.0.0.1:${endpoint.port}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { authorization: 'Bearer ' + endpoint.token, ...(body !== undefined && { 'content-type': 'application/json' }) },
      ...(body !== undefined && { body: JSON.stringify(body) }),
      timeoutMs: 5_000,
    })
    let parsed: unknown
    try { parsed = JSON.parse(response.text) } catch { parsed = undefined }
    return { status: response.status, body: parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : undefined }
  }
  return {
    /** Writes envelopes on a phone's open link; the phone's latest marks, or false when that link is not open. */
    async send(peer: string, linkId: string, frames: object[]): Promise<Marks | null | false> {
      const answer = await call('/v1/rtc/send', { peer, linkId, frames }).catch(() => undefined)
      if (answer?.status !== 200) return false
      return isMarks(answer.body?.ack) ? answer.body.ack : null
    },
    async peers(): Promise<DirectPeer[]> {
      const answer = await call('/v1/rtc/peers').catch(() => undefined)
      const list = answer?.body?.peers
      return Array.isArray(list) ? list.filter(isPeer) : []
    },
    async offer(peer: string, linkId: string, sdp: string): Promise<string | undefined> {
      const answer = await call('/v1/rtc/offer', { peer, linkId, sdp })
      return answer.status === 200 && typeof answer.body?.sdp === 'string' ? answer.body.sdp : undefined
    },
    ice: (peer: string, linkId: string, candidates: string[]) => call('/v1/rtc/ice', { peer, linkId, candidates }),
    close: (peer: string, linkId?: string) => call('/v1/rtc/close', { peer, ...(linkId && { linkId }) }),
    ack: (peer: string, linkId: string, marks: Marks) => call('/v1/rtc/ack', { peer, linkId, marks }),
    heartbeat: () => call('/v1/heartbeat', {}),
    shutdown: () => call('/v1/shutdown', {}),
  }
}

function isMarks(value: unknown): value is Marks {
  return Array.isArray(value) && value.every(pair => Array.isArray(pair) && pair.length === 2 &&
    pair.every(n => Number.isSafeInteger(n) && n >= 0))
}

function isPeer(value: unknown): value is DirectPeer {
  const p = value as Partial<DirectPeer> | null
  return !!p && typeof p.peer === 'string' && typeof p.linkId === 'string' && typeof p.state === 'string' &&
    (p.ack === null || isMarks(p.ack))
}

/** What the hub needs from its transport: the room, delivery, a phone's handled marks and a relay-only reply. */
export type HubDeps = {
  room(): Promise<string>
  /** Handles a phone's envelope as a relay frame; false when it must be sent again (the link then closes). */
  deliver(deviceId: string, envelope: unknown): Promise<boolean>
  marks(deviceId: string): Promise<Marks>
  /** Signalling goes by the relay, always, under blocks of its own (a restarting link cannot carry its own answer). */
  reply(deviceId: string, message: Rtc): Promise<void>
}

type Child = { api: ReturnType<typeof directApi>; ready: { port: number; token: string }; end(): void }

/**
 * The hub's helper: started on the first phone's offer, stopped when this
 * session lets go of the lease or ends. Its links close with it, and phones
 * fall back to the relay at once.
 */
export function directHub($: EngineInterface, base: string, owner: string, deps: HubDeps) {
  let child: Child | undefined
  let starting: Promise<Child | undefined> | undefined
  let failedAt = -Infinity
  let beat: { cancel(): void } | undefined
  /** When the state was last written: a heartbeat after a stall writes it at once. */
  let writtenAt = 0
  const links = new Map<string, string>()
  const dialing = new Map<string, string>()
  const quiet = new Set<string>()

  async function writeState() {
    const current = child
    if (!current) return
    for (;;) {
      const held = await versionedStore($).get(stateKey(base), { isVersioned: true })
      const previous = held.value as DirectState | undefined
      // A newer hub's helper took over: this one only stops.
      if (previous && previous.owner !== owner && Date.now() - previous.at < STALE_MS) return
      const state: DirectState = { ...current.ready, owner, links: Object.fromEntries(links), at: Date.now(),
        ...(dialing.size && { dialing: Object.fromEntries(dialing) }),
        ...(quiet.size && { quiet: Object.fromEntries([...quiet].map(peer => [peer, true as const])) }) }
      if ((await versionedStore($).set(stateKey(base), state, { ifVersion: held.version })).isSet) {
        writtenAt = state.at
        return
      }
    }
  }

  async function clearState() {
    const held = await versionedStore($).get(stateKey(base), { isVersioned: true })
    if ((held.value as DirectState | undefined)?.owner === owner) await versionedStore($).delete(stateKey(base), { ifVersion: held.version })
  }

  async function start(): Promise<Child | undefined> {
    if (await isDirectOff($) || Date.now() - failedAt < RETRY_START_MS) return undefined
    const env = await hookEnvironment($)
    let stream: ReturnType<EngineInterface['process']['spawn']>
    try {
      const room = await deps.room()
      const helper = await hubHelper($)
      if ('problem' in helper) { failedAt = Date.now(); return undefined }
      stream = $.process.spawn({ argv: [helper.binary, 'direct', '--parent-pid', env?.CLAUDE_PID || '1', '--room', room] })
    } catch {
      failedAt = Date.now()
      return undefined
    }
    const ready = await read(stream)
    if (!ready) {
      failedAt = Date.now()
      void stream.return(undefined as never).catch(() => {})
      return undefined
    }
    return { api: directApi($, ready), ready, end: () => void stream.return(undefined as never).catch(() => {}) }
  }

  /** Reads stdout lines in the background: `ready` first (or nothing within READY_MS), then the helper's events in order. */
  function read(stream: ReturnType<EngineInterface['process']['spawn']>): Promise<{ port: number; token: string } | undefined> {
    return new Promise(resolve => {
      let isReady = false
      const timer = $.clock.after(READY_MS, () => resolve(undefined))
      void (async () => {
        let buffer = ''
        try {
          for await (const chunk of stream) {
            if (chunk.stream !== 'stdout') continue
            buffer += chunk.text
            for (let end = buffer.indexOf('\n'); end >= 0; end = buffer.indexOf('\n')) {
              const line = buffer.slice(0, end)
              buffer = buffer.slice(end + 1)
              let event: Record<string, unknown>
              try { event = JSON.parse(line) } catch { continue }
              if (isReady) { await handle(event); continue }
              if (event.type === 'ready' && event.direct === 1 && Number.isSafeInteger(event.port) && typeof event.token === 'string') {
                isReady = true
                timer.cancel()
                resolve({ port: event.port as number, token: event.token })
              }
            }
          }
        } catch { /* The child ended or could not start. */ }
        timer.cancel()
        resolve(undefined)
        if (isReady) gone()
      })()
    })
  }

  async function handle(event: Record<string, unknown>) {
    const peer = typeof event.peer === 'string' ? event.peer : undefined
    if (!peer) return
    if (event.type === 'link' && typeof event.linkId === 'string') {
      if (event.state === 'open') {
        const isNew = links.get(peer) !== event.linkId
        links.set(peer, event.linkId)
        if (dialing.get(peer) === event.linkId) dialing.delete(peer)
        quiet.delete(peer)
        await writeState().catch(() => {})
        // At once: the phone's writer moves to the link when it sees the relay's messages handled.
        await ack(peer)
        // What the phone sent by the relay just before is read now, not at the slower pace an open link allows.
        if (isNew) await ringBell($, base).catch(() => {})
      } else if (event.state === 'quiet' && links.get(peer) === event.linkId) {
        quiet.add(peer)
        await writeState().catch(() => {})
      } else if (event.state === 'closed') {
        if (dialing.get(peer) === event.linkId) dialing.delete(peer)
        if (links.get(peer) === event.linkId) {
          links.delete(peer)
          quiet.delete(peer)
        }
        await writeState().catch(() => {})
      }
      return
    }
    if (event.type !== 'frame') return
    const delivered = await deps.deliver(peer, event.envelope).catch(() => false)
    // Not handled now (another session holds it a moment): the link closes, and the
    // phone sends it again by the relay, where the hub's retries take it.
    if (!delivered) await child?.api.close(peer).catch(() => {})
    else await ack(peer)
  }

  /** The child is gone (it exited, or was stopped). */
  function gone() {
    child?.end()
    child = undefined
    links.clear()
    dialing.clear()
    quiet.clear()
    beat?.cancel()
    beat = undefined
    void clearState().catch(() => {})
  }

  async function ensure(): Promise<Child | undefined> {
    if (child) return child
    starting ??= start().then(started => {
      child = started
      if (started) {
        void writeState().catch(() => {})
        beat = $.clock.every(HEARTBEAT_MS, () => void heartbeat())
      }
      return started
    }).finally(() => { starting = undefined })
    return starting
  }

  async function heartbeat() {
    const current = child
    if (!current) return
    // `/afar direct off` in any terminal: the links close and phones fall back now.
    if (await isDirectOff($).catch(() => false)) {
      if (child === current) stop()
      return
    }
    // One that fails is left for the next, as on the socket's helper (socket.ts): a helper
    // that really ended closes its stdout, and a slow answer on a busy computer is no reason to end links.
    const answer = await current.api.heartbeat().catch(() => undefined)
    if (answer?.status !== 204 || child !== current) return
    if (Date.now() - writtenAt >= STATE_EVERY_MS) await writeState().catch(() => {})
  }

  /** Sends the computer's handled marks for a phone over its open link. */
  async function ack(deviceId: string) {
    const linkId = links.get(deviceId)
    if (!child || !linkId) return
    const marks = await deps.marks(deviceId).catch(() => undefined)
    if (marks) await child.api.ack(deviceId, linkId, marks).catch(() => {})
  }

  function stop() {
    if (child) void child.api.shutdown().catch(() => {})
    gone()
  }

  return {
    /** A phone's offer, candidates or goodbye, read from the relay. */
    async signal(deviceId: string, message: Rtc) {
      if (message.type === 'rtc.offer') {
        if (await isDirectOff($)) return deps.reply(deviceId, { v: 1, type: 'rtc.bye', linkId: message.linkId, reason: 'off' })
        const helper = await ensure()
        // A helper named here and not accepted yet: the phone says the link waits for that, and asks again sooner.
        if (!helper) {
          const isUnaccepted = !(await isAcceptedHelper($).catch(() => true))
          return deps.reply(deviceId, { v: 1, type: 'rtc.bye', linkId: message.linkId, reason: 'unavailable',
            ...(isUnaccepted && { detail: 'unaccepted' }) })
        }
        const sdp = await helper.api.offer(deviceId, message.linkId, message.sdp).catch(() => undefined)
        // A link being set up: every outbox keeps what it relays to this phone, to write it on the link first.
        if (sdp && links.get(deviceId) !== message.linkId) {
          dialing.set(deviceId, message.linkId)
          await writeState().catch(() => {})
        }
        return deps.reply(deviceId, sdp
          ? { v: 1, type: 'rtc.answer', linkId: message.linkId, sdp }
          : { v: 1, type: 'rtc.bye', linkId: message.linkId, reason: 'failed' })
      }
      if (message.type === 'rtc.ice') await child?.api.ice(deviceId, message.linkId, message.candidates).catch(() => {})
      if (message.type === 'rtc.bye') await child?.api.close(deviceId, message.linkId).catch(() => {})
    },
    ack,
    isOpen: (deviceId: string) => links.has(deviceId),
    stop,
  }
}
