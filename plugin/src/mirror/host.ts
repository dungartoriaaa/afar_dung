import type { EngineInterface } from 'claude-code'
import type { Identity } from '../contracts/identity'
import { relayBase } from '../bridge/http'
import { bellRang, hasPairingInterest } from '../bridge/hub'
import { relayLoad } from '../bridge/load'
import { createRelayClient } from '../bridge/index'
import { versionedStore } from '../compat/store'
import { expireIdlePhones, expireIfIdle } from '../devices/expire'
import { revokePhones } from '../devices/revoke'
import { sessionCommands } from './commands'
import { phoneControls } from './controls'
import { isLive, relayLink } from './link'
import { pollInterval, registry } from './registry'
import { createTransport, loadNotice } from './transport'

// The background Claude Code that `/afar keep-on` starts at login
// (launch/login-item.ts) hosts Afar alone: it takes the relay like any
// session, answers a phone's ping, project and folder lists and new-session
// requests, passes what a phone asks of a session to that session's mailbox,
// and lists no session of its own, so the phone sees this computer as there,
// with whatever sessions are open, even when none is. It runs no turn.

/** Where the running host keeps its claim: one host per computer. */
const LEASE = 'host.lease'
/** A host writes its claim this often; one silent three times as long is gone, and a waiting host takes over. */
export const HOST_BEAT_MS = 30_000
const HOST_LEASE_MS = 3 * HOST_BEAT_MS
/** What the host's relay lease and replies go under: never a session's id (those are UUIDs). */
export const HOST_ID = 'afar-host'
/** The hub's chores, as a session holding it does them: phones unused for 30 days, and mail nobody took. */
const IDLE_SWEEP_MS = 60 * 60 * 1000
const MAIL_SWEEP_MS = 5000

type Lease = { owner: string; until: number }

/** True in the host's process: its login item sets AFAR_HOST=1, and sessions it opens drop it. */
export async function isHost($: EngineInterface): Promise<boolean> {
  try {
    return (await $.env.get('AFAR_HOST')) === '1'
  } catch {
    return false
  }
}

/** Whether a host holds this computer now, as the Devices tab shows it. */
export async function hostIsRunning($: EngineInterface, now = Date.now()): Promise<boolean> {
  const lease = await versionedStore($).get(LEASE) as Lease | undefined
  return lease !== undefined && lease.until > now
}

/** Forgets the claim of a host `/afar keep-off` just stopped, which had no chance to let it go itself. */
export async function forgetHost($: EngineInterface): Promise<void> {
  await versionedStore($).delete(LEASE)
}

/** The claim one host per computer holds; a second one waits and never links while the first is alive. */
export function hostLease($: EngineInterface, owner: string) {
  return {
    /** True when this host holds the claim now: taken, renewed, or taken over from a host gone silent. */
    async take(): Promise<boolean> {
      for (;;) {
        const held = await versionedStore($).get(LEASE, { isVersioned: true })
        const lease = held.value as Lease | undefined
        const now = Date.now()
        if (lease && lease.owner !== owner && lease.until > now) return false
        const next: Lease = { owner, until: now + HOST_LEASE_MS }
        if ((await versionedStore($).set(LEASE, next, { ifVersion: held.version })).isSet) return true
      }
    },
    async release(): Promise<void> {
      const held = await versionedStore($).get(LEASE, { isVersioned: true })
      if ((held.value as Lease | undefined)?.owner === owner) await versionedStore($).delete(LEASE, { ifVersion: held.version })
    },
  }
}

