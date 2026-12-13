import { id, integer, requireValue, sealed } from "./http"
import type { Ledger } from "./ledger"

export const DAY = 86_400_000
/**
 * Decision requests and answers (`k: "d"`) wait a week, not a day: a session
 * stays on its question until someone answers, and a phone left closed for a
 * day or two must still find it. They are few and small, so this costs storage only.
 */
export const DECISION_KEEP_MS = 7 * DAY
const ITEM_CAP = 2_000
const BYTE_CAP = 20 * 1024 * 1024
/**
 * Past a cap, ordinary mail goes until the room is this far under it, so the
 * sends after it do not each sort the whole queue (there is no index to sort by).
 */
const ITEM_SLACK = 100
const BYTE_SLACK = 1024 * 1024
const PAGE = 16
/**
 * Sequence numbers reserved per write of a recipient's counter. A room that
 * wakes skips what was left of its block: a gap is harmless, a number used twice is not.
 */
const BLOCK = 1_000
/** Expired mail is hidden at once and deleted by a sweep at most once an hour (Room.alarm). */
const SWEEP_DELAY = 3_600_000

/**
 * One row per stored message, keyed for both lookup and order, with no other
 * index and no trigger: Cloudflare's free day counts every index entry as a
 * row written. Storing a message writes one row and deleting it one more.
 */
const MAIL = `CREATE TABLE IF NOT EXISTS mail (
  recipient TEXT NOT NULL, rseq INTEGER NOT NULL, sender TEXT, ticket TEXT, seq INTEGER, iv TEXT, ct TEXT NOT NULL,
  expires INTEGER NOT NULL, bytes INTEGER NOT NULL, k TEXT, arrival INTEGER NOT NULL,
  PRIMARY KEY (recipient, rseq)) WITHOUT ROWID`

export interface Envelope {
  v: 1; room: string; from: string; to: string; seq: number; iv: string; ct: string; k?: "d"
}

export function envelope(value: Record<string, unknown>, room: string, sender: string): Envelope {
  requireValue(value.v === 1 && value.room === room)
  requireValue(value.from === sender, 403, "forbidden")
  const to = id(value.to)
  requireValue(sender !== to && (sender === "computer" || to === "computer"), 403, "forbidden")
  requireValue(typeof value.iv === "string" && value.iv.length && typeof value.ct === "string" && value.ct.length)
  requireValue(value.k === undefined || value.k === "d")
  return { v: 1, room, from: sender, to, seq: integer(value.seq), iv: value.iv, ct: value.ct,
    ...(value.k === "d" && { k: "d" }) }
}

type Entry = Envelope | { t: "hello"; ticketId: string; sealed: string }

export const size = (entry: Entry) => new TextEncoder().encode(JSON.stringify(entry)).length

export class Mailbox {
  /** The queue's count, bytes and earliest expiry: read once after a wake, then kept here. */
  private totals: { n: number; bytes: number; earliest: number } | undefined
  /** Each recipient's next sequence number and the end of its reserved block. */
  private readonly blocks = new Map<string, { next: number; end: number }>()
  /** Recipients with mail held only in memory since the last quiet moment (Room, live delivery). */
  private readonly marked = new Set<string>()

  constructor(private readonly db: Ledger, initialize: boolean) {
    if (initialize) {
      db.exec(`CREATE TABLE IF NOT EXISTS members (
        id TEXT PRIMARY KEY, hash BLOB NOT NULL, last INTEGER NOT NULL DEFAULT 0,
        lost INTEGER NOT NULL DEFAULT 0, live INTEGER NOT NULL DEFAULT 0)`)
      db.exec(MAIL)
      return
    }
    this.migrate()
    // Marked and not cleared: the room stopped (a deploy, a crash) while a phone
    // had mail only in memory. Whatever it had not acknowledged is reported lost,
    // and the phone asks for the present again, as after an eviction.
    db.exec("UPDATE members SET lost=max(lost,last), live=0 WHERE live=1")
  }

