import type { Envelope } from "@afar/protocol";

import type { Connection } from "../model/types";
import type { PairedComputer } from "./device-store";
import type { LinkState } from "./link-state";
import { KEEP_MS, type Outbox } from "./outbox";
import { GoneWatch, probeRoom } from "./room-gone";

// The phone's WebSocket to its room on the relay. It authenticates, reads the
// inbox in order, acknowledges only after the caller has handled and saved a
// batch, resends what the relay has not stored, and reconnects on its own. The
// relay sees ciphertext only; opening envelopes is the caller's job.

export type Outbound = Envelope & { k?: "d" };

/** One inbox entry: an envelope, or a notice that older entries were dropped. */
export type Inbound = { rseq: number; envelope: Envelope } | { rseq: number; evicted: true };

export type LinkStatus = Connection | "revoked";

export interface SocketHandlers {
  /** Handle a batch in order; the socket acknowledges once this resolves, unless `handled` is given. */
  receive(batch: Inbound[]): Promise<void>;
  /**
   * Given, the caller commits the read position itself: it saves what it
   * handled through `through` and then calls `commit`, so the relay drops
   * nothing a reload could still lose (live.ts).
   */
  handled?(through: number): void;
  status(status: LinkStatus): void;
  /** Called each time the relay accepts the socket. */
  ready(): void;
  /**
   * The page shows again after a while away with the socket still open: send
   * something the relay answers (a ping), which proves the socket alive or
   * ends it fast (RESUME_ANSWER_MS).
   */
  resumed?(): void;
  /** A message too large for any frame the relay accepts: it never goes. */
  tooLarge?(seq: number): void;
  /** The relay stored a message of this phone: the link's share of a round trip (round-trip.ts). */
  stored?(seq: number): void;
}

const BACKOFF_S = [1, 2, 4, 8, 15, 30];
const OFFLINE_AFTER = 3;
const HIDDEN_CLOSE_MS = 30_000;
/**
 * How long the relay may stay silent while it owes an answer before the phone
 * asks whether it is slow or gone: the socket stays, and a second one is
 * dialled beside it (dialSpare).
 */
export const ANSWER_MS = 10_000;
/**
 * How long a socket may take to open. A handshake through Funnel on a phone
 * network takes a few seconds; one that stalls past this (a lost packet, a
 * network change) is given up and dialled again, as nothing else ends it.
 */
export const OPEN_MS = 15_000;
/** How long the read asking whether this device was removed may take before the socket dials again anyway. */
export const REVOKED_READ_MS = 5_000;
/**
 * Away this long, an open socket must prove itself when the page shows again:
 * iOS suspends a hidden page, timers included, and its socket can come back
 * looking open with nothing behind it.
 */
const RESUME_CHECK_MS = 5_000;
/** How long that proof may take; past it the phone dials again at once, with no backoff. */
const RESUME_ANSWER_MS = 3_000;
/**
 * Heard from the relay this lately, an open socket is trusted when the person
 * pulls to refresh; quiet longer, it proves itself as after time away.
 */
const QUIET_MS = 15_000;
const MAX_BATCH = 2_000;
/** The relay refuses a frame over 256 KiB and closes the socket; stay under it with room to spare. */
export const MAX_FRAME_BYTES = 250_000;
/**
 * How long what the person sent is kept after the relay stored it: a relay
 * move hands it to the next relay, where the computer may never have read it
 * on the old one. The computer drops what it already had by sequence number.
 */
const HAND_OVER_MS = 10 * 60_000;

