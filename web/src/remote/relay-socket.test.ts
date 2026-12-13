import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PairedComputer } from "./device-store";
import type { LinkState } from "./link-state";
import { Outbox } from "./outbox";
import { ANSWER_MS, MAX_FRAME_BYTES, OPEN_MS, RelaySocket, REVOKED_READ_MS, type LinkStatus, type Outbound } from "./relay-socket";
import { FakeSocket, open, say } from "./test-socket";

// Just enough of a browser for the socket: no tabs to lock, a page that can hide.
const win = new EventTarget();
const doc = Object.assign(new EventTarget(), { visibilityState: "visible" });
Object.assign(globalThis, {
  WebSocket: FakeSocket,
  addEventListener: win.addEventListener.bind(win),
  removeEventListener: win.removeEventListener.bind(win),
  document: doc,
});
Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });

const computer = { room: "room", relay: "http://relay.test", deviceId: "phone", deviceToken: "token" } as PairedComputer;
const envelope = (seq: number, from = "phone", ct = "sealed"): Outbound =>
  ({ v: 1, room: "room", from, to: "computer", seq, iv: "iv", ct });

const running: RelaySocket[] = [];
beforeEach(() => {
  doc.visibilityState = "visible";
  vi.useFakeTimers();
});
afterEach(() => {
  for (const socket of running.splice(0)) socket.stop();
  vi.useRealTimers();
});

function start(kept = new Outbox<Outbound>("room"), statuses: LinkStatus[] = [], ready = () => {}) {
  const socket = new RelaySocket(computer, { cursor: 0, save() {} } as unknown as LinkState,
    { receive: async () => {}, status: status => void statuses.push(status), ready }, kept);
  running.push(socket);
  socket.start();
  return socket;
}
/** The envelopes written to the relay since the last call, frame by frame. */
function writtenTo(ws: FakeSocket) {
  const frames = ws.sent.splice(0).map(raw => JSON.parse(raw) as Outbound | Outbound[] | { t: string });
  return frames.filter(f => !("t" in f)).map(f => (Array.isArray(f) ? f : [f]).map(e => (e as Outbound).seq));
}
const setVisibility = (state: "visible" | "hidden") => {
  doc.visibilityState = state;
  doc.dispatchEvent(new Event("visibilitychange"));
};

function connect() {
  const statuses: LinkStatus[] = [];
  let readies = 0;
  const socket = start(undefined, statuses, () => void readies++);
  const ws = FakeSocket.last!;
  open(ws);
  return { socket, ws, statuses, frame: (value: object) => say(ws, value), written: () => writtenTo(ws), readies: () => readies };
}

