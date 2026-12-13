import {
  BYE_FRAME, DIRECT_LABEL, DirectPath, FrameJoiner, HEARTBEAT_FRAME, HEARTBEAT_MS, SILENCE_MS, ackFrame, splitEnvelope,
  type Envelope, type Marks, type Message,
} from "@afar/protocol";
import { newId } from "../model/ids";

// The phone's end of the direct link (docs/direct-link.md): a WebRTC data
// channel to the computer's helper that carries the same sealed envelopes as
// the relay. The phone offers through the relay (sealed, so the relay cannot
// swap the DTLS fingerprint), uses the link once it opens, and falls back to
// the relay the moment it closes, goes quiet or the page hides. What it sent
// on the link and the computer did not acknowledge goes again by the relay,
// first and in order, and what the relay took and the computer did not
// acknowledge goes again on a new link first (DirectPath), so nothing is lost
// or repeated.

export type Outbound = Envelope & { k?: "d" };
export type LinkKind = "direct" | "relay";
type RtcIn = Extract<Message, { type: "rtc.answer" | "rtc.bye" }>;
type Strip<M> = M extends { v: 1 } ? Omit<M, "v"> : never;
export type RtcOut = Strip<Extract<Message, { type: "rtc.offer" | "rtc.ice" | "rtc.bye" }>>;

/** Free public STUN servers, for the address the phone has on the internet. No TURN unless the person asks. */
export const STUN_SERVERS: RTCIceServer[] = [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }];
/** How long an offer waits for ICE gathering before it goes with what it has (later ones follow as rtc.ice). */
export const GATHER_MS = 1_500;
/** An offer not open by then is given up. */
export const CONNECT_MS = 20_000;
/** Waits between attempts after a failure, longest last. */
export const RETRY_S = [10, 60, 300, 1800];
/** After the computer says it cannot (direct off there, or no helper), the phone asks again after this long. */
export const REFUSED_MS = 10 * 60_000;
/** Its helper waiting to be accepted there: asked again this soon, so the link opens about a minute after the person says yes. */
export const UNACCEPTED_MS = 60_000;
/** Dial only a computer heard from this recently: an offer to one asleep would wait in its mailbox for nothing. */
export const HEARD_MS = 60_000;
/**
 * Back on screen (the phone unlocked, the app switched to), a computer heard
 * from this recently is dialled as soon as the relay is up, beside the ping,
 * not a round trip later when the ping's answer says it is awake.
 */
export const BACK_HEARD_MS = 15 * 60_000;
/** Unsent bytes past this on the channel: the link cannot keep up, the relay takes over. */
const BUFFER_CAP = 8 * 1024 * 1024;
const ACK_DELAY_MS = 30;
const ICE_BATCH_MS = 300;

export interface DirectHandlers {
  /** A signalling message for the computer, sealed and sent through the relay. */
  signal(message: RtcOut): void;
  /** One envelope from the link, handled as the relay's would be. */
  receive(envelope: Envelope): Promise<void>;
  /** This phone's handled marks, acknowledged to the computer's writers. */
  marks(): Marks;
  /** Envelopes for the relay, in this order. */
  relay(envelopes: Outbound[], isDurable: boolean): void;
  /** A durable envelope sent on the link waits in storage until acknowledged, so a closed app still sends it. */
  keep(envelope: Outbound): void;
  drop(seq: number): void;
  /** The link opened (direct) or the relay carries everything again. */
  kind(kind: LinkKind): void;
  /** Why the computer last said it cannot open a link (`unaccepted`: its helper waits to be accepted there); none once one opens. */
  refused?(why: string | undefined): void;
}

export interface DirectOptions {
  isEnabled(): boolean;
  /** TURN servers from the relay when the person turned TURN on; none otherwise or when the relay has none. */
  turnServers(): Promise<RTCIceServer[]>;
  createPeer?(config: RTCConfiguration): RTCPeerConnection;
  now?(): number;
  /** The link this phone last offered, kept past the page: a page ended without a goodbye is said goodbye for by the next. */
  lastLink?: { read(): string | null; keep(linkId: string | null): void };
}