export class RelaySocket {
  private ws: WebSocket | undefined;
  private isReady = false;
  private attempt = 0;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private hiddenTimer: ReturnType<typeof setTimeout> | undefined;
  private answerTimer: ReturnType<typeof setTimeout> | undefined;
  private openTimer: ReturnType<typeof setTimeout> | undefined;
  /**
   * A second socket dialled while the one in use owes an answer past
   * ANSWER_MS (dialSpare), with its own OPEN_MS: whichever the relay answers
   * first carries the link.
   */
  private spare: { ws: WebSocket; timer: ReturnType<typeof setTimeout> } | undefined;
  /**
   * The link reads as down while the socket in use stays open: a spare
   * stalled too, which says nothing for sure. A late answer on that socket
   * brings the link back at once, with no new handshake; meanwhile spares are
   * dialled again on the usual backoff.
   */
  private isHeldOpen = false;
  /** When the page was hidden, to tell a glance away from a phone that slept. */
  private hiddenAt: number | undefined;
  /** When the relay last said anything on the socket in use. */
  private heardAt = 0;
  /** Set while an open socket proves itself: since when, and whether anything went on it to answer. */
  private proof: { since: number; wrote: boolean; timer: ReturnType<typeof setTimeout> } | undefined;
  private release: (() => void) | undefined;
  private stopped = false;
  /** Another tab took the socket: this one reads nothing until the person uses it here again. */
  private isElsewhere = false;
  private readonly outbox = new Map<number, Outbound>();
  /** The queued ones that also wait in storage, with when they were sent. */
  private readonly durable = new Map<number, number>();
  /** Durable ones the relay stored lately, for a relay move (HAND_OVER_MS). */
  private readonly recent = new Map<number, { envelope: Outbound; at: number }>();
  private inbox: Inbound[] = [];
  private draining = false;
  private idleWaiters: (() => void)[] = [];
  /** Whether the relay still knows this phone's room, from its answers while the socket cannot open (room-gone.ts). */
  private readonly gone = new GoneWatch();
  /** Counts the times the relay accepted a socket, so a probe sent before one says nothing after it. */
  private readies = 0;

  constructor(
    private readonly computer: PairedComputer,
    private readonly link: LinkState,
    private readonly handlers: SocketHandlers,
    private readonly kept: Outbox<Outbound>,
    /** Sent on the direct link and not yet confirmed: the link sends it again by the relay, in order, if it goes. */
    private readonly isOnLink: (seq: number) => boolean = () => false,
  ) {}

  start(): void {
    this.loadKept();
    addEventListener("online", this.wake);
    document.addEventListener("visibilitychange", this.onVisibility);
    // One tab per phone holds the socket: two readers would acknowledge each other's messages.
    // The newest tab takes it, and the one it took it from says so (live.ts useHere: a reload takes it back).
    // A page on plain http has no locks: each tab keeps its own socket there.
    if (!navigator.locks) return this.connect();
    this.holdLock();
  }

  private holdLock() {
    void navigator.locks.request(`afar:socket:${this.computer.room}`, { steal: true }, () => {
      if (this.stopped) return;
      this.connect();
      return new Promise<void>(resolve => (this.release = resolve));
    }).catch(() => this.lostToAnotherTab());
  }

  /** Another tab stole the lock: stop reading and writing here, and say where the link went. */
  private lostToAnotherTab() {
    if (this.stopped) return;
    this.isElsewhere = true;
    this.release = undefined;
    clearTimeout(this.retry);
    this.dropSpare();
    const ws = this.ws;
    this.detach();
    ws?.close(1000, "elsewhere");
    this.handlers.status("elsewhere");
  }

  stop(): void {
    this.stopped = true;
    removeEventListener("online", this.wake);
    document.removeEventListener("visibilitychange", this.onVisibility);
    clearTimeout(this.retry);
    clearTimeout(this.hiddenTimer);
    clearTimeout(this.answerTimer);
    clearTimeout(this.openTimer);
    clearTimeout(this.proof?.timer);
    this.dropSpare();
    this.ws?.close(1000, "closed");
    this.release?.();
  }

  /**
   * Queues envelopes until the relay confirms it stored each one. Durable ones
   * also wait in storage, so they still go if the app closes before that.
   */
  send(envelopes: Outbound[], isDurable = false): void {
    for (const envelope of envelopes) {
      this.outbox.set(envelope.seq, envelope);
      if (isDurable) {
        this.kept.keep(envelope);
        this.durable.set(envelope.seq, Date.now());
      }
    }
    if (this.isReady) this.write(envelopes);
  }

  /**
   * What the next socket of a relay move sends again: everything not yet
   * stored here, and what the person sent lately, stored here or not.
   */
  handOver(now = Date.now()): { durable: Outbound[]; other: Outbound[] } {
    const lately = [...this.recent.values()].filter(entry => now - entry.at < HAND_OVER_MS).map(entry => entry.envelope);
    const waiting = [...this.outbox.values()];
    return {
      durable: [...lately, ...waiting.filter(envelope => this.durable.has(envelope.seq))],
      other: waiting.filter(envelope => !this.durable.has(envelope.seq)),
    };
  }