describe("RelaySocket's waiting messages", () => {
  beforeEach(() => localStorage.clear());

  it("sends what waits in storage, its own only, and forgets each once the relay stored it", () => {
    const kept = new Outbox<Outbound>("room");
    kept.keep(envelope(1, "phone-before-repair"));
    kept.keep(envelope(2));
    const { frame, written } = connect();
    frame({ t: "ready" });
    expect(written()).toEqual([[2]]);
    frame({ t: "stored", seq: 2 });
    expect(kept.load()).toEqual([]);
  });

  it("leaves to the direct link what it carries unconfirmed, and sends it once the link lets go", () => {
    const kept = new Outbox<Outbound>("room");
    kept.keep(envelope(4));
    kept.keep(envelope(5));
    let onLink = true;
    const socket = new RelaySocket(computer, { cursor: 0, save() {} } as unknown as LinkState,
      { receive: async () => {}, status() {}, ready() {} }, kept, seq => onLink && seq === 5);
    running.push(socket);
    socket.start();
    const ws = FakeSocket.last!;
    open(ws);
    say(ws, { t: "ready" });
    expect(writtenTo(ws)).toEqual([[4]]);
    // Still in storage, for a page that closes before the link confirms it.
    expect(kept.load().map(e => e.seq)).toEqual([4, 5]);
    onLink = false;
    say(ws, { t: "ready" });
    expect(writtenTo(ws).flat()).toContain(5);
  });

  it("leaves the read position and the acknowledgement to the caller that saves what it handled", async () => {
    vi.useRealTimers();
    const link = { cursor: 0, save: vi.fn() } as unknown as LinkState;
    const handled: number[] = [];
    const socket = new RelaySocket(computer, link,
      { receive: async () => {}, handled: through => void handled.push(through), status() {}, ready() {} }, new Outbox<Outbound>("room"));
    running.push(socket);
    socket.start();
    const ws = FakeSocket.last!;
    open(ws);
    say(ws, { t: "ready" });
    ws.sent.length = 0;
    say(ws, { rseq: 4, envelope: envelope(9, "computer") });
    await socket.whenIdle();
    await new Promise(resolve => setTimeout(resolve, 0));
    // Handled, not yet saved: the relay keeps it, and a reload would read it again.
    expect(handled).toEqual([4]);
    expect(link.cursor).toBe(0);
    expect(link.save).not.toHaveBeenCalled();
    expect(ws.sent.filter(raw => raw.includes('"ack"'))).toEqual([]);
    socket.commit(4);
    expect(link.cursor).toBe(4);
    expect(ws.sent.map(raw => JSON.parse(raw))).toContainEqual({ t: "ack", rseq: 4 });
    socket.commit(3);
    expect(link.cursor).toBe(4);
  });

  it("gives the socket to the newest tab, and the older one stops and says the link is elsewhere", async () => {
    vi.useRealTimers();
    // Web Locks as a browser runs them: a request with steal takes the lock, and the holder's request rejects.
    const holders = new Map<string, () => void>();
    const locks = {
      request: (name: string, options: { steal?: boolean }, take: () => Promise<void> | void) => new Promise<void>((resolve, reject) => {
        if (options.steal) holders.get(name)?.();
        holders.set(name, () => reject(new DOMException("stolen", "AbortError")));
        void Promise.resolve(take()).then(resolve);
      }),
    };
    Object.defineProperty(globalThis, "navigator", { value: { onLine: true, locks }, configurable: true });
    try {
      const statuses: LinkStatus[][] = [[], []];
      const tab = (i: number) => {
        const socket = new RelaySocket(computer, { cursor: 0, save() {} } as unknown as LinkState,
          { receive: async () => {}, status: status => void statuses[i]!.push(status), ready() {} }, new Outbox<Outbound>("room"));
        running.push(socket);
        socket.start();
        return FakeSocket.last!;
      };
      const first = tab(0);
      await new Promise(resolve => setTimeout(resolve, 0));
      const second = tab(1);
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(second).not.toBe(first);
      expect(first.closedWith).toBe(1000);
      expect(statuses[0]).toContain("elsewhere");
      expect(statuses[1]).not.toContain("elsewhere");
    } finally {
      Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });
    }
  });

  it("picks up what another tab left in storage on the next connect, and a cancel takes one back", () => {
    // Not ready yet, as while offline: nothing is written until the relay accepts the socket.
    const { socket, frame, written } = connect();
    new Outbox<Outbound>("room").keep(envelope(7));
    socket.send([envelope(8)], true);
    socket.drop(8);
    frame({ t: "ready" });
    expect(written()).toEqual([[7]]);
    expect(new Outbox<Outbound>("room").load().map(e => e.seq)).toEqual([7]);
  });

  it("still sends a message storage could not keep", () => {
    const full = { load: () => [], keep() {}, remove() {} } as unknown as Outbox<Outbound>;
    const socket = start(full);
    const ws = FakeSocket.last!;
    open(ws);
    socket.send([envelope(5)], true);
    ws.onmessage?.({ data: JSON.stringify({ t: "ready" }) });
    expect(ws.sent.filter(raw => !raw.includes('"auth"')).map(raw => (JSON.parse(raw) as Outbound).seq)).toEqual([5]);
  });

  it("splits into frames the relay accepts and drops one that could never fit", () => {
    const { socket, frame, written } = connect();
    frame({ t: "ready" });
    written();
    const big = "x".repeat(100_000);
    socket.send([envelope(1, "phone", big), envelope(2, "phone", big), envelope(3, "phone", big)], true);
    socket.send([envelope(4, "phone", "x".repeat(MAX_FRAME_BYTES))], true);
    const frames = written();
    expect(frames.flat()).toEqual([1, 2, 3]);
    expect(frames.length).toBe(2);
    expect(new Outbox<Outbound>("room").load().map(e => e.seq)).toEqual([1, 2, 3]);
  });
});