export class DirectLink {
  private pc: RTCPeerConnection | undefined;
  private dc: RTCDataChannel | undefined;
  private linkId: string | undefined;
  private isOpen = false;
  private dialedAt = 0;
  private hasOffered = false;
  /**
   * An ICE restart's new offer is on its way: candidates gathered meanwhile
   * carry its new credentials and go in that offer, never ahead of it as
   * rtc.ice, which the helper would add under the old ones.
   */
  private isRestarting = false;
  private wasAnswered = false;
  private readonly path: DirectPath<Outbound>;
  private readonly durable = new Set<number>();
  private joiner = new FrameJoiner();
  private part = 0;
  private heardAt = 0;
  private wroteAt = 0;
  private computerHeardAt = 0;
  /** Shown again since the last dial: BACK_HEARD_MS applies. */
  private isBack = false;
  private attempt = 0;
  private retryAt = 0;
  private refusedUntil = 0;
  private isRelayReady = false;
  private isStopped = false;
  private timer: ReturnType<typeof setInterval> | undefined;
  private ackTimer: ReturnType<typeof setTimeout> | undefined;
  private iceTimer: ReturnType<typeof setTimeout> | undefined;
  private lateCandidates: string[] = [];
  private inbound: Promise<void> = Promise.resolve();
  private readonly now: () => number;

  constructor(private readonly handlers: DirectHandlers, private readonly options: DirectOptions) {
    this.now = options.now ?? Date.now;
    this.path = new DirectPath<Outbound>(this.now);
  }

  start(): void {
    document.addEventListener("visibilitychange", this.onVisibility);
    addEventListener("online", this.onNetwork);
    connection()?.addEventListener?.("change", this.onNetwork);
    this.timer = setInterval(() => this.tick(), 1_000);
  }

  stop(): void {
    this.isStopped = true;
    document.removeEventListener("visibilitychange", this.onVisibility);
    removeEventListener("online", this.onNetwork);
    connection()?.removeEventListener?.("change", this.onNetwork);
    clearInterval(this.timer);
    this.close("stopped", false);
  }

  /** The relay socket is up (ready) or down; offers travel through it. */
  relay(isReady: boolean): void {
    this.isRelayReady = isReady;
    if (!isReady) return;
    this.endLeftover();
    this.maybeDial();
  }

  /**
   * The system ended the last page with its link open: the computer would go
   * on answering there, unheard, until it finds the link silent.
   */
  private endLeftover() {
    const left = this.options.lastLink?.read();
    if (!left || left === this.linkId) return;
    this.options.lastLink?.keep(null);
    this.handlers.signal({ type: "rtc.bye", linkId: left, reason: "gone" });
  }

  /** The computer said something: it is awake, so an offer will be read. */
  heard(): void {
    const wasQuiet = this.now() - this.computerHeardAt >= HEARD_MS;
    this.computerHeardAt = this.now();
    if (wasQuiet) this.maybeDial();
  }

  get kind(): LinkKind {
    return this.isOpen ? "direct" : "relay";
  }

  /** A message the link took and the computer has not confirmed: the relay socket must not send it again on its own. */
  holds(seq: number): boolean {
    return this.path.holds(seq);
  }

  /** A signalling answer from the computer. */
  signal(message: RtcIn): void {
    if (message.type === "rtc.answer") {
      if (!this.pc || message.linkId !== this.linkId) return;
      this.wasAnswered = true;
      const pc = this.pc;
      void pc.setRemoteDescription({ type: "answer", sdp: message.sdp }).catch(() => {
        if (this.pc === pc) this.close("failed", true);
      });
      return;
    }
    if (message.linkId !== undefined && message.linkId !== this.linkId) return;
    if (message.reason === "off" || message.reason === "unavailable") {
      this.refusedUntil = this.now() + (message.detail === "unaccepted" ? UNACCEPTED_MS : REFUSED_MS);
      this.handlers.refused?.(message.detail ?? message.reason);
    }
    this.close(message.reason, message.reason === "failed");
  }

  /**
   * Sends envelopes in order: on the link once this writer may use it, else by
   * the relay, after anything the link took and lost.
   */
  send(envelopes: Outbound[], isDurable: boolean): void {
    if (isDurable) for (const envelope of envelopes) this.durable.add(envelope.seq);
    this.route(envelopes);
  }

