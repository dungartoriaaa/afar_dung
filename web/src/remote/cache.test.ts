import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Session, ThreadItem } from "../model/types";
import { CACHE_CHARS, THREADS_KEPT, THREAD_ROWS, cacheWriter, keptThreads, threadCache } from "./cache";
import type { Snapshot } from "./live-state";

// Storage as a map, and a list of what reached it: [operation, key]. A range is a pair of bounds.
const { data, written } = vi.hoisted(() => ({ data: new Map<string, unknown>(), written: [] as [string, string][] }));
type Range = { lower: string; upper: string };
vi.mock("./db", () => {
  const inRange = (key: string, range: Range) => key >= range.lower && key < range.upper;
  const keys = (range: Range) => [...data.keys()].filter(key => inRange(key, range)).sort();
  const store = {
    put: (value: unknown, key: string) => {
      written.push(["put", key]);
      data.set(key, value);
    },
    delete: (key: string | Range) => {
      written.push(["delete", typeof key === "string" ? key : `${key.lower}..`]);
      for (const k of typeof key === "string" ? [key] : keys(key)) data.delete(k);
    },
    get: (key: string) => ({ result: data.get(key) }),
    getAll: (range: Range) => ({ result: keys(range).map(key => data.get(key)) }),
    getAllKeys: (range: Range) => ({ result: keys(range) }),
  };
  return {
    CACHE: "cache",
    run: (_store: string, _mode: string, act: (s: typeof store) => { result?: unknown } | void) => Promise.resolve((act(store) as { result?: unknown } | undefined)?.result),
    write: (_store: string, act: (s: typeof store) => void) => {
      act(store);
      return Promise.resolve();
    },
  };
});

// Just enough of a page: a window and a document that fire events, and key ranges.
const win = new EventTarget();
const doc = Object.assign(new EventTarget(), { visibilityState: "visible" });
Object.assign(globalThis, {
  addEventListener: win.addEventListener.bind(win),
  removeEventListener: win.removeEventListener.bind(win),
  document: doc,
  IDBKeyRange: { bound: (lower: string, upper: string) => ({ lower, upper }) },
});

const session = (id: string): Session =>
  ({ id, title: id, folder: "~/code", surface: "cli", accountId: "default", state: "idle", activity: "", updatedAt: 1 }) as Session;
const row = (id: string): ThreadItem => ({ kind: "claude", id, markdown: "Done.", at: 1 });
const snapshot = (threads: Snapshot["threads"]): Snapshot => ({ sessions: Object.keys(threads).map(session), threads, waiting: [] });
const take = () => snapshot({});
const pageGoes = () => win.dispatchEvent(new Event("pagehide"));
const settle = async () => {
  for (let tick = 0; tick < 5; tick++) await Promise.resolve();
};
const rowsKey = (room: string, id: string) => `rows\u0000${room}\u0000${id}`;