  /** Rooms made before 2026-12-08 kept a rowid queue with three indexes and a totals trigger. */
  private migrate() {
    const columns = (table: "members" | "queue") => this.db.exec(`PRAGMA table_info(${table})`).toArray().map(c => c.name)
    const members = columns("members")
    if (members.includes("endpoint")) this.db.exec("ALTER TABLE members DROP COLUMN endpoint")
    if (!members.includes("live")) this.db.exec("ALTER TABLE members ADD COLUMN live INTEGER NOT NULL DEFAULT 0")
    const queue = columns("queue")
    if (!queue.length) return
    this.db.exec(MAIL)
    this.db.exec(`INSERT INTO mail(recipient,rseq,sender,ticket,seq,iv,ct,expires,bytes,k,arrival)
      SELECT recipient,rseq,sender,ticket,seq,iv,ct,expires,bytes,${queue.includes("k") ? "k" : "NULL"},arrival FROM queue`)
    this.db.exec("DROP TABLE queue")
    this.db.exec("DROP TABLE IF EXISTS totals")
  }

  private load() {
    if (!this.totals) {
      const row = this.db.exec<{ n: number; bytes: number; earliest: number | null }>(
        "SELECT count(*) AS n, coalesce(sum(bytes),0) AS bytes, min(expires) AS earliest FROM mail").one()
      this.totals = { n: row.n, bytes: row.bytes, earliest: row.earliest ?? Infinity }
    }
    return this.totals
  }

  /**
   * Forgets what memory keeps of the tables after a transaction rolled back: a
   * block reserved inside it was never written, so its numbers must not be used.
   */
  reset() {
    this.blocks.clear()
    this.totals = undefined
  }

  /** The recipient's next sequence number; one row written per block. */
  allocate(to: string) {
    let block = this.blocks.get(to)
    if (!block || block.next > block.end) {
      const { last: end } = this.db.exec<{ last: number }>(
        "UPDATE members SET last=last+? WHERE id=? RETURNING last", BLOCK, to).one()
      block = { next: end - BLOCK + 1, end }
      this.blocks.set(to, block)
    }
    return block.next++
  }