  /** Envelopes the relay has not yet said it stored. */
  get waiting(): number {
    return this.outbox.size;
  }

  /** Everything through `through` is saved: the relay may drop it, and a new socket starts after it. */
  commit(through: number): void {
    if (through <= this.link.cursor) return;
    this.link.cursor = through;
    if (this.isReady) this.ws?.send(JSON.stringify({ t: "ack", rseq: through }));
  }

  /** Resolves once the batch being handled is done and its cursor saved. */
  async whenIdle(): Promise<void> {
    while (this.draining) await new Promise<void>(resolve => this.idleWaiters.push(resolve));
  }

  /** Takes back one not yet stored by the relay: a queued prompt the person cancelled. */
  drop(seq: number): void {
    this.outbox.delete(seq);
    this.durable.delete(seq);
    this.kept.remove(seq);
  }

  /**
   * What waits in storage joins the queue: sent before the app last closed, or
   * from another tab of the app, which never holds the socket. A message past
   * a day, or sent under an earlier pairing of this room, is dropped; one of
   * this page's own goes by its own age, even if storage could not keep it.
   */
  private loadKept() {
    const now = Date.now();
    for (const [seq, at] of this.durable) {
      if (now - at >= KEEP_MS) {
        this.outbox.delete(seq);
        this.durable.delete(seq);
      }
    }
    for (const envelope of this.kept.load(e => e.from === this.computer.deviceId)) {
      // Sent again here, it could overtake an earlier message still on the link, which the computer would then refuse.
      if (this.isOnLink(envelope.seq)) continue;
      this.outbox.set(envelope.seq, envelope);
      if (!this.durable.has(envelope.seq)) this.durable.set(envelope.seq, now);
    }
  }

  /** In frames the relay accepts; one that could never fit is dropped rather than closing the socket for good. */
  private write(envelopes: Outbound[]) {
    let frame: string[] = [];
    let bytes = 2;
    const flush = () => {
      if (frame.length) this.ws?.send(frame.length === 1 ? frame[0]! : `[${frame.join(",")}]`);
      frame = [];
      bytes = 2;
    };
    for (const envelope of envelopes) {
      const json = JSON.stringify(envelope);
      const size = new TextEncoder().encode(json).length;
      if (size + 2 > MAX_FRAME_BYTES) {
        this.drop(envelope.seq);
        this.handlers.tooLarge?.(envelope.seq);
        continue;
      }
      if (frame.length >= MAX_BATCH || bytes + size + 1 > MAX_FRAME_BYTES) flush();
      frame.push(json);
      bytes += size + 1;
    }
    flush();
    if (this.proof) this.proof.wrote = true;
    this.expectAnswer();
  }

  private connect() {
    if (this.stopped || this.isElsewhere || document.visibilityState === "hidden") return;
    // A socket opening or open stays. One already closing (the hidden close, when the
    // person came back first) is left to finish alone, and a new one dials now.
    if (this.ws && this.ws.readyState < WebSocket.CLOSING) return;
    this.detach();
    this.dropSpare();
    clearTimeout(this.retry);
    const ws = new WebSocket(this.url());
    this.ws = ws;
    this.openTimer = setTimeout(() => {
      if (this.ws !== ws || ws.readyState !== WebSocket.CONNECTING) return;
      this.detach();
      ws.close();
      this.retryLater();
    }, OPEN_MS);
    ws.onopen = () => {
      clearTimeout(this.openTimer);
      this.openTimer = undefined;
      this.authenticate(ws);
      this.expectAnswer();
    };
    this.listen(ws);
  }

  private url() {
    return `${this.computer.relay.replace(/^http/, "ws")}/v1/rooms/${this.computer.room}/ws`;
  }

  private authenticate(ws: WebSocket) {
    ws.send(JSON.stringify({ t: "auth", id: this.computer.deviceId, token: this.computer.deviceToken, after: this.link.cursor }));
  }

  /** What the socket in use hears and how it ends. */
  private listen(ws: WebSocket) {
    ws.onmessage = event => {
      if (this.ws !== ws) return;
      clearTimeout(this.answerTimer);
      this.answerTimer = undefined;
      this.heardAt = Date.now();
      // Heard again before a spare could even open: this one is alive, only slow, and stays.
      if (this.spare?.ws.readyState === WebSocket.CONNECTING) this.dropSpare();
      if (this.isHeldOpen) this.heldBack();
      this.onFrame(String(event.data));
      this.expectAnswer();
    };
    ws.onclose = event => void this.onClose(ws, event);
  }

