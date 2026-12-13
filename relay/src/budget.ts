import { DurableObject } from "cloudflare:workers"
import type { Env } from "./env"
import { Ledger } from "./ledger"
import { dayLimit, level, roomLimit } from "./load"

/** A hashed scope, window and source address, the window's last UTC minute and the hits it allows. */
export type Attempt = { key: ArrayBuffer; lastMinute: number; hits: number }

/**
 * Cloudflare's free day has two counts that matter here, each limited on its
 * own: Durable Object requests (units) and rows written. A day is as full as
 * the fuller of the two, for the relay and for each room's share.
 */
type Tally = { day: number; units: number; rows: number; saved: number }

/**
 * Tallies are kept in memory and written every this many units and rows, so the
 * meter costs about one row written per 50 requests, not one each. A restarted
 * meter forgets at most this many of the relay's and of each room's.
 */
const SAVE_EVERY = 50

const today = () => Math.floor(Date.now() / 86_400_000)

export class Budget extends DurableObject<Env> {
  private readonly db: Ledger
  private relay: Tally | undefined
  private readonly rooms = new Map<string, Tally>()
  private sweptDay = -1

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.db = new Ledger(ctx.storage.sql)
    ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS usage (slot INTEGER PRIMARY KEY, day INTEGER, units INTEGER, rows INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS turn_usage (slot INTEGER PRIMARY KEY, month TEXT, checked INTEGER, bytes INTEGER, paused INTEGER);
      CREATE TABLE IF NOT EXISTS directory (ticket TEXT PRIMARY KEY, room TEXT, expires INTEGER);
      CREATE INDEX IF NOT EXISTS directory_expiry ON directory(expires);
      CREATE TABLE IF NOT EXISTS attempts (ip BLOB PRIMARY KEY, minute INTEGER, hits INTEGER);
      CREATE INDEX IF NOT EXISTS attempts_minute ON attempts(minute);
      CREATE TABLE IF NOT EXISTS room_usage (room TEXT PRIMARY KEY, day INTEGER, units INTEGER, rows INTEGER NOT NULL DEFAULT 0);
    `)
    // Meters from before 2026-12-08 counted units only.
    for (const table of ["usage", "room_usage"]) {
      if (!ctx.storage.sql.exec(`PRAGMA table_info(${table})`).toArray().some(column => column.name === "rows")) {
        ctx.storage.sql.exec(`ALTER TABLE ${table} ADD COLUMN rows INTEGER NOT NULL DEFAULT 0`)
      }
    }
  }

  /** A day's tally read back after a restart; another day's starts at nothing. */
  private restore(row: { day: number; units: number; rows: number } | undefined, day: number): Tally {
    return row?.day === day
      ? { day, units: row.units, rows: row.rows, saved: row.units + row.rows }
      : { day, units: 0, rows: 0, saved: 0 }
  }

  private add(tally: Tally, units: number, rows: number, save: (tally: Tally) => void) {
    tally.units += units
    tally.rows += rows
    if (tally.units + tally.rows - tally.saved >= SAVE_EVERY) {
      save(tally)
      tally.saved = tally.units + tally.rows
    }
    return tally
  }

  /** Adds to the relay's day, with the rows this meter wrote itself since the last time. */
  private charge(units: number, rows = 0) {
    const day = today()
    if (this.relay?.day !== day) {
      this.relay = this.restore(this.db.exec<{ day: number; units: number; rows: number }>(
        "SELECT day,units,rows FROM usage WHERE slot=1").toArray()[0], day)
    }
    return this.add(this.relay, units, rows + this.db.written(), tally => this.db.exec(`
      INSERT INTO usage VALUES (1, ?, ?, ?)
      ON CONFLICT(slot) DO UPDATE SET day=excluded.day, units=excluded.units, rows=excluded.rows`,
      tally.day, tally.units, tally.rows))
  }

  /** The relay's day so far, as a level; an unreadable budget counts as full, and 0 is no day at all. */
  private load(total: Tally) {
    const limit = dayLimit(this.env.DAILY_REQUEST_BUDGET)
    return limit === undefined ? "full" : level(Math.max(total.units, total.rows), limit)
  }

  /** Adds to a room's day and returns the fuller of its two counts. */
  private chargeRoom(room: string, units: number, rows = 0) {
    const day = today()
    if (this.sweptDay !== day) {
      this.sweptDay = day
      for (const [key, entry] of this.rooms) if (entry.day !== day) this.rooms.delete(key)
      this.db.exec("DELETE FROM room_usage WHERE day<?", day)
    }
    let entry = this.rooms.get(room)
    if (!entry) {
      entry = this.restore(this.db.exec<{ day: number; units: number; rows: number }>(
        "SELECT day,units,rows FROM room_usage WHERE room=? AND day=?", room, day).toArray()[0], day)
      this.rooms.set(room, entry)
    }
    this.add(entry, units, rows, tally => this.db.exec(`INSERT INTO room_usage VALUES (?, ?, ?, ?)
      ON CONFLICT(room) DO UPDATE SET day=excluded.day, units=excluded.units, rows=excluded.rows`,
      room, tally.day, tally.units, tally.rows))
    return Math.max(entry.units, entry.rows)
  }

  // One global lookup covers metering, per-address throttling and ticket routing.
  inspect(ticket: string | null, attempt: Attempt | null, roomId: string | null = null) {
    const now = Date.now()
    // Reserve this meter dispatch and a room dispatch, including on rejected requests.
    const load = this.load(this.charge(2))
    this.db.exec("DELETE FROM directory WHERE expires<=?", now)
    let limited = false
    if (attempt) {
      // The minute column holds the last UTC minute of the attempt's window.
      this.db.exec("DELETE FROM attempts WHERE minute<?", Math.floor(now / 60_000))
      const { hits } = this.db.exec<{ hits: number }>(`
        INSERT INTO attempts VALUES (?, ?, 1)
        ON CONFLICT(ip) DO UPDATE SET hits=hits+1 RETURNING hits`, attempt.key, attempt.lastMinute).one()
      limited = hits > attempt.hits
    }
    const room = ticket ? this.db.exec<{ room: string }>(
      "SELECT room FROM directory WHERE ticket=?", ticket).toArray()[0]?.room : undefined
    const charged = roomId ?? room
    const share = charged ? level(this.chargeRoom(charged, 2), roomLimit(this.env.ROOM_DAILY_BUDGET)) : "ok"
    return { busy: load === "full", load, share, limited, room: room ?? null }
  }

  claim(ticket: string, room: string, expires: number): "busy" | "expired" | "exists" | "ok" {
    this.chargeRoom(room, 1)
    if (this.load(this.charge(1)) === "full") return "busy"
    if (expires <= Date.now()) return "expired"
    const result = this.db.exec(`
      INSERT INTO directory VALUES (?,?,?)
      ON CONFLICT(ticket) DO UPDATE SET room=excluded.room
        WHERE room=excluded.room AND expires=excluded.expires
      RETURNING ticket`, ticket, room, expires).toArray()
    return result.length ? "ok" : "exists"
  }

  private turnLimit() {
    const gb = Number(this.env.TURN_MONTHLY_GB_STOP ?? "800")
    return Number.isFinite(gb) && gb >= 0 ? gb * 1_000_000_000 : 0
  }

  recordTurnUsage(time: number, bytes: number) {
    this.charge(1)
    const month = new Date(time).toISOString().slice(0, 7)
    const paused = Number(bytes >= this.turnLimit())
    this.db.exec(`INSERT INTO turn_usage VALUES (1, ?, ?, ?, ?)
      ON CONFLICT(slot) DO UPDATE SET month=excluded.month, checked=max(checked, excluded.checked),
        bytes=CASE WHEN month=excluded.month THEN max(bytes, excluded.bytes) ELSE excluded.bytes END,
        paused=CASE WHEN month=excluded.month THEN max(paused, excluded.paused) ELSE excluded.paused END
      WHERE month<=excluded.month`, month, time, bytes, paused)
  }

  turnAvailable() {
    this.charge(1)
    const now = Date.now()
    const row = this.db.exec<{ bytes: number; checked: number; paused: number }>(
      "SELECT bytes,checked,paused FROM turn_usage WHERE month=?",
      new Date(now).toISOString().slice(0, 7)).toArray()[0]
    // Give the daily UTC job one hour to finish. Missing or stale analytics closes issuance.
    return !!row && !row.paused && row.checked >= now - 25 * 3_600_000 && row.bytes < this.turnLimit()
  }

  // One object request for the batch or room alarm, plus its meter dispatch.
  backgroundRequest(room?: string) {
    this.charge(2)
    if (room) this.chargeRoom(room, 2)
  }

  /** Rows a room wrote (room.ts, Ledger), with this report's own request. */
  rowsWritten(room: string, rows: number) {
    this.charge(1, rows)
    this.chargeRoom(room, 1, rows)
  }
}
