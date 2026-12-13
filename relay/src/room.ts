import { DurableObject } from "cloudflare:workers"
import { meter, type Env } from "./env"
import { isMetered } from "./load"
import { body, credentials, failure, hashBytes, HttpError, id, integer, json, MAX_BODY, object, param, readJson, requireValue, sealed } from "./http"
import { Ledger } from "./ledger"
import { DAY, DECISION_KEEP_MS, envelope, Mailbox, size, type Envelope } from "./mailbox"
import { turnCredentials } from "./turn"
import { Waiters } from "./waiters"

const HOST = "computer"
const REPLACED = 4002
const AUTH_MS = 10_000
// The computer asks for 3 minutes for a QR and 10 for a pairing link (docs/server.md); the rest allows for its clock running fast.
const TICKET_MAX_MS = 720_000
/** Rows this room wrote are told to the meter this many at a time: one meter request each. */
const ROWS_PER_REPORT = 20
/**
 * Live delivery (2026-12-08). A message from the computer to a phone whose
 * socket has everything stored is sent at once and kept only in memory until
 * the phone acknowledges it, so watching a session writes almost nothing. It
 * is stored if the phone has not acknowledged it after HOLD_MS, when the socket
 * closes or another one signs in, or past HOLD_BYTES. Decisions (`k: "d"`) and
 * everything a phone sends are always stored first. A pending timer keeps the
 * room from hibernating while anything is held.
 */
const HOLD_MS = 5_000
const HOLD_BYTES = 2 * 1024 * 1024
/**
 * The room clears its marks (Mailbox.mark) after this long with nothing held:
 * two rows per stretch of watching. While it waits it stays awake, and a second
 * awake costs about as much of the free day as a row (13,000 GB-s at 128 MB).
 */
const QUIET_MS = 30_000
type Credential = Awaited<ReturnType<typeof credentials>>
/** `live`: every stored message after `cursor` has been sent on this socket. */
type SocketState = { id: string | null; cursor: number; pending: number; until: number; live?: boolean }
type TicketRow = { expires: number; hello: number; reply: string | null }
type Held = { rseq: number; envelope: Envelope; bytes: number; at: number }
type Frame = { rseq: number; envelope: Envelope }

