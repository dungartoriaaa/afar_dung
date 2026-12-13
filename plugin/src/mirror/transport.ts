import type { EngineInterface } from 'claude-code'
import type { Identity } from '../contracts/identity'
import { isSharedRelay } from '../config'
import { httpRequest, isLoopbackRelay, relayBase, wireBase, type ComputerRoom } from '../bridge/http'
import { enableMirrorReader, hasPairingInterest, hubLease, ringBell } from '../bridge/hub'
import { computerInbox, pollPage, type Page } from '../bridge/inbox'
import { answeredLoad, keepLoad, type RelayLoad } from '../bridge/load'
import { mirrorOutbox } from '../bridge/outbox'
import { deviceKeyCache, mirrorPeers, samePair } from '../bridge/device-keys'
import { existingRoom, roomProvider } from '../bridge/room'
import { directCovers, directHub, directState } from '../bridge/direct'
import { sendsOnSocket, socketHub, socketState, type SocketDeps } from '../bridge/socket'
import { versionedStore } from '../compat/store'
import { BUILD_ID } from '../build'
import { heardOn, listenRelays, phonePlaces } from '../own-relay/move'
import { pathRelays, relayPaths } from '../own-relay/paths'
import { pushSender } from '../push/sender'
import type { PushDevice } from '../push/subscriptions'
import { b64urlEncode, open, parseMessage, recentMarks, type Envelope, type Message, type ReplayState } from '../vendor/deps.js'

type Receive = (deviceId: string, message: Message, pairing: string) => Promise<void | false>
type Lease = ReturnType<typeof hubLease>

/**
 * How the hub reads the room besides short polls (architecture.md, Connection
 * modes). A relay this computer runs is read by a held poll on its loopback
 * port: the poll waits for mail and costs nothing. A relay elsewhere is read
 * on the helper's socket while it is connected (bridge/socket.ts); then the
 * hub renews its lease every SOCKET_LEASE_MS without asking the relay, and
 * polls it only every CHECK_MS, for its day's load (bridge/load.ts) and
 * anything the socket did not bring.
 */
const HELD_WAIT_S = 20
const HELD_LEASE_MS = 10_000
/** How often a session that is not the hub looks for the lease on a relay here, to read at once when it is free. */
export const TAKEOVER_MS = 1000
export const SOCKET_LEASE_MS = 5_000
const CHECK_MS = 5 * 60_000
/**
 * A relay some phone's route points to besides this one (own-relay/move.ts),
 * or a path of this computer's (own-relay/paths.ts), is read on a socket of
 * its own, which hibernates and never polls for the relay's day: a standby
 * path costs the socket's heartbeat. Without the helper it is polled this
 * often, a relay this computer runs at each read instead, on its loopback
 * port, for free.
 */
export const OTHER_POLL_MS = 60_000
/** While a decision waits, such a relay is polled this often: a phone not moved yet answers there. */
export const OTHER_DECIDING_POLL_MS = 3_000
/**
 * Each request to such a relay gives up after this: it is read on its own, so
 * a dead or slow one keeps no other relay waiting, and its read ends well
 * within its lease.
 */
const OTHER_TIMEOUT_MS = 5_000
/**
 * How often a streaming reply's text goes out (mirror/link.ts): each second by
 * HTTP to a relay elsewhere, whose requests fill its free day; twenty times a
 * second on the helper's socket (a twentieth of a request each, so a request a
 * second as by HTTP), to a relay of this computer, or when every open phone is
 * on the direct link: no more than 50 ms behind the computer.
 */
export const TEXT_PACE_MS = 1000
export const FAST_TEXT_PACE_MS = 50

/**
 * `now`: the clock reads of other relays are paced by. `build`: this
 * process's code, on each hub lease (bridge/hub.ts). `onHub`: called each
 * time this session becomes the hub.
 */
