import type { EngineInterface } from 'claude-code'
import { pinnedHelper, type Helper } from '../browser/core-download'
import { CORE_RELEASE } from '../browser/core-release'
import { hookEnvironment, namedHelper, pluginDataFolder } from '../browser/folders'
import { namedHelperState, noteNamedHelper } from '../browser/helper-trust'
import { privateFolder } from '../compat/files'
import { host } from '../compat/host'
import { fetchCompat } from '../compat/http'
import { versionedStore } from '../compat/store'
import { wireBase, type ComputerRoom } from './http'
import { afarLines } from '../log-lines'

// The room's WebSocket, held by Afar's helper (docs/architecture.md, Connection
// modes). The mod has no sockets, so the session holding the relay lease runs
// `afar-core serve`, which keeps one WebSocket to the room: phones' messages
// arrive on its stdout the moment the relay has them, and every session sends
// through its loopback API. An idle socket lets the room's Durable Object
// hibernate, so it costs the relay almost nothing. Without the helper (no
// build pinned for this computer, it would not start, or it is not connected),
// the hub polls the relay as before and sessions send to it by HTTP.

/**
 * Where the helper listens, as the hub that started it wrote it: `live` while
 * its socket is connected, when sessions send through it and the hub stops
 * polling.
 */
export type SocketState = { port: number; token: string; owner: string; live: boolean; at: number; refusedAt?: number }

/** What arrives on the socket, as a poll's page holds it (bridge/inbox.ts). */
export type Arrival = { rseq: number; t?: string; ticketId?: string; sealed?: string; envelope?: unknown }

/** The hub writes the state again this often; one not written for STALE_MS is a hub that ended without saying. */
const STATE_EVERY_MS = 10_000
const STALE_MS = 30_000
/**
 * The helper ends two minutes after its last heartbeat (core/src/state.rs), and at
 * once when this session ends (its stdout closes): an engine busy for a minute
 * keeps its helper, and the room's socket with it.
 */
const HEARTBEAT_MS = 5_000
/** A helper that would not start, or ended, is not started again for this long. */
const RETRY_START_MS = 30_000
/** None could be had (no build for this computer, an older Claude Code, a failed download): asked again after this long. */
const RETRY_FETCH_MS = 10 * 60_000
const READY_MS = 10_000

/**
 * After the relay refused a message (it knows no such phone: one that unpaired
 * itself), sessions send by HTTP this long, which sets that phone aside;
 * on the socket each refusal would cost a reconnect.
 */
const REFUSED_MS = 10 * 60_000

const stateKey = (base: string) => 'socket.state.' + base

/** Whether sessions send on the socket now: connected, and no refusal lately. */
export function sendsOnSocket(state: SocketState | undefined, now = Date.now()): state is SocketState {
  return state?.live === true && !(state.refusedAt !== undefined && now - state.refusedAt < REFUSED_MS)
}

export async function socketState($: EngineInterface, base: string): Promise<SocketState | undefined> {
  const state = await versionedStore($).get(stateKey(base)) as SocketState | undefined
  return state && Date.now() - state.at < STALE_MS ? state : undefined
}

let fetching: Promise<Helper> | undefined
/** Hands out the downloaded helper to whatever asks first in this process: two downloads at once would share one file. */
export async function linkHelper($: EngineInterface): Promise<Helper> {
  const named = await namedHelper($)
  return named ? { binary: named } : downloadedLinkHelper($)
}

function downloadedLinkHelper($: EngineInterface, pin = CORE_RELEASE): Promise<Helper> {
  fetching ??= pinnedHelper($, pin, true).then(helper => {
    if ('binary' in helper && (helper.downloaded || helper.fromBundle)) {
      const what = helper.downloaded ? `downloaded its helper (afar-core ${helper.downloaded}` : `set up the helper it came with (afar-core ${helper.fromBundle}`
      const line = `Afar ${what}, checked against its pinned SHA-256). ` +
        'Phones now get messages the moment they are sent, and can link straight to this computer.'
      afarLines.add(line)
      $.ui.log(line)
    }
    return helper
  }).finally(() => { fetching = undefined })
  return fetching
}

/**
 * The helper a hub starts by itself (this socket, the direct link): one
 * AFAR_CORE_BIN names only with the path and bytes the person accepted
 * (browser/helper-trust.ts), never asked about here. Until then phones keep
 * working: the pinned release when it is installed, else the relay alone.
 * The relay's update reads linkHelper itself: it asks about a named program
 * on its own (own-relay/upgrade.ts).
 */
export async function hubHelper($: EngineInterface, pin = CORE_RELEASE): Promise<Helper> {
  const named = await namedHelperState($)
  if (!named) return downloadedLinkHelper($, pin)
  if (named.accepted) return { binary: named.path }
  await noteNamedHelper($, named).catch(() => {})
  return pinnedHelper($, pin, false)
}