describe("RelaySocket's connection", () => {
  beforeEach(() => localStorage.clear());

  it("dials again when the person comes back before the hidden close finished, and writes once ready", () => {
    const { socket, ws, statuses, frame } = connect();
    frame({ t: "ready" });
    setVisibility("hidden");
    vi.advanceTimersByTime(30_000);
    expect(ws.closedWith).toBe(1000);
    setVisibility("visible");
    const next = FakeSocket.last!;
    expect(next).not.toBe(ws);
    socket.send([envelope(1)]);
    // The old socket finishing its close changes nothing.
    ws.onclose?.({ code: 1000 });
    expect(FakeSocket.last).toBe(next);
    open(next);
    expect(writtenTo(next)).toEqual([]);
    say(next, { t: "ready" });
    expect(writtenTo(next)).toEqual([[1]]);
    expect(statuses).toEqual(["live", "live"]);
  });

  it("says so when the hidden close finished, and dials again only when the page shows", () => {
    const { ws, statuses, frame } = connect();
    frame({ t: "ready" });
    setVisibility("hidden");
    vi.advanceTimersByTime(30_000);
    ws.onclose?.({ code: 1000 });
    expect(statuses).toEqual(["live", "reconnecting"]);
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.last).toBe(ws);
    setVisibility("visible");
    expect(FakeSocket.last).not.toBe(ws);
  });

  it("asks a socket still open after the phone slept to prove itself, and asks on a spare at once when it cannot", () => {
    const statuses: LinkStatus[] = [];
    const resumed = vi.fn();
    const socket: RelaySocket = new RelaySocket(computer, { cursor: 0, save() {} } as unknown as LinkState, {
      receive: async () => {}, status: status => void statuses.push(status), ready() {},
      // Sealed first, the ping goes a moment later (live.ts).
      resumed: () => { resumed(); setTimeout(() => socket.send([envelope(9)]), 20); },
    }, new Outbox<Outbound>("room"));
    running.push(socket);
    socket.start();
    const ws = FakeSocket.last!;
    open(ws);
    say(ws, { t: "ready" });
    writtenTo(ws);
    // A glance away asks nothing.
    setVisibility("hidden");
    vi.advanceTimersByTime(2_000);
    setVisibility("visible");
    expect(resumed).not.toHaveBeenCalled();
    // iOS froze the page: the clock moved on, no timer ran, and the socket still looks open.
    setVisibility("hidden");
    vi.setSystemTime(Date.now() + 120_000);
    setVisibility("visible");
    expect(resumed).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(20);
    expect(writtenTo(ws)).toEqual([[9]]);
    vi.advanceTimersByTime(2_979);
    expect(FakeSocket.last).toBe(ws);
    vi.advanceTimersByTime(1);
    // Dialled at once, with no backoff, beside the socket that may have nothing behind it.
    const next = FakeSocket.last!;
    expect(next).not.toBe(ws);
    expect(ws.closedWith).toBeUndefined();
    open(next);
    say(next, { t: "ready" });
    expect(ws.closedWith).toBe(1000);
    expect(writtenTo(next)).toEqual([[9]]);
    expect(statuses).toEqual(["live", "live"]);
  });

  it("keeps a socket that answers after the phone slept", () => {
    const resumed = vi.fn();
    const socket: RelaySocket = new RelaySocket(computer, { cursor: 0, save() {} } as unknown as LinkState, {
      receive: async () => {}, status() {}, ready() {}, resumed: () => { resumed(); socket.send([envelope(3)]); },
    }, new Outbox<Outbound>("room"));
    running.push(socket);
    socket.start();
    const ws = FakeSocket.last!;
    open(ws);
    say(ws, { t: "ready" });
    setVisibility("hidden");
    vi.setSystemTime(Date.now() + 60_000);
    setVisibility("visible");
    vi.advanceTimersByTime(500);
    say(ws, { t: "stored", seq: 3 });
    vi.advanceTimersByTime(20_000);
    expect(ws.closedWith).toBeUndefined();
    expect(FakeSocket.last).toBe(ws);
  });

  it("keeps a socket heard from lately when pulled to refresh: the ping goes on it at once", () => {
    const { socket, ws, statuses, frame } = connect();
    frame({ t: "ready" });
    vi.advanceTimersByTime(5_000);
    const ask = vi.fn(() => socket.send([envelope(4)]));
    socket.refresh(ask);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(writtenTo(ws)).toEqual([[4]]);
    // A slow answer is the answer timer's to judge, not the refresh's.
    vi.advanceTimersByTime(9_000);
    expect(ws.closedWith).toBeUndefined();
    expect(FakeSocket.last).toBe(ws);
    expect(statuses).toEqual(["live"]);
  });

  it("asks a quiet socket to prove itself when pulled to refresh, and asks on a spare at once when it cannot", () => {
    const { socket, ws, statuses, frame } = connect();
    frame({ t: "ready" });
    vi.advanceTimersByTime(60_000);
    // Sealed first, the ping goes a moment later (live.ts).
    socket.refresh(() => void setTimeout(() => socket.send([envelope(5)]), 15));
    vi.advanceTimersByTime(15);
    expect(writtenTo(ws)).toEqual([[5]]);
    vi.advanceTimersByTime(2_984);
    expect(FakeSocket.last).toBe(ws);
    vi.advanceTimersByTime(1);
    const next = FakeSocket.last!;
    expect(next).not.toBe(ws);
    open(next);
    say(next, { t: "ready" });
    expect(ws.closedWith).toBe(1000);
    expect(writtenTo(next)).toEqual([[5]]);
    expect(statuses).toEqual(["live", "live"]);
  });

  it("keeps the socket that answers a refresh late, after its spare was dialled, and sends nothing twice", () => {
    const { socket, ws, statuses, frame, written } = connect();
    frame({ t: "ready" });
    vi.advanceTimersByTime(60_000);
    socket.refresh(() => socket.send([envelope(6)]));
    expect(written()).toEqual([[6]]);
    vi.advanceTimersByTime(3_000);
    const spare = FakeSocket.last!;
    expect(spare).not.toBe(ws);
    // The computer was busy: the receipt comes on the old socket before the spare opens.
    vi.advanceTimersByTime(4_000);
    frame({ t: "stored", seq: 6 });
    expect(spare.closedWith).toBe(1000);
    open(spare);
    expect(spare.sent).toEqual([]);
    expect(written()).toEqual([]);
    expect(ws.closedWith).toBeUndefined();
    expect(statuses).toEqual(["live"]);
  });

  it("keeps a quiet socket that answers the refresh, and dials at once on a refresh while it waits to retry", () => {
    const { socket, ws, frame } = connect();
    frame({ t: "ready" });
    vi.advanceTimersByTime(60_000);
    socket.refresh(() => socket.send([envelope(6)]));
    vi.advanceTimersByTime(400);
    frame({ t: "stored", seq: 6 });
    vi.advanceTimersByTime(20_000);
    expect(ws.closedWith).toBeUndefined();
    expect(FakeSocket.last).toBe(ws);
    ws.onclose?.({ code: 1006 });
    const ask = vi.fn();
    socket.refresh(ask);
    expect(FakeSocket.last).not.toBe(ws);
    // Its ready asks the computer anew (live.ts greet).
    expect(ask).not.toHaveBeenCalled();
  });

  it("dials again after a normal close while the page shows", () => {
    const { ws, statuses, frame } = connect();
    frame({ t: "ready" });
    ws.onclose?.({ code: 1000 });
    expect(statuses).toEqual(["live", "reconnecting"]);
    vi.advanceTimersByTime(1_500);
    expect(FakeSocket.last).not.toBe(ws);
  });

  it("keeps a socket that gives no receipt and asks the relay on a spare, which carries the link once answered, each message once", () => {
    const { socket, ws, statuses, frame, written } = connect();
    frame({ t: "ready" });
    socket.send([envelope(1)]);
    expect(written()).toEqual([[1]]);
    vi.advanceTimersByTime(ANSWER_MS - 1);
    expect(FakeSocket.last).toBe(ws);
    vi.advanceTimersByTime(1);
    // Slow or gone? The socket stays, nothing says reconnecting, and a spare asks.
    expect(ws.closedWith).toBeUndefined();
    const spare = FakeSocket.last!;
    expect(spare).not.toBe(ws);
    expect(statuses).toEqual(["live"]);
    open(spare);
    expect(JSON.parse(spare.sent.shift()!)).toMatchObject({ t: "auth", id: "phone", after: 0 });
    say(spare, { t: "ready" });
    // The relay answered the spare: it carries the link, the old one goes, the message goes once more there only.
    expect(ws.closedWith).toBe(1000);
    expect(writtenTo(spare)).toEqual([[1]]);
    expect(written()).toEqual([]);
    expect(statuses).toEqual(["live", "live"]);
    say(spare, { t: "stored", seq: 1 });
    expect(socket.waiting).toBe(0);
    // What the old socket says late is ignored.
    say(ws, { t: "stored", seq: 1 });
    vi.advanceTimersByTime(60_000);
    expect(spare.closedWith).toBeUndefined();
    expect(FakeSocket.last).toBe(spare);
  });

  it("takes a late answer on the socket in use after its wait ran out, and drops the spare before it opens", () => {
    const { socket, ws, statuses, frame, written } = connect();
    frame({ t: "ready" });
    socket.send([envelope(1)]);
    written();
    vi.advanceTimersByTime(ANSWER_MS);
    const spare = FakeSocket.last!;
    expect(spare).not.toBe(ws);
    // The computer was only busy: its receipt comes 20 s late, on the socket in use.
    vi.advanceTimersByTime(10_000);
    frame({ t: "stored", seq: 1 });
    expect(spare.closedWith).toBe(1000);
    expect(socket.waiting).toBe(0);
    // The spare opening after all says nothing to the relay, and nothing goes twice.
    open(spare);
    expect(spare.sent).toEqual([]);
    vi.advanceTimersByTime(OPEN_MS * 2);
    expect(ws.closedWith).toBeUndefined();
    expect(written()).toEqual([]);
    expect(statuses).toEqual(["live"]);
  });

  it("hands each message over once when the old socket and the spare's replay overlap", async () => {
    const received: number[] = [];
    const link = { cursor: 0, save() {} } as unknown as LinkState;
    const socket = new RelaySocket(computer, link,
      { receive: async batch => void received.push(...batch.map(item => item.rseq)), status() {}, ready() {} }, new Outbox<Outbound>("room"));
    running.push(socket);
    socket.start();
    const ws = FakeSocket.last!;
    open(ws);
    say(ws, { t: "ready" });
    socket.send([envelope(1)]);
    vi.advanceTimersByTime(ANSWER_MS);
    const spare = FakeSocket.last!;
    open(spare);
    // Signed in on the spare at cursor 0; the old socket still delivers 1 and 2 before the spare's ready.
    say(ws, { rseq: 1, envelope: envelope(1, "computer") });
    say(ws, { rseq: 2, envelope: envelope(2, "computer") });
    await vi.advanceTimersByTimeAsync(0);
    say(spare, { t: "ready" });
    for (const rseq of [1, 2, 3]) say(spare, { rseq, envelope: envelope(rseq, "computer") });
    await vi.advanceTimersByTimeAsync(0);
    expect(received).toEqual([1, 2, 3]);
  });

  it("counts the link down when the spare cannot reach the relay either, at once or past OPEN_MS", () => {
    const failing = connect();
    failing.frame({ t: "ready" });
    failing.socket.send([envelope(1)]);
    vi.advanceTimersByTime(ANSWER_MS);
    const refused = FakeSocket.last!;
    refused.onclose?.({ code: 1006 });
    expect(failing.ws.closedWith).toBeDefined();
    expect(failing.statuses).toEqual(["live", "reconnecting"]);
    // A receipt the old socket gives after all comes too late: the message still goes once on the next socket.
    failing.frame({ t: "stored", seq: 1 });
    expect(failing.socket.waiting).toBe(1);
    vi.advanceTimersByTime(1_500);
    const next = FakeSocket.last!;
    expect(next).not.toBe(refused);
    open(next);
    say(next, { t: "ready" });
    expect(writtenTo(next)).toEqual([[1]]);

    // A spare that only stalls: the link reads down when its OPEN_MS runs out, as long after as before.
    const stalled = connect();
    stalled.frame({ t: "ready" });
    stalled.socket.send([envelope(2)]);
    vi.advanceTimersByTime(ANSWER_MS);
    const hanging = FakeSocket.last!;
    vi.advanceTimersByTime(OPEN_MS - 1);
    expect(stalled.statuses).toEqual(["live"]);
    vi.advanceTimersByTime(1);
    expect(hanging.closedWith).toBeDefined();
    expect(stalled.statuses).toEqual(["live", "reconnecting"]);
  });

  for (const frozenS of [30, 60]) {
    it(`keeps the socket of a relay frozen ${frozenS} s behind the down status, and its late answer brings the link back at once, nothing twice`, () => {
      const { socket, ws, statuses, frame, written, readies } = connect();
      frame({ t: "ready" });
      socket.send([envelope(1)]);
      expect(written()).toEqual([[1]]);
      expect(readies()).toBe(1);
      const spares = new Set<FakeSocket>();
      for (let s = 0; s < frozenS; s++) {
        vi.advanceTimersByTime(1_000);
        if (FakeSocket.last !== ws) spares.add(FakeSocket.last!);
      }
      // Spares were dialled and stalled; the socket in use was never closed.
      expect(spares.size).toBeGreaterThan(0);
      expect(ws.closedWith).toBeUndefined();
      expect(statuses[0]).toBe("live");
      expect(statuses.at(-1)).not.toBe("live");
      // The relay thaws: its receipt arrives on the socket held open.
      frame({ t: "stored", seq: 1 });
      expect(statuses.at(-1)).toBe("live");
      // Up again as after a ready: the phone greets the computer, which sends what is on screen again.
      expect(readies()).toBe(2);
      expect(socket.waiting).toBe(0);
      for (const spare of spares) expect(spare.closedWith).toBeDefined();
      // A spare opening late after all says nothing to the relay; no message goes again.
      for (const spare of spares) open(spare);
      expect([...spares].every(spare => spare.sent.length === 0)).toBe(true);
      vi.advanceTimersByTime(120_000);
      expect(written()).toEqual([]);
      expect(ws.closedWith).toBeUndefined();
      expect(statuses.filter(status => status === "live").length).toBe(2);
    });
  }

  it("lets a spare already signed in take over when the socket held open answers late, and writes nothing twice", () => {
    const { socket, ws, statuses, frame, written } = connect();
    frame({ t: "ready" });
    socket.send([envelope(1)]);
    written();
    vi.advanceTimersByTime(ANSWER_MS + OPEN_MS);
    vi.advanceTimersByTime(1_200);
    const spare = FakeSocket.last!;
    expect(spare).not.toBe(ws);
    open(spare);
    expect(JSON.parse(spare.sent.shift()!)).toMatchObject({ t: "auth" });
    // The old socket's late receipt arrives first; the relay has already moved the phone to the spare.
    frame({ t: "stored", seq: 1 });
    expect(statuses.at(-1)).toBe("live");
    expect(spare.closedWith).toBeUndefined();
    say(spare, { t: "ready" });
    expect(ws.closedWith).toBe(1000);
    expect(writtenTo(spare)).toEqual([]);
    expect(socket.waiting).toBe(0);
  });

  it("asks on a spare at once when the network comes back while the socket is held open", () => {
    const { socket, ws, statuses, frame } = connect();
    frame({ t: "ready" });
    socket.send([envelope(1)]);
    vi.advanceTimersByTime(ANSWER_MS + OPEN_MS);
    expect(statuses).toEqual(["live", "reconnecting"]);
    const before = FakeSocket.last;
    win.dispatchEvent(new Event("online"));
    const spare = FakeSocket.last!;
    expect(spare).not.toBe(before);
    open(spare);
    say(spare, { t: "ready" });
    expect(ws.closedWith).toBe(1000);
    expect(writtenTo(spare)).toEqual([[1]]);
    expect(statuses).toEqual(["live", "reconnecting", "live"]);
  });

  it("asks on a spare when a socket never says ready to its auth", () => {
    const { ws, statuses } = connect();
    vi.advanceTimersByTime(ANSWER_MS);
    expect(ws.closedWith).toBeUndefined();
    const spare = FakeSocket.last!;
    expect(spare).not.toBe(ws);
    open(spare);
    say(spare, { t: "ready" });
    expect(ws.closedWith).toBe(1000);
    expect(statuses).toEqual(["live"]);
  });

  it("drops the spare when the relay says this phone was removed", () => {
    const { socket, ws, statuses, frame } = connect();
    frame({ t: "ready" });
    socket.send([envelope(1)]);
    vi.advanceTimersByTime(ANSWER_MS);
    const spare = FakeSocket.last!;
    ws.onclose?.({ code: 4001 });
    expect(statuses).toEqual(["live", "revoked"]);
    expect(spare.closedWith).toBe(1000);
  });

  it("waits on the spare when the relay closes the old socket for it", () => {
    const { socket, ws, statuses, frame } = connect();
    frame({ t: "ready" });
    socket.send([envelope(1)]);
    vi.advanceTimersByTime(ANSWER_MS);
    const spare = FakeSocket.last!;
    open(spare);
    ws.onclose?.({ code: 4002 });
    expect(statuses).toEqual(["live"]);
    vi.advanceTimersByTime(5_000);
    expect(FakeSocket.last).toBe(spare);
    say(spare, { t: "ready" });
    expect(writtenTo(spare)).toEqual([[1]]);
    expect(statuses).toEqual(["live", "live"]);
  });

  it("retries when the old socket closes and the spare never answers auth", () => {
    const { socket, ws, statuses, frame } = connect();
    frame({ t: "ready" });
    socket.send([envelope(1)]);
    vi.advanceTimersByTime(ANSWER_MS);
    const spare = FakeSocket.last!;
    open(spare);
    ws.onclose?.({ code: 4002 });
    vi.advanceTimersByTime(ANSWER_MS);
    expect(statuses).toEqual(["live", "reconnecting"]);
    vi.advanceTimersByTime(1_500);
    const next = FakeSocket.last!;
    expect(next).not.toBe(spare);
    open(next);
    say(next, { t: "ready" });
    expect(writtenTo(next)).toEqual([[1]]);
  });

  it("gives up a socket whose handshake stalls, as one through Funnel on a phone network can, and dials again", () => {
    const statuses: LinkStatus[] = [];
    start(undefined, statuses);
    const stalled = FakeSocket.last!;
    // Coming back to the page while it stalls dials nothing new: the opening socket stays.
    setVisibility("hidden");
    setVisibility("visible");
    vi.advanceTimersByTime(OPEN_MS - 1);
    expect(stalled.closedWith).toBeUndefined();
    vi.advanceTimersByTime(1);
    expect(stalled.closedWith).toBeDefined();
    expect(statuses).toEqual(["reconnecting"]);
    vi.advanceTimersByTime(1_500);
    const next = FakeSocket.last!;
    expect(next).not.toBe(stalled);
    open(next);
    say(next, { t: "ready" });
    expect(statuses).toEqual(["reconnecting", "live"]);
    // One that opened in time is never given up for its handshake.
    vi.advanceTimersByTime(OPEN_MS * 2);
    expect(next.closedWith).toBeUndefined();
  });

  it("keeps a socket that answers in time, or is still uploading", () => {
    const { socket, ws, frame } = connect();
    frame({ t: "ready" });
    socket.send([envelope(1)]);
    vi.advanceTimersByTime(9_000);
    frame({ t: "stored", seq: 1 });
    socket.send([envelope(2)]);
    ws.bufferedAmount = 100_000;
    vi.advanceTimersByTime(15_000);
    ws.bufferedAmount = 0;
    frame({ t: "stored", seq: 2 });
    vi.advanceTimersByTime(60_000);
    expect(ws.closedWith).toBeUndefined();
    expect(FakeSocket.last).toBe(ws);
  });
});

