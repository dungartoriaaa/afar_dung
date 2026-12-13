import {
  createTicket,
  derivePairing,
  exportPublicKey,
  generateKeyPair,
  openWithTicket,
  parseHello,
  sealWelcome,
  ticketToUrl,
} from "@afar/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { afterPairing, pair, takePairingLink, type PhonePairState } from "./pairing";

const saved = vi.hoisted(() => [] as unknown[]);
vi.mock("./device-store", () => ({ deviceStore: { save: async (computer: unknown) => void saved.push(computer) } }));
vi.mock("./forget", () => ({ forgetLink() {} }));

type Reply = "network" | number | "welcome";

/** A computer and relay that answer each reply read in turn from `replies`. */
async function pairing(ttlMs: number, replies: Reply[]) {
  const machine = await generateKeyPair();
  const machinePublicKey = await exportPublicKey(machine.publicKey);
  const ticket = await createTicket({ relay: "https://relay.test", room: "room", machinePublicKey, ttlMs });
  let hello = "";
  const reads: number[] = [];
  async function welcome() {
    const { devicePublicKey } = parseHello(await openWithTicket(ticket, hello))!;
    const { key } = await derivePairing({
      ownPrivateKey: machine.privateKey, ownPublicKey: machinePublicKey, peerPublicKey: devicePublicKey,
      role: "computer", ticketId: ticket.ticketId, ticketSecret: ticket.secret,
    });
    const sealed = await sealWelcome(key, ticket.ticketId,
      { v: 1, kind: "welcome", deviceId: "phone-1", deviceToken: "device-token", computer: "Desk" });
    return Response.json({ sealed });
  }
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (url.endsWith("/hello")) {
      hello = (JSON.parse(String(init?.body)) as { sealed: string }).sealed;
      return Response.json({ ok: true }, { status: 201 });
    }
    reads.push(Date.now());
    const next = replies.shift() ?? 200;
    if (next === "network") throw new TypeError("Failed to fetch");
    if (next === "welcome") return welcome();
    return next === 200 ? Response.json({ sealed: null }) : Response.json({ error: "relay" }, { status: next });
  });
  return { link: { ticket, machinePublicKey, computer: "Desk", byLink: false }, reads, expiresAt: ticket.expiresAt };
}

// Node's own next turn, left unfaked, so WebCrypto work can finish while the clock stands still.
const tick = () => new Promise<void>(resolve =>
  (globalThis as unknown as { setImmediate(done: () => void): void }).setImmediate(resolve));

/** Runs pairing to its end. The fake clock moves only to a pending backoff pause. */
async function run(link: Awaited<ReturnType<typeof pairing>>["link"]) {
  const states: PhonePairState[] = [];
  let isDone = false;
  const done = pair(link, state => states.push(state), new AbortController().signal).finally(() => (isDone = true));
  while (!isDone) {
    if (vi.getTimerCount()) await vi.advanceTimersToNextTimerAsync();
    else await tick();
  }
  await done;
  return states.at(-1);
}

describe("the phone's wait for the computer's welcome", () => {
  beforeEach(() => {
    saved.length = 0;
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("tries again after a lost response, a busy relay and a relay fault, then pairs", async () => {
    const { link, reads } = await pairing(180_000, ["network", 429, 503, 200, "network", "welcome"]);
    expect(await run(link)).toEqual({ step: "paired", computer: "Desk" });
    expect(saved).toEqual([expect.objectContaining({ room: "room", deviceId: "phone-1", deviceToken: "device-token" })]);
    // Backoff grows 1, 2, 4 seconds, and starts again after a good answer.
    expect(reads.slice(1).map((at, i) => at - reads[i]!)).toEqual([1_000, 2_000, 4_000, 0, 1_000]);
  });

  it("stops as unreachable when the next try would come after the ticket expires", async () => {
    const { link, reads, expiresAt } = await pairing(10_000, Array<Reply>(20).fill("network"));
    expect(await run(link)).toEqual({ step: "failed", reason: "unreachable" });
    expect(reads.length).toBe(4);
    expect(reads.at(-1)!).toBeLessThan(expiresAt);
    expect(saved).toEqual([]);
  });

  it("still fails at once on a refused request", async () => {
    const { link, reads } = await pairing(180_000, [400]);
    expect(await run(link)).toEqual({ step: "failed", reason: "unreachable" });
    expect(reads.length).toBe(1);
  });
});

describe("afterPairing", () => {
  it("opens the session the QR was shown in, and the session list when the computer named none", () => {
    expect(afterPairing({ step: "paired", computer: "Desk", session: "abc-123" }, "")).toBe("/s/abc-123");
    expect(afterPairing({ step: "paired", computer: "Desk", session: "abc-123" }, "?demo")).toBe("/s/abc-123?demo");
    expect(afterPairing({ step: "paired", computer: "Desk" }, "")).toBe("/");
    expect(afterPairing({ step: "failed", reason: "expired" }, "")).toBe("/");
  });
});

describe("a pairing link from a relay that serves the app itself", () => {
  const origin = "https://machine.tailnet.ts.net";

  afterEach(() => vi.unstubAllGlobals());

  it("reads the relay from the link and says hello to the app's own address", async () => {
    const machine = await generateKeyPair();
    const machinePublicKey = await exportPublicKey(machine.publicKey);
    const ticket = await createTicket({ relay: origin, room: "room", machinePublicKey });
    const link = new URL(ticketToUrl(origin, ticket));
    vi.stubGlobal("location", { origin, pathname: "/", hash: link.hash + "&mk=" + encodeURIComponent(machinePublicKey) + "&cn=Desk" });
    vi.stubGlobal("history", { replaceState() {} });
    const taken = takePairingLink();
    if (!taken || taken === "expired") throw new Error("no link");
    expect(taken.ticket.relay).toBe(origin);
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      return url.endsWith("/hello") ? Response.json({ ok: true }, { status: 201 }) : Response.json({ error: "gone" }, { status: 404 });
    });
    await pair(taken, () => {}, new AbortController().signal);
    expect(calls[0]).toBe(`${origin}/v1/tickets/${ticket.ticketId}/hello`);
  });
});