  /**
   * The socket in use owes an answer and the relay has been silent past
   * ANSWER_MS: a computer too busy to answer soon (the relay runs on it, or
   * the link through it is slow), or a socket with nothing behind it after a
   * network change. Both look the same from here, so nothing is torn down on
   * the clock: the socket stays and a late answer on it is still taken, while
   * a second socket dialled beside it asks the relay afresh. The first the
   * relay answers carries the link (adopt); the link counts as down only when
   * the second cannot open either: it fails, or stalls past OPEN_MS.
   */
  private dialSpare(old: WebSocket) {
    if (this.spare || this.ws !== old || this.stopped) return;
    // A hidden page dials nothing: the socket goes, and the page dials again when it shows.
    if (document.visibilityState === "hidden") return this.spareFailed();
    const ws = new WebSocket(this.url());
    const spare = {
      ws,
      timer: setTimeout(() => {
        if (this.spare === spare && ws.readyState === WebSocket.CONNECTING) this.spareFailed();
      }, OPEN_MS),
    };
    this.spare = spare;
    ws.onopen = () => {
      if (this.spare !== spare) return;
      clearTimeout(spare.timer);
      this.authenticate(ws);
      spare.timer = setTimeout(() => {
        if (this.spare === spare) this.spareFailed();
      }, ANSWER_MS);
    };
    ws.onmessage = event => {
      if (this.spare !== spare) return;
      this.adopt(ws);
      ws.onmessage?.(event);
    };
    ws.onclose = () => {
      if (this.spare === spare) this.spareFailed(true);
    };
  }

  /** The relay answered the spare: it carries the link now, and the old socket (which the relay replaced) is let go. */
  private adopt(ws: WebSocket) {
    const spare = this.spare;
    if (spare?.ws !== ws) return;
    clearTimeout(spare.timer);
    this.spare = undefined;
    const old = this.ws;
    this.detach();
    old?.close(1000, "replaced");
    this.ws = ws;
    this.listen(ws);
  }

  /**
   * Neither the socket in use nor a fresh one reaches the relay: the link is
   * down. A spare the network refused (`isRefused`), or a socket in use that
   * was never ready, ends the socket in use, and the phone dials again as after
   * any close. A spare that only stalled proves nothing: the socket in use
   * stays open behind the down status (isHeldOpen), so a relay that was only
   * frozen answers on it and the link is back at once, while another spare is
   * dialled on the usual backoff.
   */
  private spareFailed(isRefused = false) {
    this.dropSpare();
    const ws = this.ws;
    if (!isRefused && ws && this.isReady && ws.readyState === WebSocket.OPEN && document.visibilityState !== "hidden") {
      this.isHeldOpen = true;
      this.attempt += 1;
      this.handlers.status(this.downStatus());
      clearTimeout(this.retry);
      this.retry = setTimeout(() => this.dialSpare(ws), this.backoff());
      return;
    }
    this.detach();
    ws?.close();
    this.retryLater();
  }

  /**
   * The socket held open answered after all: the link is up again on it, as
   * it was, still signed in, so nothing is written again; the caller hears it
   * came up as after a ready (it greets the computer, which sends what is on
   * screen again).
   */
  private heldBack() {
    this.isHeldOpen = false;
    this.attempt = 0;
    clearTimeout(this.retry);
    // A spare still opening was dropped as this socket spoke (listen); one already signed in has
    // replaced this socket at the relay, so it carries on and its ready adopts it.
    this.handlers.status("live");
    this.handlers.ready();
  }

  private dropSpare() {
    const spare = this.spare;
    if (!spare) return;
    this.spare = undefined;
    clearTimeout(spare.timer);
    spare.ws.close(1000, "not needed");
  }

  /** Lets go of the current socket: whatever it still says is ignored. */
  private detach() {
    this.ws = undefined;
    this.isHeldOpen = false;
    this.isReady = false;
    clearTimeout(this.proof?.timer);
    this.proof = undefined;
    this.inbox = [];
    clearTimeout(this.answerTimer);
    this.answerTimer = undefined;
    clearTimeout(this.openTimer);
    this.openTimer = undefined;
  }

