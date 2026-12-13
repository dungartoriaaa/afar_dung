// Starts the service worker against FakeChrome and lets a test play the
// native host. Tests run on vitest's fake timers.
import { vi } from "vitest";
import { createBackground } from "../src/background/app";
import { FakeChrome } from "./fake-chrome";

/** Lets chains of resolved promises run to the end. */
export async function flush(): Promise<void> {
  for (let i = 0; i < 100; i += 1) await Promise.resolve();
}

/** Moves the fake clock and lets everything it woke up finish. */
export async function advance(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await flush();
}

/** A profile where the person turned "Full DevTools access" off in an earlier run. */
export function withDevtoolsOff(fake = new FakeChrome()): FakeChrome {
  fake.storage.local.data.set("fullDevtools", false);
  return fake;
}

/** A profile where the person turned Careful mode on: Afar holds requests after Claude's steps. */
export function withCareful(fake = new FakeChrome()): FakeChrome {
  fake.storage.local.data.set("careful", true);
  return fake;
}

export async function startWorker(fake = new FakeChrome()) {
  const worker = createBackground(fake.api, "TestAgent/1.0");
  worker.start();
  await flush();
  let nextId = 1;

  /** Sends a call as the host and returns the extension's answer. */
  async function call(method: string, params?: unknown): Promise<Record<string, unknown>> {
    const port = fake.port;
    const id = nextId++;
    port.fromHost({ type: "call", id, method, params });
    for (let tries = 0; tries < 20; tries += 1) {
      await flush();
      const reply = port.posted.find((m) => (m as { id?: number }).id === id);
      if (reply) return reply as Record<string, unknown>;
    }
    throw new Error(`no answer to ${method}`);
  }

  /** Calls and expects a result. */
  async function ok(method: string, params?: unknown): Promise<Record<string, unknown>> {
    const reply = await call(method, params);
    if (reply.type !== "result") throw new Error(`${method} failed: ${JSON.stringify(reply)}`);
    return reply.result as Record<string, unknown>;
  }

  /** Events the extension sent to the host so far. */
  function events(): { event: string; data: Record<string, unknown> }[] {
    return fake.ports.flatMap((port) => port.posted.filter((m) => (m as { type?: string }).type === "event")) as {
      event: string;
      data: Record<string, unknown>;
    }[];
  }

  return { fake, worker, call, ok, events };
}