export function createTransport($: EngineInterface, identity: Identity, relayUrl: string, now: () => number = Date.now,
  build: string = BUILD_ID, onHub?: () => void) {
  const base = relayBase(relayUrl)
  const releaseReader = enableMirrorReader(base)
  const request = httpRequest($, base, true)
  const load = roomProvider($, base, request)
  const keys = deviceKeyCache()
  const peers = mirrorPeers($, identity, keys)
  const instance = b64urlEncode(crypto.getRandomValues(new Uint8Array(16)))
  const outbox = mirrorOutbox($, base, peers, load)
  // Live rows are not sent again (mirror/link.ts drops a failed batch): only decisions retry a phone its relay failed.
  const send = async (entries: Parameters<typeof outbox>[0]) => { await outbox(entries) }
  // Answers to a phone's direct-link offer go by the relay, under blocks of their own (bridge/direct.ts).
  const signalling = mirrorOutbox($, base, mirrorPeers($, identity, keys), load, true)
  let polling = false
  let closed = false
  /** This session held the hub lease at its last poll. */
  let isHub = false
  let lease: Lease | undefined
  /** When the hub last polled the relay; with the socket connected it does so only every CHECK_MS. */
  let lastRead = -Infinity
  /** Set by pace(): this session's text may go at FAST_TEXT_PACE_MS. */
  let isFastText = false
  let isCovered = false
  /** What handles a phone's message: the session's, from its latest poll; the direct link delivers through it too. */
  let handler: Receive | undefined
  /** Answers a phone's ping at once from what the session holds (answerPings). */
  let pingAnswer: ((deviceId: string) => void) | undefined
  /**
   * One phone message at a time in this process, from the relay's page or the
   * direct link: two at once would find each other's claim pending, and the
   * link's would close it.
   */
  let turn: Promise<unknown> = Promise.resolve()
  function inTurn<T>(job: () => Promise<T>): Promise<T> {
    const run = turn.then(job)
    turn = run.catch(() => {})
    return run
  }
  const direct = directHub($, base, instance, {
    room: async () => (await load()).room,
    async deliver(deviceId, value) {
      const envelope = value as Envelope | undefined
      if (!handler || !lease || envelope?.from !== deviceId) return true
      await answerAtOnce([envelope], lease)
      try {
        const receive = handler
        const current = stillHeld(lease)
        await inTurn(async () => deliver(envelope, (await load()).room, receive, current))
        return true
      } catch { return false }
    },
    async marks(deviceId) {
      const device = (await peers.devices()).find(d => d.deviceId === deviceId)
      if (!device) return []
      const state = await versionedStore($).get('mirror.replay.' + device.deviceId + '.' + device.ticketId) as ReplayState | undefined
      return state ? recentMarks(state) : []
    },
    reply: async (deviceId, message) => { await signalling([{ message, to: deviceId }]) },
  })
  /** What a socket to `relay` brought, handled in order like a poll's page while `held()` is this session's lease there. */
  function arrivals(relay: string, room: () => Promise<ComputerRoom>, held: () => Lease | undefined,
    ack: (rseq: number) => Promise<boolean>): SocketDeps['arrived'] {
    return async (messages, notices) => {
      const receive = handler
      const current = held()
      if (current) await answerAtOnce(messages.map(m => m.envelope), current)
      if (!receive || !current || !(await current.current())) return false
      const credentials = await room()
      const inbox = computerInbox($, inboxKey(relay, credentials))
      const state = await inbox.read()
      const after = Math.max(state.after, state.pendingAck)
      const page: Page = { messages: messages.filter(m => m.rseq > after).sort((a, b) => a.rseq - b.rseq),
        notices: notices.filter(n => n.rseq > after) }
      const through = page.messages.length || page.notices.length
        ? await take(relay, credentials, inbox, page, after, receive, current) : after
      if (through === undefined) return false
      // The helper takes an acknowledgement only of what it brought; anything past that is the poll's to acknowledge.
      const brought = Math.max(0, ...messages.map(m => m.rseq), ...notices.map(n => n.rseq))
      const upto = Math.min(through, brought)
      if (upto > 0 && !(await ack(upto))) return false
      if (upto > 0) await inbox.acknowledged(upto)
      return true
    }
  }
  const socket = socketHub($, base, instance, { room: load, arrived: arrivals(base, load, () => lease, rseq => socket.ack(rseq)) })
  /** Each relay keeps its own read position; the replay guard is per phone, across them all. */
  const inboxKey = (relay: string, room: ComputerRoom) => 'relay.inbox.' + relay + '/' + room.room

  /**
   * Stages and delivers one page in order; the relay cursor handled through
   * (saved as pending acknowledgement), or undefined if this session lost the
   * lease meanwhile. Phones with an open direct link hear what was handled.
   */
  async function take(relay: string, room: ComputerRoom, inbox: ReturnType<typeof computerInbox>, page: Page, after: number,
    receive: Receive, currentLease: Lease): Promise<number | undefined> {
    let through = await inbox.stage(page, after)
    const senders = new Set<string>()
    for (const frame of page.messages) {
      const isCurrent = stillHeld(currentLease)
      if (!(await isCurrent())) return undefined
      if (frame.t !== 'hello') await inTurn(() => deliver(frame.envelope, room.room, receive, isCurrent, relay))
      if (frame.t !== 'hello') senders.add((frame.envelope as Envelope | undefined)?.from ?? '')
      through = Math.max(through, frame.rseq)
    }
    if (!(await currentLease.current())) return undefined
    const handled = through > after ? await inbox.processed(through) : through
    // A phone with an open link hears what the relay brought was handled, so it can move its writes to the link.
    for (const deviceId of senders) if (direct.isOpen(deviceId)) await direct.ack(deviceId)
    return handled
  }

  /**
   * A ping answered before the page's engine calls (replay claims, presence,
   * the session's reads), each of which waits for a busy session's main
   * thread: it needs no engine data, so the hub answers it from what it holds
   * (peers, lease and session list as last read, and the room's id kept from
   * the last read). The ping is then handled as any message, and the session
   * sends only what changed. A replayed ping gets the list again, nothing more.
   */
  async function answerAtOnce(values: unknown[], held: Lease) {
    const answer = pingAnswer
    if (!answer || !roomId || !held.held()) return
    await Promise.all(values.map(async value => {
      const envelope = value as Envelope | undefined
      if (!envelope || envelope.room !== roomId || envelope.to !== 'computer') return
      const device = peers.known().find(d => d.deviceId === envelope.from)
      if (!device) return
      try {
        const payload = await open({ key: await peers.peer(device).key, envelope, expectedFrom: device.deviceId, self: 'computer' })
        const parsed = parseMessage(payload)
        if (parsed.ok && parsed.message.type === 'ping') answer(device.deviceId)
      } catch { /* Handled, or refused, as any message next. */ }
    }))
  }
  /** The room of the relay in use, kept from its last read: rooms do not change under a running hub. */
  let roomId: string | undefined
  /**
   * Whether `held` is still this session's, for each message of a page: from
   * memory while the lease it wrote is unexpired (held()), else from the store.
   */
  const stillHeld = (held: Lease) => async () => held.held() || held.current()

  /**
   * A phone's offer, candidates and goodbye, handled in order on a chain of their own. An offer waits for the
   * helper's start and its address lookup (a second or more): handled in the mail's turn, it held up the next read
   * of the relay, so a ping behind it waited. A phone with no way to link (a mobile network with no TURN) offers
   * again each time it comes back to the page.
   */
  let signals: Promise<unknown> = Promise.resolve()
  function signalBeside(deviceId: string, message: Parameters<typeof direct.signal>[1]) {
    signals = signals.then(async () => {
      if (closed) return
      await direct.signal(deviceId, message)
      // Closed while an offer started the helper: it stops with the rest.
      if (closed) direct.stop()
    }).catch(() => {})
  }

  /** `via`: the relay it came on, none for the direct link. */
  async function deliver(value: unknown, room: string, receive: Receive, isCurrent: () => Promise<boolean>, via?: string) {
    const envelope = value as Envelope | undefined
    if (!envelope || envelope.room !== room || envelope.to !== 'computer') return
    const device = (await peers.devices()).find(d => d.deviceId === envelope.from)
    if (!device) return
    const key = await peers.peer(device).key
    let payload: unknown
    try { payload = await open({ key, envelope, expectedFrom: device.deviceId, self: 'computer' }) }
    catch { return } // A bad tag or routing header must not consume a sender sequence.
    const parsed = parseMessage(payload)
    if (!parsed.ok) return
    if (!(await peers.devices()).some(d => samePair(d, device)) || !(await isCurrent())) return
    // Claim before invoking a host action. A stale hub racing a successor, or
    // an ACK lost after prompt submission, must never submit that prompt twice.
    const finish = await peers.claim(device, envelope.seq)
    if (!finish) return
    // Fresh and the phone's own: it listens on `via` now, so what goes to it goes there (own-relay/move.ts).
    if (via) await heardOn($, device.deviceId, via, base).catch(() => false)
    let delivered = true
    const message = parsed.message
    try {
      // The direct link's signalling is the hub's own, beside the mail; everything else is the session's.
      delivered = await isCurrent() && (message.type === 'rtc.offer' || message.type === 'rtc.ice' || message.type === 'rtc.bye'
        ? (signalBeside(device.deviceId, message), true)
        : await receive(device.deviceId, message, device.ticketId) !== false)
    } finally { await finish(delivered) }
    if (!delivered) throw Error('mirror delivery deferred')
  }

  /**
   * One read of the room; true once it read the relay. `isUrgent`: a phone's
   * mail is waiting (a decision's answer rang the bell), taken now even while
   * a busy relay asked for one read a minute; a decision's answer never waits
   * that minute. `isDeciding`: a decision waits, so other relays are read at
   * OTHER_DECIDING_POLL_MS.
   */
  async function poll(sessionId: string, intervalMs: number, receive: Receive, maintain?: () => Promise<void>, isUrgent = false,
    isDeciding = false) {
    if (closed || polling) return false
    polling = true
    handler = receive
    try {
      const currentLease = lease ??= hubLease($, base, sessionId + ':' + instance, 'mirror', build)
      const isHere = isLoopbackRelay(await wireBase($, base))
      const held = await currentLease.renew(isHere ? HELD_LEASE_MS : socket.isLive() ? SOCKET_LEASE_MS : intervalMs)
      if (closed) { await currentLease.release(); return false }
      // Another session holds the inbox now: this one's direct links and sockets close, and phones fall back.
      if (!held) {
        direct.stop()
        socket.stop()
        await stopOthers()
      }
      if (held && !isHub) onHub?.()
      isHub = held !== undefined
      if (!held || (held.retryAt > Date.now() && !isUrgent)) return false
      await maintain?.()
      const isPaired = (await peers.devices()).length > 0
      if (!isPaired && !(await hasPairingInterest($, base))) {
        socket.stop()
        await stopOthers()
        return false
      }
      // Phones not heard here since a move are read where they were last heard, beside this relay and never holding it up.
      await readOthers(sessionId, isHere ? HELD_LEASE_MS : socket.isLive() ? SOCKET_LEASE_MS : intervalMs, receive, isDeciding)
        .catch(() => {})
      return await readHere(currentLease, isHere, isPaired, intervalMs, receive, isUrgent)
    } finally { polling = false }
  }

  /** One read of this relay, as poll() starts it. */
  async function readHere(currentLease: Lease, isHere: boolean, isPaired: boolean, intervalMs: number, receive: Receive,
    isUrgent: boolean) {
    const room = await load()
    roomId = room.room
    // Fetched and started once a phone is paired, not for a pairing that may not finish; polls carry on until it connects.
    if (!isHere && isPaired) socket.ensure()
    const isBehind = socket.takeBehind()
    if (!isHere && socket.isLive() && !isBehind && Date.now() - lastRead < CHECK_MS) return false
    lastRead = Date.now()
    const path = '/v1/rooms/' + room.room
    const inbox = computerInbox($, inboxKey(base, room))
    const state = await inbox.read()
    async function ack(seq: number) {
      if (!(await currentLease.current())) return
      await request(path + '/send', { method: 'POST', body: JSON.stringify({ t: 'ack', rseq: seq }) }, room)
      await inbox.acknowledged(seq)
    }
    if (state.pendingAck > state.after) await ack(state.pendingAck)
    if (!(await currentLease.current())) return false
    const after = Math.max(state.after, state.pendingAck)
    // A relay of this computer holds the poll until mail comes, for free; a relay elsewhere answers at once.
    const wait = isHere ? HELD_WAIT_S : 0
    const page = pollPage(await request(path + '/poll?after=' + after + '&wait=' + wait,
      { timeoutMs: isHere ? (HELD_WAIT_S + 5) * 1000 : Math.min(10_000, intervalMs * 2) }, room), after)
    await answerAtOnce(page.messages.flatMap(frame => (frame.t === 'hello' ? [] : [frame.envelope])), currentLease)
    if (!(await currentLease.current())) return false
    const heard = answeredLoad(page)
    if (heard && await keepLoad($, base, heard)) await send([{ message: loadNotice(heard, base) }]).catch(() => {})
    if (typeof page.retryAfter === 'number' && page.retryAfter > 0) {
      await currentLease.renew(intervalMs, Date.now() + Math.min(60, page.retryAfter) * 1000)
    }
    if (!page.messages.length && !page.notices.length) return true
    const through = await take(base, room, inbox, page, after, receive, currentLease)
    if (through !== undefined && through > after) await ack(through)
    return true
  }

  /** The relays besides this one some phone's route points to, each with its own socket and hub lease. */
  type Other = { socket: ReturnType<typeof socketHub>; lease: Lease; lastRead: number }
  const others = new Map<string, Other>()
  /** The read of each such relay under way: one at a time per relay, none waiting on another. */
  const reads = new Map<string, Promise<void>>()

  function other(relay: string, sessionId: string): Other {
    const found = others.get(relay)
    if (found) return found
    const room = () => existingRoom($, relay)
    // Its own lease: a session that has not moved off it yet goes on reading it until it does, never two at once.
    const entry: Other = { lease: hubLease($, relay, sessionId + ':' + instance, 'mirror', build), lastRead: -Infinity,
      socket: socketHub($, relay, instance, { room, arrived: arrivals(relay, room, () => entry.lease, rseq => entry.socket.ack(rseq)) }) }
    others.set(relay, entry)
    return entry
  }

  async function stopOthers(keep: readonly string[] = []) {
    for (const [relay, entry] of others) {
      if (keep.includes(relay)) continue
      others.delete(relay)
      entry.socket.stop()
      await entry.lease.release().catch(() => {})
    }
  }

  /**
   * Starts a read of every other relay a phone's route points to that is not
   * being read already, and lets go of one none points to any more. `leaseMs`
   * is this relay's own: until the next poll, which may wait out a held read.
   */
  async function readOthers(sessionId: string, leaseMs: number, receive: Receive, isDeciding: boolean) {
    const [routes, devices, paths] = await Promise.all([phonePlaces($), peers.devices(), relayPaths($)])
    // Every path too, while a phone is paired: a phone whose relay fails switches to one and is heard there at once.
    const wanted = [...new Set([...listenRelays(routes, devices, base), ...(devices.length ? pathRelays(paths, base) : [])])]
    await stopOthers(wanted)
    for (const relay of wanted) {
      if (reads.has(relay)) continue
      reads.set(relay, readOther(relay, other(relay, sessionId), leaseMs, receive, isDeciding).catch(() => {})
        .finally(() => reads.delete(relay)))
    }
  }

  async function readOther(relay: string, entry: Other, leaseMs: number, receive: Receive, isDeciding: boolean) {
    // As long as this relay's own, never shorter than a held read: the next poll renews it, after that read.
    const held = await entry.lease.renew(Math.max(leaseMs, HELD_LEASE_MS))
    if (!held) {
      entry.socket.stop()
      return
    }
    // A route to a relay this computer keeps no room on is written by the relay in use (bridge/outbox.ts): nothing to read.
    const room = await existingRoom($, relay)
    entry.socket.ensure()
    const isBehind = entry.socket.takeBehind()
    if (entry.socket.isLive() && !isBehind) return
    const isHere = isLoopbackRelay(await wireBase($, relay))
    if (!isHere && !isBehind && now() - entry.lastRead < (isDeciding ? OTHER_DECIDING_POLL_MS : OTHER_POLL_MS)) return
    entry.lastRead = now()
    const request = httpRequest($, relay, true)
    const path = '/v1/rooms/' + room.room
    const inbox = computerInbox($, inboxKey(relay, room))
    const state = await inbox.read()
    async function ack(seq: number) {
      if (!(await entry.lease.current())) return
      await request(path + '/send', { method: 'POST', body: JSON.stringify({ t: 'ack', rseq: seq }), timeoutMs: OTHER_TIMEOUT_MS }, room)
      await inbox.acknowledged(seq)
    }
    if (state.pendingAck > state.after) await ack(state.pendingAck)
    const after = Math.max(state.after, state.pendingAck)
    const page = pollPage(await request(path + '/poll?after=' + after + '&wait=0', { timeoutMs: OTHER_TIMEOUT_MS }, room), after)
    if (!page.messages.length && !page.notices.length) return
    const through = await take(relay, room, inbox, page, after, receive, entry.lease)
    if (through !== undefined && through > after) await ack(through)
  }

  /**
   * How long the hub waits between reads, from the pace short polls would
   * keep; and how often this session's text goes out. `isHeld`: the next read
   * may start as soon as the last ends, since it waits for mail itself.
   */
  async function pace(shortMs: number): Promise<{ intervalMs: number; isHeld: boolean }> {
    const isHere = isLoopbackRelay(await wireBase($, base).catch(() => base))
    const isSocket = sendsOnSocket(await socketState($, base).catch(() => undefined))
    isFastText = isHere || isSocket || isCovered
    // Only the hub reads: the others look for its lease at the short pace, to take over when it lapses. On a relay
    // here, where the next hub's held read costs nothing, each second: an idle computer's pace (a minute) would
    // leave every phone's mail unread that long after the hub's session ends.
    if (!lease || !(await lease.current().catch(() => false))) return { intervalMs: isHere ? TAKEOVER_MS : shortMs, isHeld: false }
    if (isHere) return { intervalMs: 0, isHeld: true }
    return { intervalMs: socket.isLive() ? SOCKET_LEASE_MS : shortMs, isHeld: false }
  }

  const push = pushSender($, peers, async () => (await existingRoom($, base)).room)
  return { keys, push, send, poll, pace,
    /** What answers a phone's ping at once, before the hub's engine calls (answerAtOnce). */
    answerPings(answer: (deviceId: string) => void) { pingAnswer = answer },
    /** Settles once the reads of other relays under way end; poll() does not wait for them. */
    async othersRead() { await Promise.all([...reads.values()]) },
    /** Settles once the direct link's signalling taken so far is handled; poll() does not wait for it. */
    async signalled() { await signals },
    /** How often this session's streaming text goes out, as its last pace() found the way to the phones. */
    textPace: () => isFastText ? FAST_TEXT_PACE_MS : TEXT_PACE_MS,
    /** As the last directCovers() found: every open phone on its direct link, which costs the relay nothing. */
    isCovered: () => isCovered,
    /** True when every phone with Afar open has an open direct link: the relay's poll can keep the quiet pace. */
    async directCovers() {
      const [state, devices] = await Promise.all([directState($, base), peers.devices()])
      isCovered = directCovers(state, devices as PushDevice[])
      return isCovered
    },
    async close() {
      if (closed) return
      closed = true
      direct.stop()
      socket.stop()
      await stopOthers()
      releaseReader()
      await lease?.release()
    } }
}