  /**
   * After a network change a socket can stay open with nothing behind it, and
   * never close. So while the relay owes an answer (ready to the auth, a
   * receipt for a message written), silence past ANSWER_MS dials a spare
   * beside it, which tells a slow relay from a gone one (dialSpare).
   */
  private expectAnswer() {
    const ws = this.ws;
    if (this.stopped || !ws || this.answerTimer || (this.isReady && !this.outbox.size)) return;
    this.answerTimer = setTimeout(() => {
      this.answerTimer = undefined;
      if (this.ws !== ws || (this.isReady && !this.outbox.size)) return;
      // Still uploading: a slow link, not a dead one.
      if (ws.bufferedAmount > 0) return this.expectAnswer();
      this.dialSpare(ws);
    }, ANSWER_MS);
  }

  /**
   * An open socket that may have nothing behind it proves itself with what
   * `ask` sends (a ping), which may go a moment later, once sealed: the relay
   * answers each message it stores. Silent for RESUME_ANSWER_MS after that and
   * a spare asks the relay at once, with no backoff (dialSpare): the first
   * socket the relay answers carries the link, and what waits goes again on
   * the spare if it wins. Nothing to prove when nothing went on it (the ping
   * took the direct link).
   */
  private prove(ask: () => void) {
    const ws = this.ws;
    clearTimeout(this.proof?.timer);
    const proof = {
      since: Date.now(),
      wrote: false,
      timer: setTimeout(() => {
        if (this.proof !== proof) return;
        this.proof = undefined;
        if (this.ws !== ws || !ws || !proof.wrote || this.heardAt >= proof.since) return;
        // Still uploading: a slow link, not a dead one, left to the answer timer.
        if (ws.bufferedAmount > 0) return;
        // A spare asks the relay at once, as a new dial did: a socket with nothing behind it is replaced as fast,
        // and one whose computer was only slow keeps the link if it answers first (dialSpare).
        this.dialSpare(ws);
      }, RESUME_ANSWER_MS),
    };
    this.proof = proof;
    ask();
  }

  /**
   * Pulled to refresh. A socket down dials now, and its ready asks the
   * computer anew; an open one heard from within QUIET_MS is kept as it is and
   * `ask` goes at once. One quiet longer proves itself with `ask` first: a
   * handshake through Funnel on a phone network costs several round trips, so
   * a healthy socket is never redialled.
   */
  refresh(ask: () => void): void {
    if (!this.isReady || this.ws?.readyState !== WebSocket.OPEN) return this.wake();
    if (Date.now() - this.heardAt < QUIET_MS) return ask();
    this.prove(ask);
  }

  private onFrame(raw: string) {
    let frame: Record<string, unknown>;
    try {
      frame = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }
    if (frame.t === "ready") {
      this.isReady = true;
      this.attempt = 0;
      this.readies += 1;
      this.gone.clear();
      this.handlers.status("live");
      this.handlers.ready();
      this.loadKept();
      if (this.outbox.size) this.write([...this.outbox.values()]);
      return;
    }
    if (frame.t === "stored" && typeof frame.seq === "number") {
      this.handlers.stored?.(frame.seq);
      const envelope = this.outbox.get(frame.seq);
      if (envelope && this.durable.has(frame.seq)) this.recent.set(frame.seq, { envelope, at: Date.now() });
      for (const [seq, entry] of this.recent) if (Date.now() - entry.at >= HAND_OVER_MS) this.recent.delete(seq);
      this.outbox.delete(frame.seq);
      this.durable.delete(frame.seq);
      this.kept.remove(frame.seq);
      return;
    }
    const rseq = frame.rseq;
    // Already handled and saved: the relay's replay on a spare that took over overlaps what the old socket gave.
    if (typeof rseq !== "number" || rseq <= this.link.cursor) return;
    if (frame.t === "evicted") this.inbox.push({ rseq, evicted: true });
    else if (frame.envelope && typeof frame.envelope === "object") this.inbox.push({ rseq, envelope: frame.envelope as Envelope });
    void this.drain();
  }

