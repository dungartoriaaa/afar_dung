import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PairedComputer } from "./device-store";
import { PAUSE_MS, QuickPath, SETTLE_MS } from "./quick-path";
import { sweep, type RelayPath } from "./relay-paths";

// Real loopback requests exercise sweep. Each server advances the clock by its
// configured latency before replying, so the path choice is independent of OS scheduling.

// The web package carries no Node types: the few calls made here, typed here.
type Reply = { writeHead(status: number, headers?: Record<string, string>): Reply; end(body?: string): void };
type Server = { listen(port: number, host: string, done: () => void): void; address(): { port: number }; close(done: () => void): void };
type Http = { createServer(handle: (request: { url?: string }, response: Reply) => void): Server };
const { createServer } = (await import(/* @vite-ignore */ `node:${"http"}`)) as Http;

type Relay = { url: string; delayMs: number; status: number; polls: number; server: Server };
const relays: Relay[] = [];
let elapsed = 0;

beforeEach(() => {
  elapsed = 0;
  vi.spyOn(performance, "now").mockImplementation(() => elapsed);
});

async function relay(delayMs: number): Promise<Relay> {
  const self = { delayMs, status: 200, polls: 0 } as Relay;
  self.server = createServer((request, response) => {
    if (!request.url?.includes("/poll")) return void response.writeHead(404).end();
    self.polls += 1;
    elapsed += self.delayMs;
    response.writeHead(self.status, { "content-type": "application/json" }).end(JSON.stringify({ messages: [] }));
  });
  await new Promise<void>(resolve => self.server.listen(0, "127.0.0.1", resolve));
  self.url = `http://127.0.0.1:${self.server.address().port}`;
  relays.push(self);
  return self;
}

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(relays.splice(0).map(r => new Promise<void>(resolve => r.server.close(resolve))));
});

describe("QuickPath over two local relays", () => {
  it("moves off a relay 800 ms slower, and back once it is quick again and its pause is over", async () => {
    const slow = await relay(820);
    const fast = await relay(20);
    const paths: RelayPath[] = [{ relay: slow.url, deviceToken: "t-slow" }, { relay: fast.url, deviceToken: "t-fast" }];
    const paired = { room: "r1", deviceId: "d1", relay: slow.url, deviceToken: "t-slow", paths } as PairedComputer;
    let now = 0;
    const quick = new QuickPath(() => now);
    const order = paths.map(p => p.relay);
    let rounds = 0;
    /** One minute's reads: every path timed, as the phone's heartbeat and pings do. */
    const round = async () => {
      for (const path of paths) {
        const found = await sweep(paired, path, undefined, ms => quick.answered(path.relay, ms));
        if (found === undefined) quick.failed(path.relay);
      }
      now += 60_000;
      rounds++;
    };

    let on = slow.url;
    quick.landed(on);
    now += SETTLE_MS;
    await round();
    // One answer each is not enough to move.
    expect(quick.pick(on, order)).toBeUndefined();
    await round();
    const moved = quick.pick(on, order);
    expect(moved).toEqual({ relay: fast.url, because: "quicker" });
    quick.leftSlow(on);
    const pausedTill = now + PAUSE_MS;
    on = moved!.relay;
    quick.landed(on);

    // The slow relay recovers; the phone stays during the pause, then goes back to the first path.
    slow.delayMs = fast.delayMs;
    now = pausedTill - 3 * 60_000;
    await round();
    await round();
    expect(quick.pick(on, order)).toBeUndefined();
    await round();
    expect(quick.pick(on, order)).toEqual({ relay: slow.url, because: "back" });
    // Cheap: one read per path per round, nothing else.
    expect([slow.polls, fast.polls]).toEqual([rounds, rounds]);
  });

  it("never takes a relay that stopped answering", async () => {
    const current = await relay(0);
    const standby = await relay(0);
    const path = { relay: standby.url, deviceToken: "t-standby" };
    const paired = { room: "r1", deviceId: "d1", relay: current.url, deviceToken: "t-current" } as PairedComputer;
    const quick = new QuickPath();
    const read = async () => {
      const found = await sweep(paired, path, undefined, ms => quick.answered(path.relay, ms));
      if (found === undefined) quick.failed(path.relay);
    };
    const choose = () => quick.pick(current.url, [current.url, standby.url], 4_000);
    await read();
    await read();
    expect(choose()).toEqual({ relay: standby.url, because: "quicker" });
    standby.status = 503;
    await read();
    expect(choose()).toBeUndefined();
    expect(standby.polls).toBe(3);
  });
});
