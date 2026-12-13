import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BLOCK_SIZE, type Envelope, type Marks } from "@afar/protocol";

import { BACK_HEARD_MS, CONNECT_MS, DirectLink, GATHER_MS, HEARD_MS, REFUSED_MS, UNACCEPTED_MS, isReachable, type DirectHandlers, type DirectOptions, type LinkKind, type Outbound, type RtcOut } from "./direct";

// A browser with just enough WebRTC for the link manager: a peer connection
// that offers at once, and a channel the test opens, feeds and closes.
class FakeChannel {
  readyState: RTCDataChannelState = "connecting";
  bufferedAmount = 0;
  sent: string[] = [];
  onopen?: () => void;
  onmessage?: (event: { data: unknown }) => void;
  onclose?: () => void;
  send(text: string) {
    if (this.readyState !== "open") throw new Error("not open");
    this.sent.push(text);
  }
  close() {
    this.readyState = "closed";
  }
  open() {
    this.readyState = "open";
    this.onopen?.();
  }
  deliver(text: string) {
    this.onmessage?.({ data: text });
  }
  /** The other side went away. */
  drop() {
    this.readyState = "closed";
    this.onclose?.();
  }
}

class FakePeer {
  static all: FakePeer[] = [];
  iceGatheringState: RTCIceGatheringState = "complete";
  connectionState: RTCPeerConnectionState = "new";
  iceConnectionState: RTCIceConnectionState = "new";
  localDescription: RTCSessionDescriptionInit | null = null;
  remote: RTCSessionDescriptionInit | undefined;
  channel: FakeChannel | undefined;
  restarts = 0;
  isClosed = false;
  onicecandidate?: (event: { candidate: { candidate: string } | null }) => void;
  onconnectionstatechange?: () => void;
  oniceconnectionstatechange?: () => void;
  onnegotiationneeded?: () => void;
  constructor(readonly config: RTCConfiguration) {
    FakePeer.all.push(this);
  }
  createDataChannel(label: string) {
    expect(label).toBe("afar");
    this.channel = new FakeChannel();
    return this.channel;
  }
  async createOffer() {
    return { type: "offer" as const, sdp: `v=0\r\na=offer-${FakePeer.all.length}-${this.restarts}\r\n` };
  }
  async setLocalDescription(description: RTCSessionDescriptionInit) {
    this.localDescription = description;
  }
  async setRemoteDescription(description: RTCSessionDescriptionInit) {
    this.remote = description;
  }
  restartIce() {
    this.restarts += 1;
    this.onnegotiationneeded?.();
  }
  close() {
    this.isClosed = true;
  }
  addEventListener(_type?: string, _listener?: EventListener) {}
  removeEventListener(_type?: string, _listener?: EventListener) {}
}

const win = new EventTarget();
const doc = Object.assign(new EventTarget(), { visibilityState: "visible" as DocumentVisibilityState });
Object.assign(globalThis, {
  addEventListener: win.addEventListener.bind(win),
  removeEventListener: win.removeEventListener.bind(win),
  document: doc,
});
Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });

const B = 9 * BLOCK_SIZE;
const envelope = (seq: number, ct = "sealed"): Outbound => ({ v: 1, room: "room", from: "phone", to: "computer", seq, iv: "iv", ct });
const fromComputer = (seq: number): Envelope => ({ v: 1, room: "room", from: "computer", to: "phone", seq, iv: "iv", ct: "x" });

function setup(isEnabled = () => true, turnServers: () => Promise<RTCIceServer[]> = async () => [], lastLink?: DirectOptions["lastLink"]) {
  const signals: RtcOut[] = [];
  const relayed: { seqs: number[]; isDurable: boolean }[] = [];
  const received: Envelope[] = [];
  const kinds: LinkKind[] = [];
  const kept: number[] = [];
  const dropped: number[] = [];
  let marks: Marks = [];
  const handlers: DirectHandlers = {
    signal: message => void signals.push(message),
    receive: async env => void received.push(env),
    marks: () => marks,
    relay: (envelopes, isDurable) => void relayed.push({ seqs: envelopes.map(e => e.seq), isDurable }),
    keep: env => void kept.push(env.seq),
    drop: seq => void dropped.push(seq),
    kind: kind => void kinds.push(kind),
  };
  const link = new DirectLink(handlers, {
    isEnabled,
    turnServers,
    createPeer: config => new FakePeer(config) as unknown as RTCPeerConnection,
    lastLink,
  });
  links.push(link);
  return { link, signals, relayed, received, kinds, kept, dropped, setMarks: (m: Marks) => void (marks = m) };
}