/** What phones hear of the relay's day: a slim banner while it is busy or full, offering a relay of their own on the shared one. */
export function loadNotice(load: RelayLoad, relayUrl: string): Message {
  return { v: 1, type: 'relay.load', level: load.level, shared: isSharedRelay(relayUrl) }
}

export function permissionTransport($: EngineInterface, relayUrl: string, identity: Identity, keys: ReturnType<typeof deviceKeyCache>) {
  const base = relayBase(relayUrl)
  const request = httpRequest($, base, true)
  const pairedRoom = () => existingRoom($, base)
  // Decisions go by the relay only: its mailbox keeps them for a phone that is closed or whose link just died,
  // and they keep the relay's order with the session's own updates, which a card depends on.
  const outbox = mirrorOutbox($, base, mirrorPeers($, identity, keys), pairedRoom, true)
  // This observer only advances its private cursor. The hub owns dispatch and ACK.
  // A busy relay adds `retryAfter` to a poll it has already held, so the next held
  // poll keeps the observer at that pace; waiting longer would take a `$.clock`
  // wait, which spends the permission hook's own budget.
  async function wake(cursor: number) {
    const room = await pairedRoom()
    const inbox = computerInbox($, 'relay.inbox.' + base + '/' + room.room)
    const after = Math.max(cursor, (await inbox.read()).after)
    const path = '/v1/rooms/' + room.room + '/poll?after=' + after + '&wait=25'
    const page = pollPage(await request(path, { timeoutMs: 30_000 }, room), after)
    // Mail the hub has not taken yet: a phone opened or answered. The hub polls now, not at its pace.
    if (page.messages.length || page.notices.length) await ringBell($, base)
    return Math.max(after, ...page.messages.map(m => m.rseq), ...page.notices.map(n => n.rseq))
  }
  return { wake, send: (message: Message) => outbox([{ message }]),
    /** To one phone only, on its route: a waiting decision offered again after the phone moved (mirror/approvals.ts). */
    sendTo: (message: Message, deviceId: string) => outbox([{ message, to: deviceId }]) }
}