describe("RelaySocket and a relay that no longer knows the room", () => {
  /** What the relay answers a probe of the room with, from now on. */
  let answer: () => Promise<Response>;
  const notFound = () => Promise.resolve(new Response(JSON.stringify({ error: "not-found" }), { status: 404 }));
  const reads: string[] = [];
  beforeEach(() => {
    localStorage.clear();
    reads.length = 0;
    answer = notFound;
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      reads.push(url);
      return answer();
    }));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /** The socket dialled now is refused before it opens, as a browser sees a relay's 404 to the upgrade; then the next dial's wait. */
  async function refused(waitMs: number) {
    FakeSocket.last!.onclose?.({ code: 1006 });
    await vi.advanceTimersByTimeAsync(waitMs);
  }
  // The backoff with no jitter: 1, 2, 4, 8 and 15 s.
  const WAITS = [1_000, 2_000, 4_000, 8_000, 15_000];

  it("says the pairing is gone only after the relay said so three times over ten seconds, and keeps dialling", async () => {
    const statuses: LinkStatus[] = [];
    start(undefined, statuses);
    for (const wait of WAITS.slice(0, 4)) await refused(wait);
    // Three answers and more, but within 7 s: still only down.
    expect(statuses).not.toContain("gone");
    expect(reads).toHaveLength(4);
    expect(reads[0]).toBe("http://relay.test/v1/rooms/room/poll?wait=0");
    await refused(WAITS[4]!);
    expect(statuses.at(-1)).toBe("gone");
    // It still dials, and each refusal reads as gone, never as down again.
    const before = statuses.length;
    await refused(30_000);
    expect(statuses.slice(before)).toEqual(["gone"]);
  });

  it("never says gone while the relay cannot be reached, as when it restarts or the network is down", async () => {
    answer = () => Promise.reject(new TypeError("Failed to fetch"));
    const statuses: LinkStatus[] = [];
    start(undefined, statuses);
    for (const wait of [...WAITS, 30_000, 30_000]) await refused(wait);
    expect(statuses).not.toContain("gone");
    expect(statuses.at(-1)).toBe("offline");
  });

  it("clears gone once the room answers, or the socket comes up, and counts afresh after", async () => {
    const statuses: LinkStatus[] = [];
    start(undefined, statuses);
    for (const wait of WAITS) await refused(wait);
    expect(statuses.at(-1)).toBe("gone");
    // The relay's data came back: the next read answers, and the link reads as down, not gone.
    answer = () => Promise.resolve(new Response(JSON.stringify({ messages: [] }), { status: 200 }));
    await refused(30_000);
    expect(statuses.at(-1)).toBe("offline");
    const ws = FakeSocket.last!;
    open(ws);
    say(ws, { t: "ready" });
    expect(statuses.at(-1)).toBe("live");
    // Down again with the room gone: it takes three answers over ten seconds anew.
    answer = notFound;
    const since = statuses.length;
    ws.onclose?.({ code: 1000 });
    await vi.advanceTimersByTimeAsync(1_000);
    await refused(2_000);
    await refused(4_000);
    await refused(8_000);
    expect(statuses.slice(since)).not.toContain("gone");
  });

  it("dials again after a refusal before ready even when the read asking whether the device was removed stalls", async () => {
    answer = () => new Promise<Response>(() => {});
    const statuses: LinkStatus[] = [];
    start(undefined, statuses);
    const ws = FakeSocket.last!;
    open(ws);
    ws.onclose?.({ code: 1008 });
    await vi.advanceTimersByTimeAsync(REVOKED_READ_MS);
    expect(statuses).toEqual(["reconnecting"]);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(FakeSocket.last).not.toBe(ws);
  });

  it("leaves a removed device to the revoked screen, as before", async () => {
    answer = () => Promise.resolve(new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 }));
    const statuses: LinkStatus[] = [];
    start(undefined, statuses);
    const ws = FakeSocket.last!;
    open(ws);
    ws.onclose?.({ code: 1008 });
    await vi.advanceTimersByTimeAsync(0);
    expect(statuses).toEqual(["revoked"]);
  });
});