  private route(envelopes: Outbound[]) {
    // What goes by the relay is kept for a link only while one is being set up or is open.
    this.path.keepsTail = this.options.isEnabled() && this.linkId !== undefined;
    const plan = this.path.plan(this.openLink());
    if (plan.resend.length) this.toRelay(plan.resend);
    if (plan.close) this.close("stuck", true);
    if (!plan.direct) {
      for (const envelope of envelopes) this.path.sent(envelope, false);
      this.toRelay(envelopes);
      return;
    }
    // First what the relay took and the computer has not confirmed: its relay copies then arrive as repeats.
    for (const envelope of plan.replay) {
      if (!this.write(...splitEnvelope(JSON.stringify(envelope), ++this.part))) return this.broke(envelopes);
    }
    for (const [index, envelope] of envelopes.entries()) {
      this.path.sent(envelope, true);
      if (this.durable.has(envelope.seq)) this.handlers.keep(envelope);
      if (!this.write(...splitEnvelope(JSON.stringify(envelope), ++this.part))) return this.broke(envelopes.slice(index + 1));
    }
  }

  /** The link broke under a write: it and everything unconfirmed go by the relay, then the rest. */
  private broke(rest: Outbound[]) {
    this.close("write failed", true);
    for (const later of rest) this.path.sent(later, false);
    this.toRelay(rest);
  }

  /** Tells the computer what this phone has handled (after a relay batch too, so its writers can move). */
  acknowledge(): void {
    if (!this.isOpen || this.ackTimer) return;
    this.ackTimer = setTimeout(() => {
      this.ackTimer = undefined;
      if (this.isOpen) this.write(ackFrame(this.handlers.marks()));
    }, ACK_DELAY_MS);
  }

  private openLink(): string | undefined {
    return this.isOpen ? this.linkId : undefined;
  }

  private toRelay(envelopes: Outbound[]) {
    // Runs of the same durability keep their order across the relay socket's two queues.
    let run: Outbound[] = [];
    let runDurable = false;
    const flush = () => {
      if (run.length) this.handlers.relay(run, runDurable);
      run = [];
    };
    for (const envelope of envelopes) {
      const isDurable = this.durable.has(envelope.seq);
      if (run.length && isDurable !== runDurable) flush();
      runDurable = isDurable;
      run.push(envelope);
    }
    flush();
  }

  private maybeDial() {
    const now = this.now();
    // A dial under way (waiting for TURN, gathering, or offered) is not started again.
    if (this.isStopped || this.pc || this.linkId !== undefined || !this.isRelayReady || !this.options.isEnabled()) return;
    if (document.visibilityState === "hidden" || now < this.retryAt || now < this.refusedUntil) return;
    if (now - this.computerHeardAt >= (this.isBack ? BACK_HEARD_MS : HEARD_MS)) return;
    if (!this.options.createPeer && typeof RTCPeerConnection === "undefined") return;
    void this.dial();
  }

  private async dial() {
    const linkId = newId();
    this.linkId = linkId;
    this.dialedAt = this.now();
    this.isBack = false;
    this.hasOffered = false;
    this.isRestarting = false;
    this.wasAnswered = false;
    this.joiner = new FrameJoiner();
    const turn = await this.options.turnServers().catch(() => []);
    if (this.linkId !== linkId || this.isStopped) return;
    const config: RTCConfiguration = { iceServers: [...STUN_SERVERS, ...turn] };
    let pc: RTCPeerConnection;
    try {
      pc = this.options.createPeer ? this.options.createPeer(config) : new RTCPeerConnection(config);
    } catch {
      return this.close("failed", true);
    }
    this.pc = pc;
    const dc = pc.createDataChannel(DIRECT_LABEL, { ordered: true });
    this.dc = dc;
    dc.onopen = () => this.onOpen(dc);
    dc.onmessage = event => this.onFrame(dc, event.data);
    dc.onclose = () => { if (this.dc === dc) this.close("channel closed", true); };
    pc.onicecandidate = event => this.onCandidate(pc, event.candidate);
    pc.onconnectionstatechange = () => {
      if (this.pc === pc && pc.connectionState === "failed") this.close("failed", true);
    };
    pc.oniceconnectionstatechange = () => {
      // A path that went away (a new network, a lock screen): ICE looks for another and keeps the channel.
      if (this.pc === pc && pc.iceConnectionState === "disconnected") this.restartIce();
    };
    pc.onnegotiationneeded = () => { if (this.pc === pc && this.hasOffered) void this.offer(pc, linkId); };
    await this.offer(pc, linkId);
  }

