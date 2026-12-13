import type { Message } from '../vendor/deps.js'

type Delta = Extract<Message, { type: 'turn.delta' }>
export type Delivery = { message: Message; to?: string }

export interface MirrorLink {
  now(message: Message, to?: string): void
  paced(message: Delta, turnId: string): void
  endBlock(rowId: string): void
  endTurn(turnId: string): void
  present(): boolean
}

/**
 * What goes out while no phone has Afar open (none pinged within the minute):
 * each session's state and management changes, and whatever is sent to one phone. A thread's rows,
 * steps and usage would fill the relay's mailbox and its daily write allowance
 * for nobody to read (a long job makes thousands a day); a phone back after
 * that reads the thread again from the transcript (web/src/remote/history-asks.ts).
 * architecture.md, Connection modes: Quiet.
 */
export function goesToClosedPhones(message: Message, to?: string): boolean {
  return to !== undefined || message.type === 'session.update' || message.type === 'session.changed'
}

/**
 * Whether a session's live rows go out: a phone has Afar open, and the relay's
 * day is fine (load.ts `shed`) or every open phone is on its direct link,
 * which costs the relay nothing.
 */
export function isLive(isOpen: boolean, isShed: boolean, isCovered: boolean): boolean {
  return isOpen && (!isShed || isCovered)
}

type Clock = { now(): number; after(ms: number, fn: () => void): { cancel(): void } }

/** The messages that change a session's thread, which phones count by revision (protocol messages.ts `revision`). */
const THREAD = new Set<string>(['turn.start', 'turn.delta', 'turn.note', 'step.update', 'media.ref', 'tasks.update'])

/** The most of one streaming block kept to give again after a page; past it, a page shows that block from then on. */
export const STREAMED_MOST = 200_000

/** Keep stream hooks synchronous. A single writer preserves sequence order even
 * when the previous HTTP request is still in flight. History repairs a lost send.
 * `paceMs`: the least time between two sends of one turn's text (transport.ts TEXT_PACE_MS). */