/** Sends envelopes on the helper's socket; true once it queued them, in order behind what it holds. */
export async function socketSend($: EngineInterface, state: SocketState, frames: object[]): Promise<boolean> {
  const answer = await call($, state, '/v1/send', frames).catch(() => undefined)
  return answer?.status === 202
}

function call($: EngineInterface, endpoint: Pick<SocketState, 'port' | 'token'>, path: string, body: unknown) {
  return fetchCompat($, `http://127.0.0.1:${endpoint.port}${path}`, {
    method: 'POST', headers: { authorization: 'Bearer ' + endpoint.token, 'content-type': 'application/json' },
    body: JSON.stringify(body), timeoutMs: 5_000,
  })
}

type Child = { ready: { port: number; token: string }; end(): void; isGone: boolean }

export type SocketDeps = {
  room(): Promise<ComputerRoom>
  /** Handles and acknowledges what arrived, in order, like a poll's page; false when the hub must read it again by poll. */
  arrived(messages: Arrival[], notices: { t: string; rseq: number }[]): Promise<boolean>
}

/**
 * The hub's helper: started the first time the hub reads the room (fetching
 * the pinned build then), stopped when this session lets go of the lease or
 * ends. Until its socket is connected, and whenever it is not, the hub polls.
 */
export function socketHub($: EngineInterface, base: string, owner: string, deps: SocketDeps) {
  let child: Child | undefined
  let starting: Promise<Child | undefined> | undefined
  /** Not started again before this time. */
  let retryAt = 0
  let beat: { cancel(): void } | undefined
  /** When the state was last written: a heartbeat after a stall writes it at once, so sessions send on the socket again. */
  let writtenAt = 0
  let live = false
  let refusedAt: number | undefined
  /** Counts stops: a start still under way when the hub let go ends its child instead of keeping it. */
  let stops = 0
  /** Set when something that arrived could not be handled: the hub reads the room by poll once to take it again. */
  let behind = false

  async function writeState() {
    const current = child
    if (!current) return
    for (;;) {
      const held = await versionedStore($).get(stateKey(base), { isVersioned: true })
      const previous = held.value as SocketState | undefined
      // A newer hub's helper took over: this one only stops.
      if (previous && previous.owner !== owner && Date.now() - previous.at < STALE_MS) return
      const state: SocketState = { ...current.ready, owner, live, at: Date.now(), ...(refusedAt !== undefined && { refusedAt }) }
      if ((await versionedStore($).set(stateKey(base), state, { ifVersion: held.version })).isSet) {
        writtenAt = state.at
        return
      }
    }
  }

  async function clearState() {
    const held = await versionedStore($).get(stateKey(base), { isVersioned: true })
    if ((held.value as SocketState | undefined)?.owner === owner) await versionedStore($).delete(stateKey(base), { ifVersion: held.version })
  }

  /** A private folder for the helper's `--data`: it keeps nothing there, and on macOS and Linux refuses one others can open. */
  async function dataFolder(): Promise<string | undefined> {
    const data = await pluginDataFolder($)
    if (!data) return undefined
    const { isWindows, separator } = await host($)
    if (isWindows) return data
    const folder = data + separator + 'link'
    return await privateFolder($, folder) ? folder : undefined
  }

  async function start(): Promise<Child | undefined> {
    if (Date.now() < retryAt) return undefined
    retryAt = Date.now() + RETRY_START_MS
    // A relay this computer runs is dialled on its loopback port, not out through Funnel and back.
    const [data, room, env, wire] = await Promise.all([dataFolder(), deps.room(), hookEnvironment($), wireBase($, base)])
    if (!data) {
      retryAt = Date.now() + RETRY_FETCH_MS
      return undefined
    }
    const helper = await hubHelper($).catch(() => ({ problem: 'unavailable' }))
    if ('problem' in helper) {
      retryAt = Date.now() + RETRY_FETCH_MS
      return undefined
    }
    let stream: ReturnType<EngineInterface['process']['spawn']>
    try {
      stream = $.process.spawn({
        argv: [helper.binary, 'serve', '--data', data, '--relay', wire, '--room', room.room, '--parent-pid', env?.CLAUDE_PID || '1'],
        // The room token goes on stdin, never in the arguments a process list shows.
        input: room.token + '\n',
      })
    } catch {
      return undefined
    }
    const started: Child = { ready: { port: 0, token: '' }, end: () => void stream.return(undefined as never).catch(() => {}), isGone: false }
    const ready = await read(stream, () => {
      started.isGone = true
      if (child === started) gone()
    })
    if (!ready) {
      started.end()
      return undefined
    }
    started.ready = ready
    return started
  }

  /** Reads stdout lines in the background: `ready` first (or nothing within READY_MS), then the helper's events in order. */
  function read(stream: ReturnType<EngineInterface['process']['spawn']>, ended: () => void): Promise<{ port: number; token: string } | undefined> {
    return new Promise(resolve => {
      let isReady = false
      const timer = $.clock.after(READY_MS, () => resolve(undefined))
      void (async () => {
        let buffer = ''
        try {
          for await (const chunk of stream) {
            if (chunk.stream !== 'stdout') continue
            buffer += chunk.text
            const events: Record<string, unknown>[] = []
            for (let end = buffer.indexOf('\n'); end >= 0; end = buffer.indexOf('\n')) {
              const line = buffer.slice(0, end)
              buffer = buffer.slice(end + 1)
              try { events.push(JSON.parse(line)) } catch { continue }
            }
            while (!isReady && events.length) {
              const event = events.shift()!
              if (event.type === 'ready' && event.protocolVersion === 1 && Number.isSafeInteger(event.port) && typeof event.token === 'string') {
                isReady = true
                timer.cancel()
                resolve({ port: event.port as number, token: event.token })
              }
            }
            // A chunk's frames go as one page, with one acknowledgement.
            if (isReady && events.length) await handle(events)
          }
        } catch { /* The child ended or could not start. */ }
        timer.cancel()
        resolve(undefined)
        if (isReady) ended()
      })()
    })
  }

  async function handle(events: Record<string, unknown>[]) {
    const messages: Arrival[] = []
    const notices: { t: string; rseq: number }[] = []
    for (const event of events) {
      if (event.type === 'connection') {
        const isLive = event.state === 'live'
        if (isLive !== live) {
          live = isLive
          await writeState().catch(() => {})
        }
      } else if (event.type === 'error' && event.code === 'relay-message') {
        refusedAt = Date.now()
        await writeState().catch(() => {})
      } else if (event.type === 'frame' && Number.isSafeInteger(event.rseq) && event.envelope) {
        messages.push({ rseq: event.rseq as number, envelope: event.envelope })
      } else if (event.type === 'notice' && Number.isSafeInteger(event.rseq) && event.notice && typeof event.notice === 'object') {
        const notice = event.notice as Arrival
        if (notice.t === 'evicted') notices.push({ t: 'evicted', rseq: event.rseq as number })
        else if (notice.t === 'hello' && typeof notice.ticketId === 'string' && typeof notice.sealed === 'string') {
          messages.push({ rseq: event.rseq as number, t: 'hello', ticketId: notice.ticketId, sealed: notice.sealed })
        }
      }
    }
    if (!messages.length && !notices.length) return
    if (!(await deps.arrived(messages, notices).catch(() => false))) behind = true
  }

  /** The child is gone (it exited, or was stopped): the hub polls again, and starts another after a while. */
  function gone() {
    child?.end()
    child = undefined
    live = false
    retryAt = Date.now() + RETRY_START_MS
    beat?.cancel()
    beat = undefined
    void clearState().catch(() => {})
  }

  /**
   * Keeps the helper's lease. A heartbeat that fails is left for the next: on
   * a computer short of CPU the answer can come after the call's wait while
   * the helper is fine, and a helper that really ended closes its stdout,
   * which ends it here (gone). The state goes out again once STATE_EVERY_MS
   * old, so the first beat after a stall makes it fresh at once.
   */
  async function heartbeat() {
    const current = child
    if (!current) return
    const answer = await call($, current.ready, '/v1/heartbeat', {}).catch(() => undefined)
    if (answer?.status !== 204 || child !== current) return
    if (Date.now() - writtenAt >= STATE_EVERY_MS) await writeState().catch(() => {})
  }

  function stop() {
    stops += 1
    if (child) void call($, child.ready, '/v1/shutdown', {}).catch(() => {})
    if (child) gone()
  }

  return {
    /** Starts the helper once, in the background; the hub polls meanwhile. */
    ensure() {
      if (child || starting) return
      const at = stops
      starting = start().then(started => {
        const isKept = started && !started.isGone && at === stops
        if (started && !isKept) {
          started.end()
          live = false
        }
        child = isKept ? started : undefined
        if (child) {
          void writeState().catch(() => {})
          beat = $.clock.every(HEARTBEAT_MS, () => void heartbeat())
        }
        return started
      }).finally(() => { starting = undefined })
    },
    /** True while the socket is connected: phones' messages arrive without polls. */
    isLive: () => live,
    /** Tells the relay everything through `rseq` was handled, which it then deletes; false if the helper would not. */
    async ack(rseq: number) {
      const helper = child
      return !!helper && (await call($, helper.ready, '/v1/ack', { rseq }).catch(() => undefined))?.status === 204
    },
    /** True once since something could not be handled: the caller reads the room by poll, which takes it again. */
    takeBehind() {
      const was = behind
      behind = false
      return was
    },
    stop,
  }
}