  /** Sends this connection's offer once ICE gathered (or GATHER_MS passed); an ICE restart sends it again. */
  private async offer(pc: RTCPeerConnection, linkId: string) {
    try {
      await pc.setLocalDescription(await pc.createOffer());
      await gathered(pc, GATHER_MS);
    } catch {
      if (this.pc === pc) this.close("failed", true);
      return;
    }
    if (this.pc !== pc || !pc.localDescription) return;
    this.hasOffered = true;
    this.isRestarting = false;
    this.lateCandidates = [];
    this.options.lastLink?.keep(linkId);
    this.handlers.signal({ type: "rtc.offer", linkId, sdp: pc.localDescription.sdp });
  }

  private onCandidate(pc: RTCPeerConnection, candidate: RTCIceCandidate | null) {
    // Before the offer went, gathering adds them to it; after, they follow in small batches.
    if (this.pc !== pc || !this.hasOffered || this.isRestarting || !candidate?.candidate || !this.linkId) return;
    this.lateCandidates.push(candidate.candidate);
    if (this.iceTimer) return;
    this.iceTimer = setTimeout(() => {
      this.iceTimer = undefined;
      const candidates = this.lateCandidates.splice(0, 32);
      if (candidates.length && this.pc === pc && this.linkId) this.handlers.signal({ type: "rtc.ice", linkId: this.linkId, candidates });
    }, ICE_BATCH_MS);
  }

  private restartIce() {
    const pc = this.pc;
    if (!pc || !this.hasOffered) return;
    // restartIce raises negotiationneeded, whose new offer keeps the link id: the helper restarts ICE on the same link.
    // The new offer goes through the relay and back: it gets a whole silence window to arrive.
    if (typeof pc.restartIce === "function") {
      this.heardAt = this.now();
      this.isRestarting = true;
      pc.restartIce();
    } else this.close("network changed", true);
  }

  private onOpen(dc: RTCDataChannel) {
    if (this.dc !== dc) return;
    this.isOpen = true;
    this.attempt = 0;
    this.heardAt = this.now();
    this.handlers.kind("direct");
    this.handlers.refused?.(undefined);
    // At once: the computer's writers move to the link when it confirms what the relay brought.
    this.write(ackFrame(this.handlers.marks()));
    // And this writer moves now, with what the relay has not delivered yet.
    this.route([]);
  }

  private onFrame(dc: RTCDataChannel, data: unknown) {
    if (this.dc !== dc || typeof data !== "string") return;
    this.heardAt = this.now();
    let frame;
    try {
      frame = this.joiner.push(data);
    } catch {
      return this.close("invalid frame", true);
    }
    if (!frame || frame.t === "hb") return;
    if (frame.t === "bye") return this.close("bye", false);
    if (frame.t === "ack") {
      for (const envelope of this.path.acked(frame.marks)) {
        if (this.durable.delete(envelope.seq)) this.handlers.drop(envelope.seq);
      }
      return;
    }
    let envelope: Envelope;
    try {
      envelope = JSON.parse(frame.json) as Envelope;
    } catch {
      return this.close("invalid frame", true);
    }
    // One at a time, in arrival order, then the marks go back.
    this.inbound = this.inbound.then(() => this.handlers.receive(envelope)).catch(() => undefined).then(() => this.acknowledge());
  }

  /** Writes messages on the open channel; false when it is not open or cannot keep up. */
  private write(...messages: string[]): boolean {
    const dc = this.dc;
    if (!dc || dc.readyState !== "open" || dc.bufferedAmount > BUFFER_CAP) return false;
    try {
      for (const message of messages) dc.send(message);
    } catch {
      return false;
    }
    this.wroteAt = this.now();
    return true;
  }