  private async drain() {
    if (this.draining) return;
    this.draining = true;
    try {
      while (this.inbox.length) {
        const batch = this.inbox.splice(0);
        await this.handlers.receive(batch);
        const through = Math.max(...batch.map(item => item.rseq));
        if (this.handlers.handled) {
          this.handlers.handled(through);
          continue;
        }
        this.link.cursor = Math.max(this.link.cursor, through);
        this.link.save();
        if (this.isReady) this.ws?.send(JSON.stringify({ t: "ack", rseq: this.link.cursor }));
      }
    } catch {
      // A handler failed before it could persist the batch. Redial from the committed cursor.
      if (!this.stopped && this.ws) {
        const ws = this.ws;
        this.dropSpare();
        this.detach();
        ws.close();
        this.retryLater();
      }
    } finally {
      this.draining = false;
      for (const wake of this.idleWaiters.splice(0)) wake();
    }
  }

  private async onClose(ws: WebSocket, event: CloseEvent) {
    if (this.ws !== ws) return;
    const wasReady = this.isReady;
    this.detach();
    if (this.stopped) return;
    // A spare is under way (dialSpare): it carries the link once the relay answers it, or the link counts as down.
    // The relay closes the old socket itself when the spare signs in.
    if (this.spare && event.code !== 4001) return;
    // The relay refuses a removed device at auth with a generic close; ask it plainly.
    if (event.code === 4001 || (!wasReady && event.code === 1008 && (await this.isRevoked()))) {
      this.stopped = true;
      this.dropSpare();
      this.handlers.status("revoked");
      return;
    }
    // Any close, the hidden one too: the status says so, and a visible page dials again.
    this.retryLater();
    // Refused before it opened: the relay may no longer know the room. Asked beside the retry, which it never delays.
    if (!wasReady) void this.checkRoom();
  }

  /** How the link reads while down: gone once the relay said so often enough, else by how long it has been down. */
  private downStatus(): LinkStatus {
    if (this.gone.isGone) return "gone";
    return this.attempt > OFFLINE_AFTER || !navigator.onLine ? "offline" : "reconnecting";
  }

  private retryLater() {
    this.attempt += 1;
    this.handlers.status(this.downStatus());
    this.retry = setTimeout(() => this.connect(), this.backoff());
  }

  private backoff() {
    return (BACKOFF_S[this.attempt - 1] ?? BACKOFF_S.at(-1)!) * 1000 * (0.8 + Math.random() * 0.4);
  }

  /** Asks the relay whether it knows the room; an answer that changes whether the pairing is gone changes the status. */
  private async checkRoom() {
    if (!navigator.onLine) return;
    const readies = this.readies;
    const answer = await probeRoom(this.computer);
    if (this.stopped || this.isElsewhere || this.isReady || readies !== this.readies) return;
    if (this.gone.answer(answer, Date.now())) this.handlers.status(this.downStatus());
  }

  /** Whether the relay refuses this device; a read that stalls past REVOKED_READ_MS says no, so the socket dials again. */
  private async isRevoked(): Promise<boolean> {
    const read = fetch(`${this.computer.relay}/v1/rooms/${this.computer.room}/poll?wait=0`, {
      headers: { "x-afar-id": this.computer.deviceId, authorization: `Bearer ${this.computer.deviceToken}` },
      signal: AbortSignal.timeout(REVOKED_READ_MS),
    }).then(response => response.status === 401 || response.status === 403, () => false);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<boolean>(resolve => (timer = setTimeout(() => resolve(false), REVOKED_READ_MS)));
    try {
      return await Promise.race([read, late]);
    } finally {
      clearTimeout(timer);
    }
  }

  private readonly wake = () => {
    this.attempt = 0;
    // The network is back, or the person asked: a socket held open asks on a spare now.
    if (this.isHeldOpen && this.ws) {
      clearTimeout(this.retry);
      return this.dialSpare(this.ws);
    }
    this.connect();
  };

  private readonly onVisibility = () => {
    clearTimeout(this.hiddenTimer);
    if (document.visibilityState === "visible") {
      const away = this.hiddenAt === undefined ? 0 : Date.now() - this.hiddenAt;
      this.hiddenAt = undefined;
      const resumed = this.handlers.resumed;
      if (away < RESUME_CHECK_MS || !this.isReady || this.ws?.readyState !== WebSocket.OPEN || !resumed) return this.wake();
      return this.prove(resumed);
    }
    this.hiddenAt = Date.now();
    // Nothing streams in the background; push takes over (architecture.md, "On the phone").
    this.hiddenTimer = setTimeout(() => {
      this.dropSpare();
      this.ws?.close(1000, "hidden");
    }, HIDDEN_CLOSE_MS);
  };
}