describe("RelaySocket's hand-over to another relay", () => {
  beforeEach(() => localStorage.clear());

  it("gives the next relay what is not stored yet and what the person sent lately, not older or passing messages", () => {
    const { socket, frame } = connect();
    frame({ t: "ready" });
    socket.send([envelope(1)], true);
    socket.send([envelope(2)]);
    socket.send([envelope(3)], true);
    socket.send([envelope(4)]);
    frame({ t: "stored", seq: 1 });
    frame({ t: "stored", seq: 2 });
    const handed = socket.handOver();
    expect(handed.durable.map(e => e.seq).sort()).toEqual([1, 3]);
    expect(handed.other.map(e => e.seq)).toEqual([4]);
    vi.advanceTimersByTime(11 * 60_000);
    expect(socket.handOver().durable.map(e => e.seq)).toEqual([3]);
  });

  it("is idle once the batch in hand is handled", async () => {
    let finish = () => {};
    const socket = new RelaySocket(computer, { cursor: 0, save() {} } as unknown as LinkState,
      { receive: () => new Promise<void>(resolve => (finish = resolve)), status() {}, ready() {} }, new Outbox<Outbound>("room"));
    running.push(socket);
    socket.start();
    const ws = FakeSocket.last!;
    open(ws);
    say(ws, { t: "ready" });
    say(ws, { rseq: 1, envelope: envelope(1, "computer") });
    let isIdle = false;
    void socket.whenIdle().then(() => (isIdle = true));
    await vi.advanceTimersByTimeAsync(50);
    expect(isIdle).toBe(false);
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(isIdle).toBe(true);
  });
});