/** The host's link to the relay: a session's hub duties without a session. */
export function hostLink($: EngineInterface, identity: Identity, url: string) {
  const owner = HOST_ID + ':' + crypto.randomUUID()
  const book = registry($)
  const transport = createTransport($, identity, url)
  const relay = () => createRelayClient($, identity, url)
  let ping = 0
  let shed = false
  const writer = relayLink({ now: Date.now, after: (ms, fn) => $.clock.after(ms, fn) },
    () => isLive(ping > Date.now() - 60_000, shed, transport.isCovered()), batch => transport.send(batch), () => transport.textPace())
  let ended = false
  let ticking = false
  let lastPoll = -Infinity
  let lastMailSweep = -Infinity
  let lastIdleSweep = Date.now()
  let timer: { cancel(): void } | undefined
  // No registry row is ever this owner's, so every action a phone sends is passed on to its session's mailbox.
  const summary = { sessionId: HOST_ID, title: '', status: 'idle' }
  const commands = sessionCommands($, identity, owner, {
    summary: () => summary, turn: () => undefined, ended: () => ended, active() {}, answer() {}, mode: () => undefined, setMode() {},
    ping: () => { ping = Date.now() }, send: writer.link.now, controls: phoneControls($),
    relayLoad: async () => { const load = await relayLoad($, url); return load.level === 'ok' ? undefined : loadNotice(load, url) },
    expireIfIdle: (deviceId, pairing) => expireIfIdle($, identity, relay, deviceId, pairing),
    revokePhone: async deviceId => { await revokePhones($, identity, relay(), [deviceId]) },
  })

  async function chores(time: number) {
    if (time - lastIdleSweep >= IDLE_SWEEP_MS) {
      lastIdleSweep = time
      await expireIdlePhones($, identity, relay()).catch(() => [])
    }
    if (time - lastMailSweep < MAIL_SWEEP_MS) return
    await commands.expire()
    lastMailSweep = time
  }

  async function tick() {
    if (ticking || ended) return
    ticking = true
    try {
      const time = Date.now()
      const [members, presence, pairing, rang, load] = await Promise.all([book.read(), book.presence(), hasPairingInterest($, url),
        bellRang($, url), relayLoad($, url)])
      ping = presence
      shed = load.shed
      // A terminal start a Desktop hub handed on (launch/delegate.ts): the host is a terminal Claude Code, hub or not.
      commands.serveStarts()
      // The pace a session holding the hub keeps, from what the open sessions are doing.
      // Phones on the direct link send straight to this computer, so their open app no longer needs the fast pace.
      // Asked whenever a phone is open, even while a busy relay pauses live rows: a phone on the direct link still gets them.
      const isCovered = ping > Date.now() - 60_000 && await transport.directCovers().catch(() => false)
      const fast = writer.link.present() && !isCovered
      const { intervalMs: interval, isHeld } = await transport.pace(pollInterval(fast, members.some(m => m.decisionPending),
        members.some(m => m.summary.status === 'working' || time - m.activity < 600_000), pairing))
      // Mail a permission hook saw since the last poll is taken now, even while a busy relay asked for a slower pace.
      const isRung = rang > lastPoll
      if (time - lastPoll < interval && !isRung) return
      lastPoll = time
      const read = transport.poll(HOST_ID, interval, commands.receive, () => chores(time), isRung)
      // A held poll waits for mail: ticks go on meanwhile, and the next read starts the moment it ends.
      if (isHeld) void read.then(isRead => { if (isRead) void tick().catch(() => {}) }, () => {})
      else await read
    } finally { ticking = false }
  }

  return {
    owner,
    start() {
      timer = $.clock.every(1000, () => { void tick().catch(() => {}) })
      void tick().catch(() => {})
    },
    async close() {
      ended = true
      timer?.cancel()
      try { await transport.close() } finally { await writer.close() }
    },
  }
}

type Running = { link?: ReturnType<typeof hostLink>; url: string; lease: ReturnType<typeof hostLease>; beat: { cancel(): void } }
let running: Running | undefined

/**
 * Starts hosting in this process, once: the link runs while this host holds
 * the claim, and waits while another host does. With `follow`, each beat asks
 * which relay to use, and the link moves when `/afar relay` chose another.
 */
export function startHost($: EngineInterface, identity: Identity, url: string, follow?: () => Promise<string>): void {
  if (running) return
  const lease = hostLease($, HOST_ID + ':' + crypto.randomUUID())
  const state: Running = { lease, url, beat: { cancel() {} } }
  running = state
  const check = async () => {
    const isHeld = await lease.take().catch(() => false)
    if (running !== state) return
    const wanted = follow ? await follow().catch(() => state.url) : state.url
    if (running !== state) return
    if (relayBase(wanted) !== relayBase(state.url) && state.link) {
      const link = state.link
      state.link = undefined
      await link.close().catch(() => {})
    }
    state.url = wanted
    if (isHeld && !state.link) {
      state.link = hostLink($, identity, state.url)
      state.link.start()
    } else if (!isHeld && state.link) {
      // Another host took over while this one was stalled: one link per computer.
      const link = state.link
      state.link = undefined
      await link.close().catch(() => {})
    }
  }
  state.beat = $.clock.every(HOST_BEAT_MS, () => { void check() })
  void check()
}

/** Ends hosting in this process, letting the claim go for the next host. */
export async function stopHost(): Promise<void> {
  const state = running
  running = undefined
  if (!state) return
  state.beat.cancel()
  await state.link?.close().catch(() => {})
  await state.lease.release().catch(() => {})
}
