import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadInstanceId } from "../src/background/app";
import { BACKOFF_MS, STABLE_MS } from "../src/background/native-link";
import { RELOAD_DELAY_MS } from "../src/background/reload";
import { NATIVE_HOST } from "../src/messages";
import { FakeChrome } from "./fake-chrome";
import { advance, flush, startWorker } from "./harness";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("native link", () => {
  it("connects to dev.afar.chrome and says hello first", async () => {
    const { fake } = await startWorker();
    expect(fake.ports).toHaveLength(1);
    expect(fake.port.application).toBe(NATIVE_HOST);
    const [hello] = fake.port.posted as Record<string, unknown>[];
    expect(hello).toMatchObject({ type: "hello", extensionVersion: "0.1.0", userAgent: "TestAgent/1.0" });
    expect(hello?.instanceId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("makes the instanceId once and keeps it in storage.local across reconnects and restarts", async () => {
    const { fake } = await startWorker();
    const first = (fake.port.posted[0] as { instanceId: string }).instanceId;
    expect(fake.storage.local.data.get("instanceId")).toBe(first);
    fake.port.drop();
    await advance(BACKOFF_MS[0] ?? 0);
    expect(fake.ports).toHaveLength(2);
    expect((fake.port.posted[0] as { instanceId: string }).instanceId).toBe(first);

    // A new worker (after the old one slept) reads the same id.
    await startWorker(fake);
    expect((fake.port.posted[0] as { instanceId: string }).instanceId).toBe(first);
  });

  it("keeps the instanceId within what the host accepts, replacing a stored one it would refuse", async () => {
    const fake = new FakeChrome();
    const made = await loadInstanceId(fake.storage.local);
    expect(made).toMatch(/^[A-Za-z0-9_-]{16,128}$/);
    expect(await loadInstanceId(fake.storage.local)).toBe(made);
    for (const bad of ["short", "../../escape-the-folder", "x".repeat(129), 42]) {
      await fake.storage.local.set({ instanceId: bad });
      const replaced = await loadInstanceId(fake.storage.local);
      expect(replaced).toMatch(/^[A-Za-z0-9_-]{16,128}$/);
      expect(fake.storage.local.data.get("instanceId")).toBe(replaced);
    }
  });

  it("reconnects with a doubling backoff capped at 30 s", async () => {
    const { fake } = await startWorker();
    const delays: number[] = [];
    for (let i = 0; i < BACKOFF_MS.length + 2; i += 1) {
      const before = fake.ports.length;
      fake.port.drop("Specified native messaging host not found.");
      let waited = 0;
      while (fake.ports.length === before) {
        await advance(500);
        waited += 500;
      }
      delays.push(waited);
    }
    expect(delays).toEqual([1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000, 30_000]);
  });

  it("starts the backoff over after a connection that lasted", async () => {
    const { fake } = await startWorker();
    fake.port.drop();
    await advance(1_000);
    fake.port.drop();
    await advance(2_000);
    expect(fake.ports).toHaveLength(3);
    await advance(STABLE_MS);
    fake.port.drop();
    await advance(1_000);
    expect(fake.ports).toHaveLength(4);
  });

  it("answers unknown methods and bad params with errors and ignores what is not a call", async () => {
    const { fake, call } = await startWorker();
    expect(await call("tabs.explode", {})).toMatchObject({ type: "error", error: { code: "unknown-method" } });
    expect(await call("toString", {})).toMatchObject({ type: "error", error: { code: "unknown-method" } });
    expect(await call("tabs.list", [1, 2])).toMatchObject({ type: "error", error: { code: "bad-request" } });
    const before = fake.port.posted.length;
    fake.port.fromHost({ type: "status", helper: "absent" });
    fake.port.fromHost({ type: "call", id: "7", method: "tabs.list" });
    fake.port.fromHost("hello");
    await flush();
    expect(fake.port.posted).toHaveLength(before);
  });

  it("does not throw when the port closes while a call runs", async () => {
    const { fake } = await startWorker();
    fake.port.fromHost({ type: "call", id: 1, method: "tabs.list", params: {} });
    fake.port.drop();
    await flush();
    expect(fake.port.posted.some((m) => (m as { id?: number }).id === 1)).toBe(false);
  });
});

describe("build handshake", () => {
  it("says which build it is and every method it serves, sorted", async () => {
    const { fake } = await startWorker();
    const hello = fake.port.posted[0] as { buildId: string; methods: string[] };
    expect(hello.buildId).toBe("dev");
    expect(hello.methods).toEqual([...hello.methods].sort());
    expect(hello.methods).toEqual(expect.arrayContaining(["extension.reload", "fetch.held", "tabs.list", "session.end"]));
    expect(new Set(hello.methods).size).toBe(hello.methods.length);
  });

  it("reloads once when the helper carries another build, and never again for that build", async () => {
    const { fake } = await startWorker();
    fake.port.fromHost({ type: "reload", buildId: "0123456789abcdef" });
    await flush();
    expect(fake.storage.local.data.get("reloadedFor")).toBe("0123456789abcdef");
    expect(fake.reloads).toBe(0);
    await advance(RELOAD_DELAY_MS);
    expect(fake.reloads).toBe(1);
    // No answer: a reload is not a call.
    expect(fake.port.posted).toHaveLength(1);

    // Chrome loaded a folder Afar does not write: the same old build comes back
    // and the helper asks again. It stays put instead of reloading forever.
    const again = await startWorker(fake);
    again.fake.port.fromHost({ type: "reload", buildId: "0123456789abcdef" });
    await advance(RELOAD_DELAY_MS * 5);
    expect(fake.reloads).toBe(1);
    // A newer build still gets its one reload.
    again.fake.port.fromHost({ type: "reload", buildId: "fedcba9876543210" });
    await advance(RELOAD_DELAY_MS);
    expect(fake.reloads).toBe(2);
  });

  it("ignores a reload for its own build and a malformed one", async () => {
    const { fake } = await startWorker();
    for (const message of [
      { type: "reload", buildId: "dev" },
      { type: "reload", buildId: "AB" },
      { type: "reload", buildId: "../x" },
      { type: "reload", buildId: 7 },
      { type: "reload" },
    ]) {
      fake.port.fromHost(message);
    }
    await advance(RELOAD_DELAY_MS * 5);
    expect(fake.reloads).toBe(0);
    expect(fake.storage.local.data.has("reloadedFor")).toBe(false);
    expect(fake.port.posted).toHaveLength(1);
  });

  it("extension.reload answers first and reloads after, with the same loop guard", async () => {
    const { fake, ok } = await startWorker();
    expect(await ok("extension.reload", { buildId: "dev" })).toEqual({ reloading: false });
    expect(await ok("extension.reload", { buildId: "0123456789abcdef" })).toEqual({ reloading: true });
    expect(fake.reloads).toBe(0);
    await advance(RELOAD_DELAY_MS);
    expect(fake.reloads).toBe(1);

    const again = await startWorker(fake);
    expect(await again.ok("extension.reload", { buildId: "0123456789abcdef" })).toEqual({ reloading: false });
    await advance(RELOAD_DELAY_MS * 5);
    expect(fake.reloads).toBe(1);
    for (const params of [{}, { buildId: "UPPER" }, { buildId: 12 }]) {
      expect(await again.call("extension.reload", params)).toMatchObject({ type: "error", error: { code: "bad-request" } });
    }
  });

  it("asks Chrome for one reload when the helper's message and a call both ask", async () => {
    const { fake, ok } = await startWorker();
    fake.port.fromHost({ type: "reload", buildId: "0123456789abcdef" });
    expect(await ok("extension.reload", { buildId: "fedcba9876543210" })).toEqual({ reloading: true });
    await advance(RELOAD_DELAY_MS * 5);
    expect(fake.reloads).toBe(1);
  });
});

describe("toolbar connection state", () => {
  it("says connected only once a new port survived the settle time", async () => {
    const fake = new FakeChrome();
    const { worker } = await startWorker(fake);
    const pending = worker.link.settled();
    fake.port.drop("Specified native messaging host not found.");
    await advance(300);
    expect(await pending).toBe(false);
    await advance(1_000);
    const second = worker.link.settled();
    await advance(300);
    expect(await second).toBe(true);
  });
});
