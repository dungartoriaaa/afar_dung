import type { EngineInterface } from 'claude-code'
import type { DeviceRecord } from '../contracts/identity'
import { isConnected } from '../devices/presence'
import { goesToClosedPhones } from '../mirror/link'
import type { PushDevice } from '../push/subscriptions'
import { DirectPath, seal, type Envelope, type Message } from '../vendor/deps.js'
import { directApi, directState, type DirectPeer } from './direct'
import { batchRequest, UnknownRecipient, wireBase, type ComputerRoom } from './http'
import { sendsOnSocket, socketSend, socketState } from './socket'
import { samePair, type mirrorPeers } from './device-keys'
import { existingRoom } from './room'
import { phonePlaces, routeOf } from '../own-relay/move'
import { pathsFor } from '../own-relay/paths'

const MAX_BODY = 256 * 1024
const MAX_ENTRIES = 2_000
/**
 * While a link holds messages the phone has not confirmed, the outbox looks
 * again this often, writing or not: a link that closed or stalled hands them to
 * the relay without waiting for this writer's next message.
 */
export const RECHECK_MS = 2_000
/**
 * A relay that failed a send is passed over for this long: its phones' mail
 * goes straight to their next path (own-relay/paths.ts) instead of waiting on
 * it each time, then it is tried again.
 */
export const DOWN_MS = 15_000
const encoder = new TextEncoder()
type Outbound = { message: Message; to?: string }
type Frame = Envelope & { k?: 'd' }

/**
 * Whether a phone gets an entry. The mirror's live rows (an entry for no phone
 * in particular that is not a session's state) go only to phones with Afar
 * open, which pinged within the minute (or paired within it, on its pairing
 * screen): one closed reads the thread again when it opens
 * (web/src/remote/history-asks.ts), so each row stored for it would only fill
 * the room's mailbox and cost the relay two rows written (docs/architecture.md,
 * How many devices). Decisions and signalling
 * (`relayOnly`) go to every phone they name.
 */
function reaches(entry: Outbound, device: PushDevice, relayOnly: boolean, time: number) {
  if (entry.to !== undefined) return entry.to === device.deviceId
  return relayOnly || goesToClosedPhones(entry.message) || isConnected(device.lastPing ?? device.addedAt, time)
}

// A text block has append semantics. Split long blocks without changing their
// row ID or cutting an astral character in half. Other messages are atomic.
function* parts(message: Message) {
  if (message.type !== 'turn.delta' || message.text.length < 24_000 ||
      encoder.encode(JSON.stringify(message)).length * 4 / 3 < MAX_BODY - 1024) { yield message; return }
  for (let start = 0; start < message.text.length;) {
    let end = Math.min(message.text.length, start + 24_000)
    const tail = message.text.charCodeAt(end - 1)
    if (end < message.text.length && tail >= 0xd800 && tail <= 0xdbff) end--
    yield { ...message, text: message.text.slice(start, end) }
    start = end
  }
}

/**
 * One writer's way to the phones. With `relayOnly` (signalling for the direct
 * link, and permission decisions) everything goes by the relay; otherwise a
 * phone whose direct link is open gets its envelopes there (bridge/direct.ts),
 * switching by DirectPath's rule so nothing is lost, repeated or reordered
 * across a switch. `now` is the clock DirectPath judges a stuck link by.
 */