  store(to: string, rseq: number, entry: Entry, expires: number) {
    const bytes = size(entry)
    const hello = "t" in entry
    this.db.exec(`
      INSERT INTO mail(recipient,rseq,sender,ticket,seq,iv,ct,expires,bytes,k,arrival)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      to, rseq, hello ? null : entry.from, hello ? entry.ticketId : null, hello ? null : entry.seq,
      hello ? null : entry.iv, hello ? sealed(entry.sealed) : entry.ct, expires, bytes,
      hello ? null : entry.k ?? null, Date.now())
    if (this.totals) {
      this.totals.n++
      this.totals.bytes += bytes
      this.totals.earliest = Math.min(this.totals.earliest, expires)
    }
  }

  add(to: string, entry: Entry, expires: number) {
    const rseq = this.allocate(to)
    this.store(to, rseq, entry, expires)
    return rseq
  }

  /** When the next expiry sweep is due, or Infinity for an empty queue. */
  nextSweep() {
    const { earliest } = this.load()
    return earliest + SWEEP_DELAY
  }

  sweep(now = Date.now()) {
    this.db.exec("DELETE FROM mail WHERE expires<=?", now)
    this.totals = undefined
  }

  evictOverflow() {
    const losses = new Map<string, number>()
    const totals = this.load()
    if (totals.n <= ITEM_CAP && totals.bytes <= BYTE_CAP) return losses.keys()
    const victims: { recipient: string; rseq: number }[] = []
    for (const row of this.db.exec<{ recipient: string; rseq: number; bytes: number; kept: number }>(
      "SELECT recipient,rseq,bytes,(ticket IS NOT NULL OR k IS NOT NULL) AS kept FROM mail ORDER BY kept,arrival,recipient,rseq")) {
      const over = totals.n > ITEM_CAP || totals.bytes > BYTE_CAP
      const slack = totals.n > ITEM_CAP - ITEM_SLACK || totals.bytes > BYTE_CAP - BYTE_SLACK
      // Decisions and hellos go only while the room is still over its cap.
      if (!over && (row.kept || !slack)) break
      victims.push(row)
      losses.set(row.recipient, Math.max(row.rseq, losses.get(row.recipient) ?? 0))
      totals.n--
      totals.bytes -= row.bytes
    }
    for (const { recipient, rseq } of victims) this.db.exec("DELETE FROM mail WHERE recipient=? AND rseq=?", recipient, rseq)
    for (const [recipient, last] of losses) {
      this.db.exec("UPDATE members SET lost=max(lost,?) WHERE id=?", last, recipient)
    }
    return losses.keys()
  }

  /** A page of a recipient's mail after `after`; `more` says something stored still follows it. */
  read(room: string, recipient: string, after: number) {
    const lost = this.db.exec<{ lost: number }>("SELECT lost FROM members WHERE id=?", recipient).one().lost
    const rows = this.db.exec<{ rseq: number; ticket: string | null; sender: string; seq: number; iv: string; ct: string; k: "d" | null }>(
      "SELECT rseq,ticket,sender,seq,iv,ct,k FROM mail WHERE recipient=? AND rseq>? AND expires>? ORDER BY rseq LIMIT ?",
      recipient, after, Date.now(), PAGE + 1).toArray()
    // A cumulative ACK of the loss must never delete an older retained decision or hello.
    const beforeLoss = rows.filter(row => row.rseq < lost)
    return {
      notices: lost > after && !beforeLoss.length ? [{ t: "evicted", rseq: lost }] : [],
      messages: (beforeLoss.length ? beforeLoss : rows).slice(0, PAGE).map(({ rseq, ticket, sender, seq, iv, ct, k }) =>
        ticket === null
          ? { rseq, envelope: { v: 1, room, from: sender, to: recipient, seq, iv, ct, ...(k && { k }) } }
          : { rseq, t: "hello", ticketId: ticket, sealed: ct }),
      more: beforeLoss.length > 0 || rows.length > PAGE
    }
  }

  /** Whether stored mail a reader can still get waits after `after`. */
  waiting(recipient: string, after: number) {
    return this.db.exec("SELECT 1 FROM mail WHERE recipient=? AND rseq>? AND expires>? LIMIT 1",
      recipient, after, Date.now()).toArray().length > 0
  }

  ack(recipient: string, rseq: number) {
    let n = 0, bytes = 0
    for (const row of this.db.exec<{ bytes: number }>(
      "DELETE FROM mail WHERE recipient=? AND rseq<=? RETURNING bytes", recipient, rseq)) { n++; bytes += row.bytes }
    if (n && this.totals) {
      this.totals.n -= n
      this.totals.bytes -= bytes
      if (!this.totals.n) this.totals.earliest = Infinity
    }
    this.db.exec("UPDATE members SET lost=0 WHERE id=? AND lost>0 AND lost<=?", recipient, rseq)
  }

  /** Frees a pairing ticket's slot: its hello is no longer needed. */
  dropHello(ticket: string) {
    this.db.exec("DELETE FROM mail WHERE ticket=?", ticket)
    this.totals = undefined
  }

  /** Removes a device with its credential and its mail in both directions. */
  remove(device: string) {
    this.db.exec("DELETE FROM members WHERE id=?", device)
    this.db.exec("DELETE FROM mail WHERE recipient=? OR sender=?", device, device)
    this.totals = undefined
    this.blocks.delete(device)
    this.marked.delete(device)
  }

  /** Notes that a recipient has mail only in memory, once until the room is quiet again. */
  mark(recipient: string) {
    if (this.marked.has(recipient)) return
    this.marked.add(recipient)
    this.db.exec("UPDATE members SET live=1 WHERE id=?", recipient)
  }

  get isMarked() { return this.marked.size > 0 }

  /** Clears the marks once nothing has been held in memory for a while. */
  unmark() {
    if (!this.marked.size) return
    this.db.exec("UPDATE members SET live=0 WHERE live=1")
    this.marked.clear()
  }
}
