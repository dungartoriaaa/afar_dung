import type { EngineInterface } from 'claude-code'

import { RelayError } from '../contracts/relay'
import { b64urlEncode } from '../vendor/deps.js'
import type { ComputerRoom, Request } from './http'
import { hubLease, pairingInterest, usesMirrorReader } from './hub'
import { computerInbox, pollPage } from './inbox'

type Waiter = {
  ticket: string
  signal: AbortSignal
  finish: (value?: string, error?: unknown) => boolean
}
type Readers = {
  waiters: Set<Waiter>
  endDelay?: () => void
  /** This process's own read of the room for its waiters' hellos, while another reader holds the room (watch). */
  watching?: Promise<void>
  /** Not watched again before this time: after a failed read, or a busy relay's pace. */
  watchAfter?: number
}

// Client objects are recreated when /afar is reopened. Keep the outstanding
// host fetch shared until it settles, even if its original waiter has left.
const readers = new Map<string, Readers>()

async function delay($: EngineInterface, readers: Readers, ms: number) {
  await new Promise<void>(resolve => {
    const timer = $.clock.after(ms, resolve)
    readers.endDelay = () => { timer.cancel(); resolve() }
  })
  readers.endDelay = undefined
}

/** How long a failed watch waits before the next: the inbox still brings the hub's hellos meanwhile. */
const WATCH_RETRY_MS = 5_000

/**
 * The hub (in this process or another session) stages every hello in the
 * shared inbox, but at its own pace, which a hub gone quiet or idle makes a
 * minute or more. While it holds the room, this process hears its own
 * waiters' hellos the moment the relay has them, by a held poll that only
 * reads: the hub still acknowledges them, and the inbox's claim hands each
 * out once. A long poll costs the shared relay one request per 25 s, only
 * while a code is on screen.
 */
function watch(readers: Readers, inbox: ReturnType<typeof computerInbox>, request: Request, path: string,
  room: ComputerRoom) {
  if (readers.watching || (readers.watchAfter ?? 0) > Date.now()) return
  readers.watching = (async () => {
    let scan = 0
    while (readers.waiters.size) {
      const state = await inbox.read()
      scan = Math.max(scan, state.after, state.pendingAck)
      const page = pollPage(await request(path + '/poll?after=' + scan + '&wait=25', {}, room), scan)
      const waited = new Set([...readers.waiters].map(w => w.ticket))
      const own = page.messages.filter(m => m.t === 'hello' && waited.has(m.ticketId!))
      await inbox.spool(own)
      // The reader takes it from the inbox now, not at its next look.
      if (own.length) readers.endDelay?.()
      scan = Math.max(scan, ...page.messages.map(m => m.rseq), ...page.notices.map(n => n.rseq))
      if (!page.messages.length && typeof page.retryAfter === 'number' && page.retryAfter > 0) {
        readers.watchAfter = Date.now() + Math.min(60, page.retryAfter) * 1000
        return
      }
    }
  })().catch(() => { readers.watchAfter = Date.now() + WATCH_RETRY_MS }).finally(() => { readers.watching = undefined })
}

async function poll($: EngineInterface, base: string, key: string, room: ComputerRoom, request: Request, readers: Readers,
  lease: ReturnType<typeof hubLease>) {
  const inbox = computerInbox($, key)
  const path = '/v1/rooms/' + room.room
  let scan = 0
  while (readers.waiters.size) {
    const state = await inbox.read()
    if (!readers.waiters.size) break
    const held = usesMirrorReader(base) ? undefined : await lease.renew(25_000)
    if (held && state.pendingAck > state.after) {
      await request(path + '/send', { method: 'POST', body: JSON.stringify({ t: 'ack', rseq: state.pendingAck }) }, room)
      await inbox.acknowledged(state.pendingAck)
    }
    for (const w of readers.waiters) {
      if (!state.hellos.some(h => h.ticketId === w.ticket && h.sealed)) continue
      await inbox.deliver(w.ticket, w.signal, w.finish)
    }
    if (!readers.waiters.size) break
    if (!held || held.retryAt > Date.now()) {
      // The session holding the lease stages all pairing hellos in the shared inbox; a watch brings this process's sooner.
      if (!held) watch(readers, inbox, request, path, room)
      await delay($, readers, 500)
      continue
    }
    scan = Math.max(scan, state.pendingAck, state.after)
    const page = pollPage(await request(path + '/poll?after=' + scan + '&wait=25', {}, room), scan)
    if (!readers.waiters.size || !(await lease.current())) break
    if (page.messages.length || page.notices.length) {
      const through = await inbox.stage(page, scan)
      scan = Math.max(through, page.messages.at(-1)?.rseq ?? scan)
    } else if (typeof page.retryAfter === 'number' && page.retryAfter > 0) {
      await delay($, readers, Math.min(60, page.retryAfter) * 1000)
    }
  }
}

export function waitForHello($: EngineInterface, base: string, load: () => Promise<ComputerRoom>,
  request: Request, ticket: string, signal: AbortSignal): Promise<string | undefined> {
  if (signal.aborted) return pairingInterest($, base, ticket).then(() => undefined)
  const id = b64urlEncode(crypto.getRandomValues(new Uint8Array(16)))
  return new Promise<string | undefined>((resolve, reject) => {
    let group: Readers | undefined
    let settled = false
    const abort = () => { waiter.finish() }
    const waiter: Waiter = { ticket, signal, finish(value, error) {
      if (settled) return false
      settled = true
      signal.removeEventListener('abort', abort)
      group?.waiters.delete(waiter)
      if (!group?.waiters.size) group?.endDelay?.()
      if (error) reject(error instanceof RelayError ? error : new RelayError('relay-unreachable'))
      else resolve(value)
      return true
    } }
    signal.addEventListener('abort', abort, { once: true })
    void load().then(room => {
      if (signal.aborted) return
      const key = 'relay.inbox.' + base + '/' + room.room
      group = readers.get(key)
      if (group) {
        group.waiters.add(waiter)
        // The only network reader may already be long-polling for someone else.
        // An acknowledged hello in the local inbox is ready immediately.
        const inbox = computerInbox($, key)
        void inbox.read().then(state => {
          if (state.hellos.some(h => h.ticketId === ticket && h.sealed)) {
            return inbox.deliver(ticket, signal, waiter.finish)
          }
        }).catch(error => waiter.finish(undefined, error))
        return
      }
      const active: Readers = { waiters: new Set([waiter]) }
      const lease = hubLease($, base, 'pair:' + id, 'pair')
      group = active
      readers.set(key, active)
      async function run() {
        try {
          // A waiter can join between the loop's last check and its return.
          while (active.waiters.size) await poll($, base, key, room, request, active, lease)
        } catch (error) {
          for (const w of active.waiters) w.finish(undefined, error)
        } finally {
          readers.delete(key)
          await lease.release()
        }
      }
      void run()
    }).catch(error => waiter.finish(undefined, error))
  }).finally(() => pairingInterest($, base, ticket))
}