export function mirrorOutbox($: EngineInterface, base: string, peers: ReturnType<typeof mirrorPeers>,
  load: () => Promise<ComputerRoom>, relayOnly = false, now: () => number = Date.now) {
  const https = new Map<string, ReturnType<typeof batchRequest>>()
  /**
   * To `relay` on the helper's socket for it while that is connected (bridge/socket.ts), else by HTTP, a relay this
   * computer runs by its loopback port.
   */
  async function post(relay: string, room: ComputerRoom, frames: Frame[], ahead?: Ahead) {
    const socket = await (relay === base && ahead ? ahead.socket : socketState($, relay).catch(() => undefined))
    if (sendsOnSocket(socket) && await socketSend($, socket, frames)) return
    let http = https.get(relay)
    if (!http) https.set(relay, http = batchRequest($, relay, true))
    await http(room, frames, relay === base && ahead ? await ahead.wire : undefined)
  }
  type Ahead = ReturnType<typeof readAhead>
  /**
   * The reads one send makes of the store, started together: on a busy
   * session each engine call waits for its main thread, and in a row they would
   * hold a phone's answer (a ping's session list) for that many waits. Not the
   * room, which a first load makes: read once the send has someone to reach.
   */
  function readAhead() {
    const quiet = <T>(read: Promise<T>) => read.catch(() => undefined)
    const ahead = {
      recipients: peers.recipients(), live: peers.devices(), routes: phonePlaces($),
      direct: relayOnly ? Promise.resolve(undefined) : quiet(directState($, base)),
      socket: quiet(socketState($, base)), wire: quiet(wireBase($, base)),
    }
    // Each is awaited where it is used, if at all: an early return must not leave a failure unhandled.
    for (const read of Object.values(ahead)) void (read as Promise<unknown>).catch(() => {})
    return ahead
  }
  /**
   * Each phone's relay and room for one send: its route (own-relay/move.ts), where it was last heard, else `base`.
   * A route whose room this computer no longer keeps goes to `base`.
   */
  async function routesFor(targets: readonly DeviceRecord[], ahead: Ahead) {
    const [primary, routes] = await Promise.all([load(), ahead.routes])
    const rooms = new Map<string, ComputerRoom>([[base, primary]])
    const relays = new Map<string, string>()
    // Paths are read only while a relay is passed over: with every relay up, a send costs what it did.
    const nextPaths = [...down.values()].some(until => until > now()) ? await pathsFor($, base) : undefined
    for (const device of targets) {
      let relay = routeOf(routes, device.deviceId, base)
      if (nextPaths && isDown(relay)) relay = nextPaths(device.deviceId).find(path => !isDown(path)) ?? relay
      if (!rooms.has(relay)) {
        const room = await existingRoom($, relay).catch(() => undefined)
        if (room) rooms.set(relay, room)
        else relay = base
      }
      relays.set(device.deviceId, relay)
    }
    return { rooms, relayOf: (deviceId: string) => relays.get(deviceId) ?? base }
  }
  /** Relays that failed a send lately, until when they are passed over. */
  const down = new Map<string, number>()
  const isDown = (relay: string) => (down.get(relay) ?? 0) > now()
  let dropped = new Set<string>()
  let prior: DeviceRecord[] = []
  let tail = Promise.resolve()
  let check: { cancel(): void } | undefined
  const paths = new Map<string, { record: DeviceRecord; path: DirectPath<Frame> }>()

  function pathOf(record: DeviceRecord) {
    const found = paths.get(record.deviceId)
    if (found && samePair(found.record, record)) return found.path
    const path = new DirectPath<Frame>(now, envelope => envelope.ct.length + envelope.iv.length + 160)
    paths.set(record.deviceId, { record, path })
    return path
  }

  const isWaiting = (deviceId: string) => (paths.get(deviceId)?.path.waiting ?? 0) > 0
  const isOverdue = () => [...paths.values()].some(({ path }) => path.waitedMs >= RECHECK_MS)

  /** Which phones this batch goes to over their open link, and what to send again by the relay first. */
  async function plan(targets: DeviceRecord[], ahead: Ahead) {
    const viaLink = new Map<string, { linkId: string; replay: Frame[]; frames: Frame[] }>()
    const resend: Frame[] = []
    const state = await ahead.direct
    if (!state) {
      // No helper now: anything a link took and did not confirm goes by the relay.
      for (const device of targets) {
        const path = pathOf(device)
        path.keepsTail = false
        resend.push(...path.plan(undefined).resend)
      }
      return { viaLink, resend, api: undefined }
    }
    const api = directApi($, state)
    let peerList: Promise<DirectPeer[]> | undefined
    for (const device of targets) {
      const path = pathOf(device)
      const open = state.links[device.deviceId]
      // What goes by the relay is kept for this phone's link only while one is being set up or open.
      path.keepsTail = open !== undefined || state.dialing?.[device.deviceId] !== undefined
      if (open && (path.current !== open || path.waitedMs >= RECHECK_MS)) {
        // The phone's latest marks, as the helper holds them: whether the relay's messages reached it before
        // moving, and what the link delivered before judging it stuck. A writer that paused learns them here,
        // not from its own next write; one that streams has them from each write's answer.
        const found = (await (peerList ??= api.peers())).find(p => p.peer === device.deviceId && p.linkId === open)
        if (found?.ack) path.acked(found.ack)
      }
      const step = path.plan(open)
      resend.push(...step.resend)
      if (step.close) void api.close(device.deviceId, step.close).catch(() => {})
      if (step.direct && open) viaLink.set(device.deviceId, { linkId: open, replay: step.replay, frames: [] })
    }
    return { viaLink, resend, api }
  }

  /**
   * Sends `entries`; with none, only settles what a link has held unconfirmed for RECHECK_MS. The phones whose relay
   * failed this send, for the caller to try again; it throws only when nothing reached any phone.
   */
  async function send(entries: Outbound[]): Promise<string[]> {
    const decision = entries.some(e => e.message.type === 'decision.request')
    let delivered = 0
    if (!entries.length && !isOverdue()) return []
    const ahead = readAhead()
    const records = await ahead.recipients
    if (prior.length !== records.length || prior.some(a => !records.some(b => samePair(a, b)))) dropped = new Set()
    prior = records
    const time = Date.now()
    const targets = records.filter(r => !dropped.has(r.deviceId) &&
      (entries.some(e => reaches(e, r, relayOnly, time)) || isWaiting(r.deviceId)))
    if (!targets.length) {
      if (decision) throw Error('no paired recipient available')
      return []
    }
    // Each envelope goes to exactly one relay, its phone's route, so a phone never gets one twice.
    const { rooms, relayOf } = await routesFor(targets, ahead)
    const batches = new Map<string, { frames: Frame[]; bytes: number }>()
    /** A relay that failed this send: it is not tried again for the rest of it, and the others still get theirs. */
    const failed = new Set<string>()
    /** The phones on a failed relay. */
    const missed = new Set<string>()
    /** What a failed relay did not take, in order, for the phones' next paths. */
    const stranded: Frame[] = []
    let failure: unknown
    let oversized = false

    async function postBatch(relay: string, pending: Frame[]) {
      const live = await ahead.live
      const allowed = new Set(targets.filter(r => !dropped.has(r.deviceId) && live.some(d => samePair(r, d))).map(r => r.deviceId))
      const frames = pending.filter(f => allowed.has(f.to))
      if (!frames.length) return
      try {
        if (failed.has(relay)) throw failure
        await post(relay, rooms.get(relay)!, frames, ahead)
        delivered += frames.length
      } catch (error) {
        if (!(error instanceof UnknownRecipient)) {
          failed.add(relay)
          down.set(relay, now() + DOWN_MS)
          failure ??= error
          for (const frame of frames) missed.add(frame.to)
          stranded.push(...frames)
          return
        }
        // The relay rejects the entire transaction, without naming the missing phone.
        const recipients = [...new Set(frames.map(f => f.to))]
        if (recipients.length === 1) dropped.add(recipients[0]!)
        else for (const id of recipients) await postBatch(relay, frames.filter(f => f.to === id))
      }
    }
    async function flush(relay: string) {
      const batch = batches.get(relay)
      batches.delete(relay)
      if (batch) await postBatch(relay, batch.frames)
    }
    async function toRelay(envelope: Frame, size = encoder.encode(JSON.stringify(envelope)).length) {
      const relay = relayOf(envelope.to)
      let batch = batches.get(relay)
      if (batch && (batch.frames.length >= MAX_ENTRIES || batch.bytes + 1 + size > MAX_BODY)) {
        await flush(relay)
        batch = undefined
      }
      if (!batch) batches.set(relay, batch = { frames: [], bytes: 2 }) // JSON array brackets
      batch.bytes += size + (batch.frames.length ? 1 : 0)
      batch.frames.push(envelope)
    }
    /**
     * What a failed relay did not take goes to each phone's next path that is
     * up, where it waits for the phone: it switches there once its relay stops
     * answering (web/src/remote/relay-paths.ts). The room id is the same on
     * every path, so the sealed envelopes go as they are.
     */
    async function divert(frames: Frame[]) {
      const nextPaths = await pathsFor($, base).catch(() => undefined)
      if (!nextPaths) return
      for (const deviceId of new Set(frames.map(f => f.to))) {
        const own = frames.filter(f => f.to === deviceId)
        for (const relay of nextPaths(deviceId)) {
          if (failed.has(relay) || isDown(relay)) continue
          const room = rooms.get(relay) ?? await existingRoom($, relay).catch(() => undefined)
          if (room?.room !== own[0]!.room) continue
          rooms.set(relay, room)
          try {
            await post(relay, room, own)
            delivered += own.length
            missed.delete(deviceId)
            break
          } catch {
            failed.add(relay)
            down.set(relay, now() + DOWN_MS)
          }
        }
      }
    }
    // Each relay at once: a slow or dead one keeps none of the others waiting.
    const flushAll = async () => {
      await Promise.all([...batches.keys()].map(flush))
      if (stranded.length) await divert(stranded.splice(0))
    }
    const { viaLink, resend, api } = await plan(targets, ahead)
    // Sent again first: they are older than anything in this batch.
    for (const envelope of resend) await toRelay(envelope)
    for (const entry of entries) {
      for (const part of parts(entry.message)) {
        // The relay cannot accept even the ciphertext of a larger atomic
        // message. Keep other rows in this batch moving.
        if (encoder.encode(JSON.stringify(part)).length * 4 / 3 > MAX_BODY) {
          oversized = true
          continue
        }
        for (const device of targets) {
          if (!reaches(entry, device, relayOnly, time) || dropped.has(device.deviceId)) continue
          const peer = peers.peer(device)
          const envelope: Frame = await seal({
            key: await peer.key, room: rooms.get(relayOf(device.deviceId))!.room, from: 'computer', to: device.deviceId,
            seq: await peer.seq.next(), payload: part,
          })
          if (part.type === 'decision.request' || part.type === 'decision.resolved') envelope.k = 'd'
          const size = encoder.encode(JSON.stringify(envelope)).length
          // Even on the link: a message must fit the relay, which takes it if the link goes.
          if (size + 2 > MAX_BODY) { oversized = true; continue }
          const link = viaLink.get(device.deviceId)
          if (link) { link.frames.push(envelope); continue }
          pathOf(device).sent(envelope, false)
          await toRelay(envelope, size)
        }
      }
    }
    await flushAll()
    for (const [deviceId, link] of viaLink) {
      const device = targets.find(t => t.deviceId === deviceId)!
      const path = pathOf(device)
      if (!api || !(link.replay.length || link.frames.length)) continue
      for (const envelope of link.frames) path.sent(envelope, true)
      // What the relay took and the phone has not confirmed goes first; the phone drops the relay's copies as repeats.
      const marks = await api.send(deviceId, link.linkId, [...link.replay, ...link.frames])
      if (marks !== false) {
        if (marks) path.acked(marks)
        delivered += link.frames.length
        continue
      }
      // The link went under this write: what it took and did not confirm goes by the relay, in order.
      void api.close(deviceId, link.linkId).catch(() => {})
      for (const envelope of path.fallback()) await toRelay(envelope)
      await flushAll()
    }
    // One relay failing kept none of the others from getting theirs: the send fails only when nothing went anywhere.
    if (failure !== undefined && !delivered) throw failure
    if (decision && !delivered) throw Error('decision did not reach a recipient')
    if (oversized) throw Error('mirror message exceeds relay limit')
    return [...missed]
  }
  function enqueue(entries: Outbound[]) {
    const pending = tail.then(() => send(entries))
    tail = pending.catch(() => {}).then(recheck)
    return pending
  }
  /** While a link holds unconfirmed messages, looks again after RECHECK_MS. */
  function recheck() {
    if (check || relayOnly || ![...paths.keys()].some(isWaiting)) return
    check = $.clock.after(RECHECK_MS, () => {
      check = undefined
      void enqueue([]).catch(() => {})
    })
  }
  return enqueue
}