  /** Ends the link and hands back to the relay what it took and did not confirm; `retry` waits before dialling again. */
  private close(reason: string, retry: boolean) {
    const pc = this.pc;
    const dc = this.dc;
    const wasOpen = this.isOpen;
    const wasDialing = this.linkId !== undefined;
    this.pc = undefined;
    this.dc = undefined;
    this.linkId = undefined;
    this.isOpen = false;
    clearTimeout(this.ackTimer);
    clearTimeout(this.iceTimer);
    this.ackTimer = undefined;
    this.iceTimer = undefined;
    if (dc && dc.readyState === "open") {
      try {
        dc.send(BYE_FRAME);
      } catch {
        // Closing anyway.
      }
    }
    dc?.close();
    pc?.close();
    const back = this.path.fallback();
    if (back.length) this.toRelay(back);
    if (wasOpen) this.handlers.kind("relay");
    if (retry && wasDialing) {
      const wait = RETRY_S[Math.min(this.attempt, RETRY_S.length - 1)]! * 1000;
      this.attempt += 1;
      this.retryAt = this.now() + wait;
    }
    void reason;
  }

  private tick() {
    if (this.isStopped) return;
    const now = this.now();
    if (this.linkId !== undefined && !this.options.isEnabled()) return this.close("off", false);
    // Not open by now, waiting for TURN credentials included: given up, and tried again later.
    if (this.linkId !== undefined && !this.isOpen && now - this.dialedAt >= CONNECT_MS) return this.close("timeout", true);
    if (this.isOpen) {
      if (now - this.heardAt >= SILENCE_MS) return this.close("silent", true);
      if (now - this.wroteAt >= HEARTBEAT_MS && !this.write(HEARTBEAT_FRAME)) return this.close("write failed", true);
      // A link that took messages and confirmed none in a while is stuck: they go by the relay.
      this.route([]);
      if (!this.isOpen) return;
    }
    this.maybeDial();
  }

  private readonly onVisibility = () => {
    // A hidden page stops running soon (iOS), and push takes over: say goodbye while it can.
    if (document.visibilityState === "hidden") return this.close("hidden", false);
    // Back: dial again now, unless the computer never answered the last offer.
    if (this.wasAnswered || this.attempt === 0) this.retryAt = 0;
    this.isBack = true;
    this.maybeDial();
  };

  private readonly onNetwork = () => {
    if (this.pc && this.isOpen) return this.restartIce();
    if (this.wasAnswered) this.retryAt = 0;
    this.maybeDial();
  };
}

/** A candidate on the phone's address on the internet (STUN) or a TURN server: one the helper, on another network, can reach. */
export function isReachable(candidate: string): boolean {
  return / typ (srflx|relay)( |$)/.test(candidate);
}

/**
 * Resolves once ICE gathering completes, the first candidate the helper can
 * reach is in (isReachable: the rest follow as rtc.ice), or after `ms` with
 * what it has. A phone's host candidates are mDNS names the helper skips, and
 * gathering often completes only after every STUN server and interface gave
 * up, so waiting for it would hold the offer back by the whole `ms`.
 */
function gathered(pc: RTCPeerConnection, ms: number): Promise<void> {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise(resolve => {
    const done = () => {
      clearTimeout(timer);
      pc.removeEventListener("icegatheringstatechange", check);
      pc.removeEventListener("icecandidate", found);
      resolve();
    };
    const check = () => { if (pc.iceGatheringState === "complete") done(); };
    const found = (event: Event) => {
      const candidate = (event as RTCPeerConnectionIceEvent).candidate?.candidate;
      if (candidate && isReachable(candidate)) done();
    };
    const timer = setTimeout(done, ms);
    pc.addEventListener("icegatheringstatechange", check);
    pc.addEventListener("icecandidate", found);
  });
}

/** The Network Information API where the browser has it (Android Chrome), for Wi-Fi to cellular moves. */
function connection(): EventTarget | undefined {
  return (navigator as Navigator & { connection?: EventTarget }).connection;
}