export function relayLink(clock: Clock, present: () => boolean, send: (batch: Delivery[]) => Promise<void>,
  paceMs: () => number = () => 1000) {
  let ready: Delivery[] = []
  let writing: Promise<void> | undefined
  let wake: { cancel(): void } | undefined
  let pace: { cancel(): void } | undefined
  const rows = new Map<string, { turn: string; delta: Delta; closed: boolean }>()
  const introduced = new Map<string, string>()
  const last = new Map<string, number>()
  const ending = new Set<string>()
  /**
   * What already went of each block still streaming. A history page clears the
   * phone's thread, and the transcript has no block before it ends, so the
   * phone that asked gets this again after the page (commands.ts). An ended
   * block's goes with its last text, at a drain, which waits for a page being sent.
   */
  const streamed = new Map<string, { turn: string; delta: Delta; ended: boolean; cut?: true }>()
  /** Set once the mirror closes: nothing after its last message reaches a phone. */
  let closed = false
  /** History pages being sent: held rows wait for them. */
  let holds = 0
  /**
   * The thread's revision: counted from the start time, so a mirror that starts
   * again counts on above the last. It moves for a message no phone gets too
   * (none open), so a phone that did not get it can tell.
   */
  let rev = clock.now()
  /** Thread messages sent while a page is made, which a page read before them may not hold: given again after it. */
  let duringPage: Message[] = []

  /** A broadcast thread message with the next revision; a summary with the thread's revision now. */
  function stamp(message: Message): Message {
    if (THREAD.has(message.type)) {
      const stamped = { ...message, rev: ++rev } as Message
      if (holds) duringPage.push(stamped)
      return stamped
    }
    return message.type === 'session.update' ? { ...message, session: { ...message.session, rev } } : message
  }

  function flush(): Promise<void> {
    wake?.cancel()
    wake = undefined
    if (writing) return writing
    const drain = async () => {
      while (ready.length) {
        const batch = ready
        ready = []
        try { await send(batch) } catch { /* The terminal is independent of transport. */ }
      }
    }
    writing = drain().finally(() => { writing = undefined; if (ready.length) schedule() })
    return writing
  }
  function schedule() {
    if (!wake && !writing) wake = clock.after(0, () => { void flush() })
  }
  function enqueue(sent: Message, to?: string) {
    if (closed) return
    const message = to ? sent : stamp(sent)
    if (!goesToClosedPhones(message, to) && !present()) return
    ready.push({ message, to })
    schedule()
  }
  function now(message: Message, to?: string) {
    // A later tool can beat the pacing deadline. Introduce buffered rows in
    // their original position in the same urgent batch, without flushing text.
    if (!to && present()) {
      for (const [id, row] of rows) {
        if (!introduced.has(id)) {
          enqueue({ ...row.delta, text: '' })
          introduced.set(id, row.turn)
        }
      }
    }
    enqueue(message, to)
  }
  function drainRows() {
    if (holds) return
    pace?.cancel()
    pace = undefined
    const time = clock.now()
    const live = present()
    const sent = new Set<string>()
    const remaining = new Set<string>()
    let delay = Infinity
    for (const [id, row] of rows) {
      const due = (last.get(row.turn) ?? -Infinity) + paceMs()
      // A block that ended goes at once, with the tool row or state that ended it, in place before it.
      if (row.closed || (live && time >= due)) {
        enqueue(row.delta)
        if (live) keep(id, row)
        introduced.set(id, row.turn)
        sent.add(row.turn)
        rows.delete(id)
      } else {
        remaining.add(row.turn)
        if (live) delay = Math.min(delay, due - time)
      }
    }
    for (const turn of sent) last.set(turn, time)
    for (const turn of ending) {
      if (!remaining.has(turn)) {
        ending.delete(turn)
        last.delete(turn)
        for (const [id, owner] of introduced) if (owner === turn) introduced.delete(id)
      }
    }
    for (const [id, block] of streamed) if (block.ended && !rows.has(id)) streamed.delete(id)
    if (Number.isFinite(delay)) pace = clock.after(delay, drainRows)
  }
  function keep(id: string, row: { turn: string; delta: Delta; closed: boolean }) {
    const block = streamed.get(id) ?? { turn: row.turn, delta: { ...row.delta, text: '' }, ended: false }
    // A block whose first text goes as it ends is in the transcript from then on: a page after it holds it.
    if (row.closed) block.ended = true
    streamed.set(id, block)
    if (block.cut) return
    block.delta.text += row.delta.text
    if (block.delta.text.length > STREAMED_MOST) {
      block.cut = true
      block.delta.text = ''
    }
  }
  const link: MirrorLink = {
    now, present,
    paced(message, turn) {
      if (closed) return
      const row = rows.get(message.rowId)
      if (row) row.delta.text += message.text
      else rows.set(message.rowId, { turn, delta: { ...message }, closed: false })
      // One timer per batch, irrespective of the model's token rate.
      if (present() && (!pace || !last.has(turn))) drainRows()
    },
    endBlock(id) {
      const block = streamed.get(id)
      if (block) block.ended = true
      const row = rows.get(id)
      if (row) { row.closed = true; drainRows() }
    },
    endTurn(turn) {
      ending.add(turn)
      for (const row of rows.values()) if (row.turn === turn) row.closed = true
      for (const block of streamed.values()) if (block.turn === turn) block.ended = true
      drainRows()
    },
  }
  /**
   * Sends what `work` sends (a history page) ahead of the text held for blocks
   * still streaming: the page comes from the transcript, which has no block
   * before it ends, and it replaces the phone's thread where it lands.
   */
  async function hold<T>(work: () => Promise<T>): Promise<T> {
    holds++
    try { return await work() } finally {
      holds--
      if (!holds) duringPage = []
      drainRows()
    }
  }
  /** What already went of each block a page may not hold yet, one delta each (none past STREAMED_MOST). */
  function sentOfStreaming(): Delta[] {
    return [...streamed.values()].filter(block => !block.cut && block.delta.text).map(block => ({ ...block.delta }))
  }
  /** Sends what is buffered, then `last`, and nothing after it. */
  return { link, flush, hold, streamed: sentOfStreaming,
    /** The thread's revision now: what a page read from here holds, with what follows it. */
    rev: () => rev,
    /** The thread messages sent since the pages under way began, to give again after one. */
    sentDuringPage: () => [...duringPage],
    close(last?: Message) {
    pace?.cancel()
    for (const row of rows.values()) enqueue(row.delta)
    rows.clear()
    streamed.clear()
    if (last) enqueue(last)
    closed = true
    return flush()
  } }
}