describe("cacheWriter", () => {
  beforeEach(() => {
    data.clear();
    written.length = 0;
    doc.visibilityState = "visible";
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it("saves when the page goes, and never again once disposed", () => {
    const writer = cacheWriter("room", take);
    pageGoes();
    expect(written).toEqual([["put", "room"]]);
    writer.save();
    writer.dispose();
    writer.save();
    pageGoes();
    doc.visibilityState = "hidden";
    doc.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(5_000);
    expect(written).toEqual([["put", "room"]]);
  });

  it("hands each save's mark, read with its snapshot, back once the snapshot is stored", async () => {
    let read = 0;
    const saved: number[] = [];
    const writer = cacheWriter("room", take, { mark: () => ++read, saved: mark => void saved.push(mark) });
    writer.save();
    expect(saved).toEqual([]);
    vi.advanceTimersByTime(1_500);
    await settle();
    expect(written).toEqual([["put", "room"]]);
    expect(saved).toEqual([1]);
    writer.dispose();
  });

  it("stops a room's writer when the room is wiped, and leaves other rooms' alone", () => {
    const kept = cacheWriter("kept", take);
    const wiped = cacheWriter("wiped", take);
    wiped.save();
    void threadCache.remove("wiped");
    vi.advanceTimersByTime(5_000);
    pageGoes();
    expect(written.map(([op, key]) => [op, key.replace(/\u0000/g, "/")])).toEqual([["delete", "wiped"], ["delete", "rows/wiped/.."], ["put", "kept"]]);
    kept.dispose();
  });

  it("writes each thread apart from the record, and again only once its rows change", async () => {
    const a = [row("a1")];
    let threads: Snapshot["threads"] = { a, b: [row("b1")] };
    const writer = cacheWriter("room", () => snapshot(threads));
    writer.flush();
    await settle();
    expect(written.map(([, key]) => key)).toEqual(["room", rowsKey("room", "a"), rowsKey("room", "b")]);
    expect(data.get("room")).not.toHaveProperty("threads");
    written.length = 0;
    threads = { a, b: [row("b1"), row("b2")] };
    writer.flush();
    await settle();
    expect(written.map(([, key]) => key)).toEqual(["room", rowsKey("room", "b")]);
    writer.dispose();
  });

  it("keeps a thread's newest rows only", async () => {
    const rows = Array.from({ length: THREAD_ROWS + 20 }, (_, i) => row(`r${i}`));
    const writer = cacheWriter("room", () => snapshot({ a: rows }));
    writer.flush();
    await settle();
    expect((data.get(rowsKey("room", "a")) as ThreadItem[]).map(r => r.id)).toEqual(rows.slice(-THREAD_ROWS).map(r => r.id));
    writer.dispose();
  });

  it("drops the thread of a session no longer listed", async () => {
    let threads: Snapshot["threads"] = { a: [row("a1")], b: [row("b1")] };
    const writer = cacheWriter("room", () => snapshot(threads));
    writer.flush();
    await settle();
    threads = { a: threads.a! };
    writer.flush();
    await settle();
    expect(data.has(rowsKey("room", "b"))).toBe(false);
    expect(data.has(rowsKey("room", "a"))).toBe(true);
    writer.dispose();
  });
});

describe("threadCache", () => {
  beforeEach(() => {
    data.clear();
    written.length = 0;
  });

  it("reads the record with the thread the app opens on, and the other threads after", async () => {
    data.set("room", { sessions: [session("a"), session("b")], waiting: [], kept: { a: { usedAt: 1, size: 10 }, b: { usedAt: 2, size: 10 } } });
    data.set(rowsKey("room", "a"), [row("a1")]);
    data.set(rowsKey("room", "b"), [row("b1")]);
    data.set(rowsKey("other", "c"), [row("c1")]);
    const loaded = await threadCache.load("room", "a");
    expect(Object.keys(loaded!.threads)).toEqual(["a"]);
    expect(Object.keys(await threadCache.threads("room"))).toEqual(["a", "b"]);
    expect(Object.keys((await threadCache.load("room"))!.threads)).toEqual([]);
  });

  it("reads a record saved with its threads inside, as before they were kept apart", async () => {
    data.set("room", { sessions: [session("a")], waiting: [], threads: { a: [row("a1")] } });
    expect((await threadCache.load("room", "x"))!.threads).toEqual({ a: [row("a1")] });
  });
});

describe("keptThreads", () => {
  const listed = (count: number) => new Set(Array.from({ length: count }, (_, i) => `s${i}`));

  it("keeps the most recently used, at most THREADS_KEPT", () => {
    const kept = Object.fromEntries(Array.from({ length: THREADS_KEPT + 5 }, (_, i) => [`s${i}`, { usedAt: i, size: 1 }]));
    const keep = keptThreads(kept, listed(THREADS_KEPT + 5));
    expect(keep.size).toBe(THREADS_KEPT);
    expect(keep.has(`s${THREADS_KEPT + 4}`)).toBe(true);
    expect(keep.has("s0")).toBe(false);
  });

  it("stops at the size cap, newest first, and keeps only listed sessions", () => {
    const big = CACHE_CHARS / 2 + 1;
    const keep = keptThreads({ s0: { usedAt: 3, size: big }, s1: { usedAt: 2, size: big }, s2: { usedAt: 1, size: 10 }, gone: { usedAt: 9, size: 1 } }, listed(3));
    expect([...keep]).toEqual(["s0", "s2"]);
  });
});
