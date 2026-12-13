import type { EngineInterface } from 'claude-code'

import { RelayError } from '../contracts/relay'
import { versionedStore } from '../compat/store'

type Hello = { ticketId: string; rseq: number; sealed?: string; until: number }
type Inbox = { after: number; pendingAck: number; hellos: Hello[] }

export type Page = {
  messages: { rseq: number; t?: string; ticketId?: string; sealed?: string; envelope?: unknown }[]
  notices: { t: string; rseq: number }[]
  retryAfter?: number
  /** How full the relay's day is, and this computer's share of it (bridge/load.ts). */
  load?: unknown
  share?: unknown
}

const sequence = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0

export function pollPage(value: Record<string, unknown>, after: number): Page {
  const page = value as Partial<Page>
  if (!Array.isArray(page.messages) || !Array.isArray(page.notices)) throw new RelayError('relay-unreachable')
  for (const notice of page.notices) {
    if (notice?.t !== 'evicted' || !sequence(notice.rseq)) throw new RelayError('relay-unreachable')
  }
  for (const frame of page.messages) {
    if (!frame || !sequence(frame.rseq) || frame.rseq <= after ||
        (frame.t === 'hello' ? typeof frame.ticketId !== 'string' || typeof frame.sealed !== 'string' || !frame.sealed
          : !frame.envelope)) throw new RelayError('relay-unreachable')
    after = frame.rseq
  }
  return page as Page
}

/** ACKs are cumulative and shared by every Claude session. Spool sealed hellos
 * before ACK, and never acknowledge across an envelope owned by another consumer. */
export function computerInbox($: EngineInterface, key: string) {
  const empty: Inbox = { after: 0, pendingAck: 0, hellos: [] }
  async function change<T>(edit: (state: Inbox) => T): Promise<T> {
    for (;;) {
      const held = await versionedStore($).get(key, { isVersioned: true })
      const state = (held.value ?? { ...empty, hellos: [] }) as Inbox
      state.hellos = state.hellos.filter(h => h.until > Date.now() && (h.sealed !== undefined || h.rseq > state.after))
      const result = edit(state)
      if ((await versionedStore($).set(key, state, { ifVersion: held.version })).isSet) return result
    }
  }
  return {
    read: async () => (await versionedStore($).get(key) ?? empty) as Inbox,
    stage(page: Page, start: number) {
      return change(state => {
        const lost = Math.max(0, ...page.notices.map(n => n.rseq))
        let through = Math.max(state.pendingAck, lost)
        let contiguous = start <= through
        for (const frame of page.messages) {
          if (frame.t !== 'hello') { contiguous = false; continue }
          if (frame.rseq > state.after && !state.hellos.some(h => h.rseq === frame.rseq)) {
            state.hellos.push({ rseq: frame.rseq, ticketId: frame.ticketId!, sealed: frame.sealed!,
              until: Date.now() + 600_000 })
          }
          if (contiguous) through = Math.max(through, frame.rseq)
        }
        state.pendingAck = through
        return through
      })
    },
    /**
     * Sealed hellos a pairing reader read for itself without the lease: kept for the claim as the hub would
     * stage them, with no acknowledgement owed for them here. The hub's own read stages none of them twice.
     */
    spool(frames: Page['messages']) {
      if (!frames.length) return Promise.resolve()
      return change(state => {
        for (const frame of frames) {
          if (frame.rseq <= state.after || state.hellos.some(h => h.rseq === frame.rseq)) continue
          state.hellos.push({ rseq: frame.rseq, ticketId: frame.ticketId!, sealed: frame.sealed!, until: Date.now() + 600_000 })
        }
      })
    },
    processed: (seq: number) => change(state => {
      state.pendingAck = Math.max(state.pendingAck, seq)
      return state.pendingAck
    }),
    acknowledged: (seq: number) => change(state => { state.after = Math.max(state.after, seq) }),
    async deliver(ticketId: string, signal: AbortSignal, finish: (sealed: string) => boolean) {
      const claimed = await change(state => {
        const hello = state.hellos.find(h => h.ticketId === ticketId)
        if (signal.aborted || !hello?.sealed) return undefined
        const copy = { ...hello, sealed: hello.sealed }
        delete hello.sealed
        return copy
      })
      if (!claimed) return
      if (!signal.aborted && finish(claimed.sealed)) return
      // Cancellation or a concurrent network error won the race. Put the
      // sealed frame back even when another edit has since pruned its tombstone.
      await change(state => {
        state.hellos = [...state.hellos.filter(h => h.rseq !== claimed.rseq), claimed]
      })
    },
  }
}