const links: DirectLink[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  doc.visibilityState = "visible";
  FakePeer.all = [];
});
afterEach(() => {
  for (const link of links.splice(0)) link.stop();
  vi.useRealTimers();
});

/** Starts a link up to an open channel, as a computer that answered would. */
async function opened(t = setup(), isDialing = false) {
  if (!isDialing) await dialing(t);
  const offer = t.signals.at(-1);
  expect(offer?.type).toBe("rtc.offer");
  const linkId = (offer as Extract<RtcOut, { type: "rtc.offer" }>).linkId;
  t.link.signal({ v: 1, type: "rtc.answer", linkId, sdp: "v=0\r\na=answer\r\n" });
  await vi.advanceTimersByTimeAsync(0);
  const peer = FakePeer.all.at(-1)!;
  expect(peer.remote).toEqual({ type: "answer", sdp: "v=0\r\na=answer\r\n" });
  peer.channel!.open();
  return { ...t, peer, channel: peer.channel!, linkId };
}

/** Starts a link up to its offer, sent and not yet answered. */
async function dialing(t: ReturnType<typeof setup>) {
  t.link.start();
  t.link.heard();
  t.link.relay(true);
  await vi.advanceTimersByTimeAsync(0);
  return t;
}

describe("DirectLink", () => {
  it("offers with free STUN only once the relay is up, the page is shown and the computer was heard", async () => {
    const t = setup();
    t.link.start();
    t.link.relay(true);
    await vi.advanceTimersByTimeAsync(1500);
    expect(t.signals).toEqual([]);
    t.link.heard();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.signals).toMatchObject([{ type: "rtc.offer", sdp: expect.stringContaining("v=0") }]);
    expect(FakePeer.all[0]!.config.iceServers).toEqual([{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }]);
  });

  it("says goodbye for a page that ended with its link open, once, and never to its own link", async () => {
    let kept: string | null = null;
    const lastLink = { read: () => kept, keep: (linkId: string | null) => void (kept = linkId) };
    const first = await opened(setup(undefined, undefined, lastLink));
    expect(kept).toBe(first.linkId);
    // Its own relay comes back while the link is open: nothing to say.
    first.link.relay(false);
    first.link.relay(true);
    expect(first.signals.some(s => s.type === "rtc.bye")).toBe(false);

    const next = setup(undefined, undefined, lastLink);
    next.link.start();
    next.link.relay(true);
    next.link.relay(true);
    expect(next.signals).toEqual([{ type: "rtc.bye", linkId: first.linkId, reason: "gone" }]);
  });

  it("does not dial when the person turned direct off, and closes a link when they do", async () => {
    let isOn = false;
    const t = setup(() => isOn);
    t.link.start();
    t.link.heard();
    t.link.relay(true);
    await vi.advanceTimersByTimeAsync(2000);
    expect(t.signals).toEqual([]);
    isOn = true;
    const o = await opened(t);
    isOn = false;
    await vi.advanceTimersByTimeAsync(1000);
    expect(o.peer.isClosed).toBe(true);
    expect(o.kinds).toEqual(["direct", "relay"]);
  });

  it("acknowledges at once on open, and writes first on the link what the relay has not delivered", async () => {
    const t = await dialing(setup());
    // Sent by the relay while the link was being set up, and not confirmed: the link carries it again, first.
    t.link.send([envelope(B + 1)], false);
    expect(t.relayed).toEqual([{ seqs: [B + 1], isDurable: false }]);
    const o = await opened(t, true);
    expect(o.kinds).toEqual(["direct"]);
    expect(o.channel.sent.slice(0, 2)).toEqual(['{"t":"ack","marks":[]}', JSON.stringify(envelope(B + 1))]);
    o.link.send([envelope(B + 2)], false);
    expect(o.channel.sent.at(-1)).toBe(JSON.stringify(envelope(B + 2)));
    o.link.send([envelope(B + 3)], true);
    expect(o.channel.sent.at(-1)).toBe(JSON.stringify(envelope(B + 3)));
    expect(o.relayed.length).toBe(1);
    expect(o.kept).toEqual([B + 3]);
    // The computer confirms it: its stored copy goes.
    o.channel.deliver(`{"t":"ack","marks":[[9,${B + 3}]]}`);
    expect(o.dropped).toEqual([B + 3]);
  });

  it("sends a large envelope in parts", async () => {
    const o = await opened();
    o.channel.deliver(`{"t":"ack","marks":[]}`);
    o.link.send([envelope(B + 1, "P".repeat(60_000))], false);
    const parts = o.channel.sent.filter(m => m.startsWith('{"t":"p"'));
    expect(parts.length).toBe(5);
  });

  it("hands what it receives over in order and acknowledges it", async () => {
    const o = await opened();
    o.setMarks([[3, 3 * BLOCK_SIZE + 2]]);
    o.channel.deliver(JSON.stringify(fromComputer(3 * BLOCK_SIZE + 1)));
    o.channel.deliver(JSON.stringify(fromComputer(3 * BLOCK_SIZE + 2)));
    await vi.advanceTimersByTimeAsync(50);
    expect(o.received.map(e => e.seq)).toEqual([3 * BLOCK_SIZE + 1, 3 * BLOCK_SIZE + 2]);
    expect(o.channel.sent.at(-1)).toBe(`{"t":"ack","marks":[[3,${3 * BLOCK_SIZE + 2}]]}`);
  });

  it("falls back the moment the channel closes, sending again in order what was not confirmed", async () => {
    const o = await opened();
    o.channel.deliver('{"t":"ack","marks":[]}');
    o.link.send([envelope(B + 1), envelope(B + 2)], false);
    o.link.send([envelope(B + 3)], true);
    o.channel.deliver(`{"t":"ack","marks":[[9,${B + 1}]]}`);
    o.channel.drop();
    expect(o.kinds).toEqual(["direct", "relay"]);
    expect(o.relayed).toEqual([{ seqs: [B + 2], isDurable: false }, { seqs: [B + 3], isDurable: true }]);
    expect(o.link.kind).toBe("relay");
    // What comes next goes by the relay, after them.
    o.link.send([envelope(B + 4)], false);
    expect(o.relayed.at(-1)).toEqual({ seqs: [B + 4], isDurable: false });
  });

  it("gives up on a link that goes quiet, and on one that takes messages and confirms none", async () => {
    const quiet = await opened();
    await vi.advanceTimersByTimeAsync(7_000);
    expect(quiet.peer.isClosed).toBe(false);
    expect(quiet.channel.sent).toContain('{"t":"hb"}');
    await vi.advanceTimersByTimeAsync(2_000);
    expect(quiet.peer.isClosed).toBe(true);
    expect(quiet.kinds).toEqual(["direct", "relay"]);

    const stuck = await opened();
    stuck.channel.deliver('{"t":"ack","marks":[]}');
    stuck.link.send([envelope(B + 1)], false);
    for (let s = 0; s < 11; s++) {
      stuck.channel.deliver('{"t":"hb"}');
      await vi.advanceTimersByTimeAsync(1_000);
    }
    expect(stuck.peer.isClosed).toBe(true);
    expect(stuck.relayed.at(-1)).toEqual({ seqs: [B + 1], isDurable: false });
  });

  it("says goodbye when the page hides and dials again when it is shown", async () => {
    const o = await opened();
    doc.visibilityState = "hidden";
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(o.channel.sent.at(-1)).toBe('{"t":"bye"}');
    expect(o.peer.isClosed).toBe(true);
    doc.visibilityState = "visible";
    doc.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
    expect(FakePeer.all.length).toBe(2);
    expect(o.signals.filter(s => s.type === "rtc.offer").length).toBe(2);
  });

  it("back on screen after minutes away, dials with the relay's first word, not after the computer answers the ping", async () => {
    const o = await opened();
    doc.visibilityState = "hidden";
    doc.dispatchEvent(new Event("visibilitychange"));
    o.link.relay(false);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    doc.visibilityState = "visible";
    doc.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
    expect(FakePeer.all.length).toBe(1);
    // The relay is up again: the offer goes now, with no word from the computer yet.
    o.link.relay(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(FakePeer.all.length).toBe(2);
    expect(o.signals.filter(s => s.type === "rtc.offer")).toHaveLength(2);
    expect(BACK_HEARD_MS).toBeGreaterThan(5 * 60_000);
  });

  it("back on screen after longer than that away, waits to hear the computer first", async () => {
    const o = await opened();
    doc.visibilityState = "hidden";
    doc.dispatchEvent(new Event("visibilitychange"));
    o.link.relay(false);
    await vi.advanceTimersByTimeAsync(BACK_HEARD_MS + 1_000);
    doc.visibilityState = "visible";
    doc.dispatchEvent(new Event("visibilitychange"));
    o.link.relay(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(FakePeer.all.length).toBe(1);
    o.link.heard();
    await vi.advanceTimersByTimeAsync(0);
    expect(FakePeer.all.length).toBe(2);
  });

  it("restarts ICE on the same link when the network changes, without falling back", async () => {
    const o = await opened();
    win.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(0);
    expect(o.peer.restarts).toBe(1);
    const offers = o.signals.filter((s): s is Extract<RtcOut, { type: "rtc.offer" }> => s.type === "rtc.offer");
    expect(offers.length).toBe(2);
    expect(offers[1]!.linkId).toBe(o.linkId);
    expect(o.kinds).toEqual(["direct"]);
  });

  it("offers at the first candidate the helper can reach, not when gathering completes, and trickles the rest", async () => {
    // Gathering that goes on: a peer that fires its candidates to listeners as a browser does.
    class Gathering extends FakePeer {
      iceGatheringState: RTCIceGatheringState = "gathering";
      readonly events = new EventTarget();
      addEventListener(type: string, listener: EventListener) { this.events.addEventListener(type, listener); }
      removeEventListener(type: string, listener: EventListener) { this.events.removeEventListener(type, listener); }
      found(candidate: string) {
        const event = Object.assign(new Event("icecandidate"), { candidate: { candidate } });
        this.events.dispatchEvent(event);
        this.onicecandidate?.(event as unknown as { candidate: { candidate: string } });
      }
    }
    const signals: RtcOut[] = [];
    const link = new DirectLink({
      signal: message => void signals.push(message), receive: async () => {}, marks: () => [], relay() {}, keep() {}, drop() {}, kind() {},
    }, { isEnabled: () => true, turnServers: async () => [], createPeer: config => new Gathering(config) as unknown as RTCPeerConnection });
    links.push(link);
    link.start();
    link.heard();
    link.relay(true);
    await vi.advanceTimersByTimeAsync(0);
    const peer = FakePeer.all.at(-1) as unknown as Gathering;
    peer.found("candidate:1 1 udp 2122260223 abc.local 50000 typ host");
    await vi.advanceTimersByTimeAsync(100);
    expect(signals.filter(s => s.type === "rtc.offer")).toHaveLength(0);
    peer.found("candidate:2 1 udp 1686052607 203.0.113.7 50001 typ srflx raddr 0.0.0.0 rport 0");
    await vi.advanceTimersByTimeAsync(0);
    expect(signals.map(s => s.type)).toEqual(["rtc.offer"]);
    // Well before the gathering cap: what comes after goes as rtc.ice.
    expect(GATHER_MS).toBeGreaterThan(100);
    peer.found("candidate:3 1 udp 1686052351 2001:db8::7 50002 typ srflx raddr :: rport 0");
    await vi.advanceTimersByTimeAsync(400);
    expect(signals.map(s => s.type)).toEqual(["rtc.offer", "rtc.ice"]);
    expect(isReachable("candidate:4 1 udp 1 198.51.100.1 3478 typ relay raddr 0.0.0.0 rport 0")).toBe(true);
    expect(isReachable("candidate:5 1 udp 1 abc.local 1 typ host")).toBe(false);
  });

  it("sends no candidate of an ICE restart ahead of the restart's own offer", async () => {
    const o = await opened();
    win.dispatchEvent(new Event("online"));
    // Gathered under the new credentials while the restart's offer is made: it goes in that offer.
    o.peer.onicecandidate?.({ candidate: { candidate: "candidate:9 1 udp 1 203.0.113.9 50009 typ srflx raddr 0.0.0.0 rport 0" } });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(o.signals.filter(s => s.type === "rtc.offer")).toHaveLength(2);
    expect(o.signals.filter(s => s.type === "rtc.ice")).toHaveLength(0);
  });

  it("says why when the computer's helper waits to be accepted, asks again within a minute, and forgets it once a link opens", async () => {
    const why: (string | undefined)[] = [];
    const t = setup();
    (t.link as unknown as { handlers: DirectHandlers }).handlers.refused = reason => void why.push(reason);
    await dialing(t);
    const offer = t.signals.at(-1) as Extract<RtcOut, { type: "rtc.offer" }>;
    t.link.signal({ v: 1, type: "rtc.bye", linkId: offer.linkId, reason: "unavailable", detail: "unaccepted" });
    expect(why).toEqual(["unaccepted"]);
    expect(UNACCEPTED_MS).toBeLessThan(REFUSED_MS);
    await vi.advanceTimersByTimeAsync(UNACCEPTED_MS - 2_000);
    t.link.heard();
    expect(FakePeer.all.length).toBe(1);
    await vi.advanceTimersByTimeAsync(3_000);
    t.link.heard();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(FakePeer.all.length).toBe(2);
    await opened(t, true);
    expect(why).toEqual(["unaccepted", undefined]);
  });

  it("waits ten minutes after the computer says it cannot, and backs off when an offer never opens", async () => {
    const o = await opened();
    o.link.signal({ v: 1, type: "rtc.bye", linkId: o.linkId, reason: "unavailable" });
    expect(o.peer.isClosed).toBe(true);
    o.link.heard();
    await vi.advanceTimersByTimeAsync(REFUSED_MS - 2_000);
    expect(FakePeer.all.length).toBe(1);
    o.link.heard();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(FakePeer.all.length).toBe(2);
    // Not answered: given up after CONNECT_MS, then tried again only after the first wait.
    await vi.advanceTimersByTimeAsync(CONNECT_MS);
    expect(FakePeer.all[1]!.isClosed).toBe(true);
    o.link.heard();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(FakePeer.all.length).toBe(2);
    expect(HEARD_MS).toBeGreaterThan(CONNECT_MS);
  });

  it("keeps nothing of what went by the relay before a dial, and moves once the computer confirms it", async () => {
    const t = setup();
    t.link.send([envelope(B + 1)], false);
    const o = await opened(t);
    expect(o.channel.sent).toEqual(['{"t":"ack","marks":[]}']);
    o.link.send([envelope(B + 2)], false);
    expect(o.relayed.at(-1)).toEqual({ seqs: [B + 2], isDurable: false });
    o.channel.deliver(`{"t":"ack","marks":[[9,${B + 2}]]}`);
    o.link.send([envelope(B + 3)], false);
    expect(o.channel.sent.at(-1)).toBe(JSON.stringify(envelope(B + 3)));
  });

  it("keeps nothing in memory while direct is off, however much goes by the relay", () => {
    const t = setup(() => false);
    t.link.start();
    for (let i = 0; i < 600; i++) t.link.send([envelope(B + i, "x".repeat(170_000))], false);
    const path = (t.link as unknown as { path: { relayed: unknown[]; tailBytes: number } }).path;
    expect([path.relayed.length, path.tailBytes]).toEqual([0, 0]);
  });

  it("dials once while TURN credentials take longer than a tick to arrive", async () => {
    let calls = 0;
    const t = setup(() => true, () => { calls += 1; return new Promise(resolve => setTimeout(() => resolve([]), 1_500)); });
    t.link.start();
    t.link.heard();
    t.link.relay(true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect({ calls, peers: FakePeer.all.length, offers: t.signals.length }).toEqual({ calls: 1, peers: 1, offers: 1 });
  });

  it("gives up on a dial still waiting for TURN after CONNECT_MS, and waits before the next", async () => {
    let calls = 0;
    const t = setup(() => true, () => { calls += 1; return new Promise<RTCIceServer[]>(() => {}); });
    t.link.start();
    t.link.heard();
    t.link.relay(true);
    await vi.advanceTimersByTimeAsync(CONNECT_MS + 1_000);
    expect(calls).toBe(1);
    t.link.heard();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(calls).toBe(1);
    await vi.advanceTimersByTimeAsync(6_000);
    expect(calls).toBe(2);
  });

  it("gives an ICE restart a whole silence window for its offer to go through the relay and back", async () => {
    const o = await opened();
    o.channel.deliver('{"t":"ack","marks":[]}');
    await vi.advanceTimersByTimeAsync(5_000);
    win.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(6_000);
    // Eleven seconds since the computer was last heard, six since the restart: still the same link.
    expect([o.peer.isClosed, o.kinds]).toEqual([false, ["direct"]]);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(o.peer.isClosed).toBe(true);
  });

  it("says which messages the link holds unconfirmed, so the relay socket leaves them to it", async () => {
    const o = await opened();
    o.channel.deliver('{"t":"ack","marks":[]}');
    o.link.send([envelope(B + 1)], true);
    expect(o.link.holds(B + 1)).toBe(true);
    o.channel.deliver(`{"t":"ack","marks":[[9,${B + 1}]]}`);
    expect(o.link.holds(B + 1)).toBe(false);
  });
});

