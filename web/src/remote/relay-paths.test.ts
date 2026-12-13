import { afterEach, describe, expect, it, vi } from "vitest";

import type { PairedComputer } from "./device-store";
import { acknowledgeSweep, nextPaths, onPath, PathSwitch, pathsOf, sweep, SWITCH_AFTER_MS, withoutPath, withPath } from "./relay-paths";

const shared = { relay: "https://shared.example", deviceToken: "t-shared" };
const team = { relay: "https://relay.corp.example:8443", deviceToken: "t-team" };
const home = { relay: "https://pc.tailnet.ts.net", deviceToken: "t-home" };
const paired = { room: "a".repeat(32), relay: shared.relay, deviceId: "phone", deviceToken: shared.deviceToken, computer: "DEV" } as PairedComputer;
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

afterEach(() => vi.unstubAllGlobals());

describe("a computer's paths", () => {
  it("lists the relay paired on first, then each path the computer added, in order", () => {
    expect(pathsOf(paired)).toEqual([shared]);
    const two = withPath(withPath(paired, team), home);
    expect(pathsOf(two)).toEqual([shared, team, home]);
    // Registered there again: the new token, in its place, and on the relay in use the pairing's own token too.
    expect(pathsOf(withPath(two, { ...team, deviceToken: "again" }))).toEqual([shared, { ...team, deviceToken: "again" }, home]);
    expect(withPath(two, { ...shared, deviceToken: "again" }).deviceToken).toBe("again");
  });

  it("forgets a path, leaving it first when on it, and never the last one", () => {
    const all = withPath(withPath(paired, team), home);
    expect(pathsOf(withoutPath(all, team.relay)!)).toEqual([shared, home]);
    const onTeam = onPath(all, team);
    const off = withoutPath(onTeam, team.relay)!;
    expect([off.relay, off.deviceToken]).toEqual([shared.relay, shared.deviceToken]);
    expect(withoutPath(paired, shared.relay)).toBeUndefined();
  });

  it("tries the paths after the one in use, round again, and only those this page can reach", () => {
    const all = withPath(withPath(paired, team), home);
    expect(nextPaths(all, "https://app.example")).toEqual([team, home]);
    expect(nextPaths(onPath(all, team), "https://app.example")).toEqual([home, shared]);
    // A plain-http path on a private network is for the app that relay serves only (docs/private-network.md).
    const plain = withPath(paired, { relay: "http://10.0.0.5:8788", deviceToken: "t-plain" });
    expect(nextPaths(plain, "https://app.example")).toEqual([]);
    expect(nextPaths(plain, "http://10.0.0.5:8788")).toEqual([{ relay: "http://10.0.0.5:8788", deviceToken: "t-plain" }]);
  });
});

describe("switching when the relay in use stops answering", () => {
  it("switches once the link stayed down for the wait, and not when it came back first", () => {
    vi.useFakeTimers();
    try {
      let switches = 0;
      const toggle = new PathSwitch(() => switches++);
      toggle.down();
      vi.advanceTimersByTime(SWITCH_AFTER_MS - 1);
      toggle.up();
      vi.advanceTimersByTime(SWITCH_AFTER_MS);
      expect(switches).toBe(0);
      toggle.down();
      // Down again while waiting changes nothing: one switch.
      toggle.down();
      vi.advanceTimersByTime(SWITCH_AFTER_MS);
      expect(switches).toBe(1);
      // Well within the 5 s the owner asked for, a try at each path included.
      expect(SWITCH_AFTER_MS).toBeLessThanOrEqual(2_000);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("reading what waits on a path not in use", () => {
  it("counts a standby timing only once its mailbox response can be read", async () => {
    const timed = vi.fn();
    let reading!: () => void;
    const started = new Promise<void>(resolve => { reading = resolve; });
    let finish!: () => void;
    const body = new Promise<void>(resolve => { finish = resolve; });
    vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => {
      reading();
      await body;
      return { messages: [] };
    } }));
    const pending = sweep(paired, team, undefined, timed);
    await started;
    expect(timed).not.toHaveBeenCalled();
    finish();
    expect(await pending).toEqual([]);
    expect(timed).toHaveBeenCalledTimes(1);
  });

  it("reads with that path's token and leaves its batch until the caller acknowledges", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return url.includes("/poll") ? answer(200, { messages: [{ rseq: 3, envelope: {} }, { rseq: 7, envelope: {} }], notices: [] }) : answer(200, {});
    });
    const found = await sweep<{ rseq: number }>(paired, team);
    expect(found?.map(m => m.rseq)).toEqual([3, 7]);
    expect(calls[0]!.url).toBe(`${team.relay}/v1/rooms/${paired.room}/poll?after=0&wait=0`);
    expect(calls[0]!.init?.headers).toEqual({ "x-afar-id": "phone", authorization: "Bearer t-team" });
    expect(calls).toHaveLength(1);
    await acknowledgeSweep(paired, team, 7, new AbortController().signal);
    expect(calls[1]!.url).toBe(`${team.relay}/v1/rooms/${paired.room}/send`);
    expect(calls[1]!.init?.headers).toMatchObject({ "x-afar-id": "phone", authorization: "Bearer t-team" });
    expect(JSON.parse(String(calls[1]!.init?.body))).toEqual({ t: "ack", rseq: 7 });
  });

  it("says a path is down when it does not answer, and sends nothing more", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", async () => { calls++; throw new TypeError("refused"); });
    expect(await sweep(paired, team)).toBeUndefined();
    vi.stubGlobal("fetch", async () => { calls++; return answer(401, { error: "unauthorized" }); });
    expect(await sweep(paired, team)).toBeUndefined();
    expect(calls).toBe(2);
  });
});