export class Room extends DurableObject<Env> {
  private readonly db: Ledger
  private box!: Mailbox
  private readonly waits = new Waiters()
  private room: string | undefined
  private wsDay = -1
  private wsUnits = 0
  private unreported = 0
  private alarmsSet = 0
  private nextAlarm = Infinity
  private readonly held = new Map<string, Held[]>()
  private heldBytes = 0
  private quietSince = 0
  private timer: { handle: ReturnType<typeof setTimeout>; due: number } | undefined
  private authTimer: ReturnType<typeof setTimeout> | undefined

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.db = new Ledger(ctx.storage.sql)
    if (this.db.exec("SELECT 1 FROM sqlite_master WHERE type='table' AND name='identity'").toArray().length) {
      this.room = this.db.exec<{ room: string }>("SELECT room FROM identity").one().room
      this.box = ctx.storage.transactionSync(() => new Mailbox(this.db, false))
    }
    void ctx.blockConcurrencyWhile(async () => { this.nextAlarm = await ctx.storage.getAlarm() ?? Infinity })
  }

  /** False when the room exists already: a computer moving here asked for an id someone holds. */
  initialize(room: string, hash: ArrayBuffer) {
    if (this.room) return false
    this.ctx.storage.transactionSync(() => {
      this.db.exec("CREATE TABLE identity (room TEXT PRIMARY KEY)")
      this.db.exec(`CREATE TABLE tickets (id TEXT PRIMARY KEY, expires INTEGER NOT NULL, active INTEGER DEFAULT 0,
          consumed INTEGER DEFAULT 0, hello INTEGER DEFAULT 0, reply TEXT)`)
      this.box = new Mailbox(this.db, true)
      this.db.exec("INSERT INTO identity VALUES (?)", room)
      this.db.exec("INSERT INTO members(id,hash) VALUES (?,?)", HOST, hash)
    })
    this.room = room
    this.account()
    return true
  }

  private member(id: string) {
    return this.db.exec<{ hash: ArrayBuffer }>("SELECT hash FROM members WHERE id=?", id).toArray()[0]
  }

  private authorize(auth: Credential) {
    const member = this.member(auth.id)
    // Compare two fixed-size digests even when the id is unknown.
    const matches = crypto.subtle.timingSafeEqual(member?.hash ?? new ArrayBuffer(32), auth.hash)
    requireValue(matches && member, 401, "unauthorized")
  }

  private atomically<T>(work: () => T): T {
    try { return this.ctx.storage.transactionSync(work) }
    catch (error) { this.box.reset(); throw error }
  }

  private expireTickets() {
    this.db.exec("DELETE FROM tickets WHERE expires<=?", Date.now())
  }

  /** One alarm sweeps expired mail and tickets, at most once an hour (Mailbox.nextSweep). */
  private scheduleSweep() {
    const at = this.box.nextSweep()
    if (at < this.nextAlarm) {
      this.nextAlarm = at
      this.alarmsSet++
      this.ctx.waitUntil(this.ctx.storage.setAlarm(at))
    }
  }

  alarm() {
    this.nextAlarm = Infinity
    if (isMetered(this.env)) this.ctx.waitUntil(meter(this.env).backgroundRequest(this.room))
    if (!this.room) return
    this.box.sweep()
    this.expireTickets()
    this.scheduleSweep()
    this.account()
  }

  async fetch(request: Request) {
    try { return await this.route(request) }
    catch (e) { return failure(e) }
    finally { this.account() }
  }

  private async route(request: Request): Promise<Response> {
    requireValue(this.room, 404, "not-found")
    const url = new URL(request.url)
    const [, , kind, identifier, action, device] = url.pathname.split("/")
    const method = request.method
    if (kind === "tickets" && ((action === "hello" && method === "POST") || (action === "reply" && method === "GET"))) {
      return this.publicTicket(request, identifier, action, url)
    }
    if (kind === "rooms" && action === "ws" && method === "GET") {
      requireValue(request.headers.get("upgrade")?.toLowerCase() === "websocket", 426, "upgrade-required")
      const [client, server] = Object.values(new WebSocketPair())
      this.ctx.acceptWebSocket(server)
      server.serializeAttachment({ id: null, cursor: 0, pending: 0, until: Date.now() + AUTH_MS } satisfies SocketState)
      this.armAuth()
      return new Response(null, { status: 101, webSocket: client })
    }
    const auth = await credentials(request.headers.get("x-afar-id"), request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1])
    this.authorize(auth)
    if (kind === "rooms" && action === "turn" && method === "POST") return this.issueTurn(auth)
    if (kind === "rooms" && action === "send" && method === "POST") {
      const input = await readJson(request)
      this.authorize(auth)
      const receipts = this.receive(auth.id, input)
      return json(Array.isArray(input) ? receipts : receipts[0] ?? { ok: true })
    }
    const data = method === "POST" ? await body(request) : {}
    this.authorize(auth)
    if (kind === "tickets" && action === "reply" && method === "POST") {
      requireValue(auth.id === HOST, 403, "forbidden")
      const ticket = this.ticket(identifier)
      requireValue(ticket.hello && ticket.reply === null, 409, "ticket-state")
      this.db.exec("UPDATE tickets SET reply=? WHERE id=?", sealed(data.sealed), identifier)
      this.waits.wake("ticket:" + identifier)
      return json({ ok: true })
    }
    requireValue(kind === "rooms", 404, "not-found")
    if (action === "poll" && method === "GET") {
      const after = param(url, "after")
      const wait = param(url, "wait", 25)
      // An HTTP reader sees only what is stored.
      this.spill(auth.id)
      let page = this.box.read(this.room, auth.id, after)
      if (wait && !page.messages.length && !page.notices.length) {
        await this.waits.wait(auth.id, wait * 1000, request.signal)
        this.authorize(auth)
        this.spill(auth.id)
        page = this.box.read(this.room, auth.id, after)
      }
      return json({ notices: page.notices, messages: page.messages })
    }
    if (action === "tickets" && method === "POST") {
      requireValue(auth.id === HOST, 403, "forbidden")
      return this.openTicket(id(data.ticketId), integer(data.expiresAt))
    }
    if (action === "devices" && !device && method === "POST") {
      requireValue(auth.id === HOST, 403, "forbidden")
      const deviceId = id(data.deviceId)
      requireValue(!this.member(deviceId), 409, "device-exists")
      this.db.exec("INSERT INTO members(id,hash) VALUES (?,?)", deviceId, hashBytes(data.deviceTokenHash).buffer)
      return json({ ok: true }, 201)
    }
    if (action === "devices" && device && method === "DELETE") {
      requireValue(device !== HOST && (auth.id === HOST || auth.id === device), 403, "forbidden")
      requireValue(this.member(device), 404, "not-found")
      this.atomically(() => this.box.remove(device))
      this.release(device, Infinity)
      for (const ws of this.ctx.getWebSockets()) {
        const state = ws.deserializeAttachment() as SocketState
        if (state.id === device) {
          ws.serializeAttachment({ ...state, id: null, until: 0 })
          ws.close(4001, "revoked")
        }
      }
      this.waits.wake(device)
      return json({ ok: true })
    }
    throw new HttpError(404, "not-found")
  }

  private checkTurnMember(auth: Credential) {
    this.authorize(auth)
    requireValue(this.ctx.getWebSockets().some(ws =>
      ws.readyState === WebSocket.OPEN && (ws.deserializeAttachment() as SocketState).id === HOST),
    409, "computer-offline")
  }

  private async issueTurn(auth: Credential) {
    this.checkTurnMember(auth)
    requireValue(await meter(this.env).turnAvailable(), 503, "turn-paused")
    this.checkTurnMember(auth)
    // Reserve before the external fetch so concurrent callers share the same four slots.
    this.db.exec("CREATE TABLE IF NOT EXISTS turn_rate (issued INTEGER NOT NULL)")
    const now = Date.now()
    this.db.exec("DELETE FROM turn_rate WHERE issued<=?", now - 60_000)
    const { n } = this.db.exec<{ n: number }>("SELECT count(*) AS n FROM turn_rate").one()
    requireValue(n < 4, 429, "rate-limited")
    this.db.exec("INSERT INTO turn_rate VALUES (?)", now)
    const response = await turnCredentials(this.env)
    requireValue(await meter(this.env).turnAvailable(), 503, "turn-paused")
    this.checkTurnMember(auth)
    return response
  }

  private async openTicket(ticket: string, expires: number) {
    const now = Date.now()
    requireValue(expires > now && expires <= now + TICKET_MAX_MS)
    this.expireTickets()
    requireValue(!this.db.exec("SELECT id FROM tickets WHERE id=?", ticket).toArray().length, 409, "ticket-exists")
    requireValue(this.db.exec<{ n: number }>("SELECT count(*) AS n FROM tickets WHERE consumed=0").one().n < 3, 409, "ticket-cap")
    this.db.exec("INSERT INTO tickets(id,expires) VALUES (?,?)", ticket, expires)
    try {
      const claim = await meter(this.env).claim(ticket, this.room!, expires)
      requireValue(claim !== "busy", 503, "relay-busy")
      requireValue(claim !== "exists", 409, "ticket-exists")
      requireValue(claim === "ok" && expires > Date.now(), 410, "ticket-expired")
      this.db.exec("UPDATE tickets SET active=1 WHERE id=? AND expires=?", ticket, expires)
    } catch (error) {
      this.db.exec("DELETE FROM tickets WHERE id=? AND expires=? AND active=0", ticket, expires)
      throw error
    }
    return json({ ok: true }, 201)
  }

  private ticket(key: string, isRead = false) {
    const ticket = this.db.exec<TicketRow>(
      "SELECT expires,hello,reply FROM tickets WHERE id=? AND expires>? AND active=1 AND (consumed=0 OR ?)",
      key, Date.now(), Number(isRead)).toArray()[0]
    requireValue(ticket, 404, "not-found")
    return ticket
  }

  private async publicTicket(request: Request, key: string, action: string, url: URL) {
    if (action === "hello") {
      const data = await body(request, 4095)
      const ticket = this.ticket(key)
      requireValue(!ticket.hello, 409, "ticket-used")
      const losses = this.atomically(() => {
        this.db.exec("UPDATE tickets SET hello=1 WHERE id=?", key)
        this.box.add(HOST, { t: "hello", ticketId: key, sealed: sealed(data.sealed) }, ticket.expires)
        return this.box.evictOverflow()
      })
      this.scheduleSweep()
      this.notify(new Set([HOST, ...losses]))
      return json({ ok: true }, 201)
    }
    let ticket = this.ticket(key, true)
    const wait = param(url, "wait", 25) * 1000
    if (!ticket.reply && wait) {
      await this.waits.wait("ticket:" + key, Math.min(wait, ticket.expires - Date.now()), request.signal)
      ticket = this.ticket(key, true)
    }
    if (ticket.reply === null) return json({ sealed: null })
    // The reply is sealed with the pair key, so it stays readable until the ticket
    // expires for a phone whose first response was lost. Reading frees the slot.
    this.db.exec("UPDATE tickets SET consumed=1 WHERE id=?", key)
    this.box.dropHello(key)
    return json({ sealed: ticket.reply })
  }

  private receive(sender: string, input: unknown) {
    const single = Array.isArray(input) ? undefined : object(input)
    if (single?.t === "ack") {
      const through = integer(single.rseq)
      this.box.ack(sender, through)
      this.release(sender, through)
      for (const ws of this.sockets(sender)) {
        const state = ws.deserializeAttachment() as SocketState
        if (through >= state.pending) {
          state.pending = 0
          this.flush(ws, state)
        }
      }
      return []
    }
    const batch: unknown[] = Array.isArray(input) ? input : [single]
    requireValue(batch.length > 0 && batch.length <= 2_000)
    const affected = new Set<string>()
    const live = new Map<string, Frame[] | null>()
    const holds: { to: string; frame: Frame }[] = []
    const receipts = this.atomically(() => {
      const stored = batch.map(value => {
        const item = envelope(object(value), this.room!, sender)
        requireValue(this.member(item.to), 404, "unknown-recipient")
        const rseq = this.box.allocate(item.to)
        if (!live.has(item.to)) live.set(item.to, this.isLive(item.to) ? [] : null)
        const frames = live.get(item.to)
        frames?.push({ rseq, envelope: item })
        if (frames && sender === HOST && item.k !== "d") holds.push({ to: item.to, frame: { rseq, envelope: item } })
        else this.box.store(item.to, rseq, item, Date.now() + (item.k === "d" ? DECISION_KEEP_MS : DAY))
        affected.add(item.to)
        return { t: "stored", from: sender, seq: item.seq, rseq }
      })
      for (const id of this.box.evictOverflow()) affected.add(id)
      return stored
    })
    for (const { to, frame } of holds) this.hold(to, frame)
    for (const [to, frames] of live) if (frames) this.deliver(to, frames)
    if (this.heldBytes > HOLD_BYTES) for (const to of [...this.held.keys()]) this.spill(to)
    this.scheduleSweep()
    this.notify(affected)
    return receipts
  }

  /** Open, signed-in sockets of one member. */
  private sockets(id: string) {
    return this.ctx.getWebSockets().filter(ws =>
      ws.readyState === WebSocket.OPEN && (ws.deserializeAttachment() as SocketState).id === id)
  }

  /**
   * A recipient whose every socket has been sent everything stored can take new
   * mail at once. Storage is asked too, not only the flag: a push moves the
   * cursor, and the cumulative ACK after it deletes whatever it passed.
   */
  private isLive(id: string) {
    const states = this.sockets(id).map(ws => ws.deserializeAttachment() as SocketState)
    return states.length > 0 && states.every(state => state.live) &&
      !this.box.waiting(id, Math.min(...states.map(state => state.cursor)))
  }

  private deliver(id: string, frames: Frame[]) {
    for (const ws of this.sockets(id)) {
      const state = ws.deserializeAttachment() as SocketState
      try {
        for (const frame of frames) {
          ws.send(JSON.stringify(frame))
          state.cursor = state.pending = frame.rseq
        }
        ws.serializeAttachment(state)
      } catch { ws.close(1011, "delivery-failed") }
    }
  }

  private hold(to: string, frame: Frame) {
    const list = this.held.get(to) ?? []
    // One row the first time, so a room that stops now tells the phone (Mailbox constructor).
    this.box.mark(to)
    const bytes = size(frame.envelope)
    list.push({ ...frame, bytes, at: Date.now() })
    this.held.set(to, list)
    this.heldBytes += bytes
    this.arm()
  }

  /** Drops what a recipient acknowledged from memory. */
  private release(id: string, through: number) {
    const list = this.held.get(id)
    if (!list) return
    const rest = list.filter(item => item.rseq > through)
    if (!rest.length) return this.forget(id)
    for (const item of list) if (item.rseq <= through) this.heldBytes -= item.bytes
    this.held.set(id, rest)
  }

  private forget(id: string) {
    for (const item of this.held.get(id) ?? []) this.heldBytes -= item.bytes
    this.held.delete(id)
    if (this.held.size) return
    this.quietSince = Date.now()
    this.arm()
  }

  /** Stores what a recipient was given and has not acknowledged. */
  private spill(id: string) {
    const list = this.held.get(id)
    if (!list) return
    const losses = this.atomically(() => {
      for (const { rseq, envelope, at } of list) this.box.store(id, rseq, envelope, at + DAY)
      return this.box.evictOverflow()
    })
    this.forget(id)
    this.scheduleSweep()
    this.notify(new Set(losses))
  }

  /** One timer serves held mail and the marks; while it is pending the room stays awake. */
  private arm() {
    let due = Infinity
    for (const list of this.held.values()) due = Math.min(due, list[0]!.at + HOLD_MS)
    if (!this.held.size && this.box.isMarked) due = this.quietSince + QUIET_MS
    if (due === Infinity || (this.timer && this.timer.due <= due)) return
    if (this.timer) clearTimeout(this.timer.handle)
    this.timer = { due, handle: setTimeout(() => this.settle(), Math.max(0, due - Date.now())) }
  }

  private settle() {
    if (this.timer) clearTimeout(this.timer.handle)
    this.timer = undefined
    const now = Date.now()
    for (const [id, list] of [...this.held]) {
      if (list[0]!.at + HOLD_MS > now) continue
      // A phone this slow gets the next messages a page at a time, after it acknowledges.
      for (const ws of this.sockets(id)) {
        ws.serializeAttachment({ ...(ws.deserializeAttachment() as SocketState), live: false })
      }
      this.spill(id)
    }
    if (!this.held.size && this.quietSince + QUIET_MS <= now) this.box.unmark()
    this.arm()
    this.account()
  }

  /** Tells the meter about rows this room wrote, in batches; a few may go uncounted when it hibernates. */
  private account() {
    // Nothing counts rows on a relay with no day and no shares.
    if (!isMetered(this.env)) { this.db.written(); this.alarmsSet = 0; return }
    this.unreported += this.db.written() + this.alarmsSet
    this.alarmsSet = 0
    if (this.unreported < ROWS_PER_REPORT || !this.room) return
    const rows = this.unreported
    this.unreported = 0
    this.ctx.waitUntil(meter(this.env).rowsWritten(this.room, rows))
  }

  /**
   * New stored mail goes to a socket with no page in flight, and at once to a
   * live one, which streams anyway: a live socket must never keep its flag while
   * stored mail after its cursor waits unsent.
   */
  private notify(affected: Set<string>) {
    for (const key of affected) this.waits.wake(key)
    for (const ws of this.ctx.getWebSockets()) {
      const state = ws.deserializeAttachment() as SocketState
      if (state.id && affected.has(state.id) && (!state.pending || state.live)) {
        this.flush(ws, state)
      }
    }
  }

  private flush(ws: WebSocket, state: SocketState) {
    if (!state.id || ws.readyState !== WebSocket.OPEN) return
    try {
      const page = this.box.read(this.room!, state.id, state.cursor)
      // One page in flight bounds reconnect buffering on slow phones.
      for (const message of [...page.notices, ...page.messages]) {
        ws.send(JSON.stringify(message))
        state.cursor = state.pending = message.rseq
      }
      state.live = !page.more
      ws.serializeAttachment(state)
    } catch { ws.close(1011, "delivery-failed") }
  }

  /**
   * Closes sockets that did not sign in within AUTH_MS. A pending timer keeps
   * the room awake, so this needs no alarm (a row written each); it is cleared
   * once no socket is waiting, so a room with signed-in sockets can hibernate.
   */
  private armAuth() {
    if (this.authTimer) clearTimeout(this.authTimer)
    this.authTimer = undefined
    const waiting = this.ctx.getWebSockets().map(ws => ws.deserializeAttachment() as SocketState)
      .filter(state => !state.id && state.until).map(state => state.until)
    if (waiting.length) this.authTimer = setTimeout(() => this.closeUnauthenticated(), Math.max(0, Math.min(...waiting) - Date.now()))
  }

  private closeUnauthenticated() {
    for (const ws of this.ctx.getWebSockets()) {
      const state = ws.deserializeAttachment() as SocketState
      if (!state.id && state.until && state.until <= Date.now()) {
        ws.serializeAttachment({ ...state, until: 0 })
        ws.close(4003, "auth-timeout")
      }
    }
    this.armAuth()
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    try {
      const day = Math.floor(Date.now() / DAY)
      if (this.wsDay !== day) { this.wsDay = day; this.wsUnits = 0 }
      if (this.wsUnits++ % 20 === 0 && isMetered(this.env)) this.ctx.waitUntil(meter(this.env).backgroundRequest(this.room))
      requireValue(typeof raw === "string" && new TextEncoder().encode(raw).length <= MAX_BODY, 413, "too-large")
      const input: unknown = JSON.parse(raw)
      const state = ws.deserializeAttachment() as SocketState
      if (!state.id) {
        const data = object(input)
        requireValue(data.t === "auth" && Date.now() < state.until, 401, "unauthorized")
        const auth = await credentials(data.id, data.token)
        this.authorize(auth)
        const current = ws.deserializeAttachment() as SocketState
        requireValue(!current.id && Date.now() < current.until && ws.readyState === WebSocket.OPEN, 401, "unauthorized")
        state.id = auth.id
        state.until = 0
        state.cursor = integer(data.after ?? 0)
        ws.serializeAttachment(state)
        this.armAuth()
        if (state.id === HOST) {
          for (const older of this.ctx.getWebSockets()) {
            const previous = older.deserializeAttachment() as SocketState
            if (older !== ws && previous.id === HOST) {
              older.serializeAttachment({ ...previous, id: null, until: 0 })
              older.close(REPLACED, "replaced")
            }
          }
        }
        ws.send(JSON.stringify({ t: "ready" }))
        // A new socket reads from storage, so what an earlier one was given goes there first.
        this.spill(state.id)
        const ready = ws.deserializeAttachment() as SocketState
        if (!ready.pending) this.flush(ws, ready)
        return
      }
      requireValue(this.member(state.id), 401, "unauthorized")
      for (const receipt of this.receive(state.id, input)) ws.send(JSON.stringify(receipt))
    } catch (e) {
      if (e instanceof HttpError && e.message === "unknown-recipient") ws.close(1008, "unknown-recipient")
      else if (e instanceof HttpError || e instanceof SyntaxError) ws.close(e instanceof HttpError && e.status === 413 ? 1009 : 1008, "invalid-message")
      else ws.close(1011, "relay-error")
    } finally { this.account() }
  }

  /** Held mail with no open socket left to acknowledge it is stored. */
  private orphans() {
    for (const id of [...this.held.keys()]) if (!this.sockets(id).length) this.spill(id)
    this.account()
  }

  webSocketClose(ws: WebSocket) {
    if (ws.readyState !== WebSocket.CLOSED) ws.close()
    this.orphans()
  }

  webSocketError(ws: WebSocket) {
    ws.close(1011, "socket-error")
    this.orphans()
  }
}
