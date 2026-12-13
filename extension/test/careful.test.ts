import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QUIET_MS } from "../src/background/guard";
import { RELOAD_DELAY_MS } from "../src/background/reload";
import type { PopupState } from "../src/messages";
import { FakeChrome } from "./fake-chrome";
import { advance, flush, startWorker, withCareful } from "./harness";

// Careful mode (docs/chrome-link.md): off by default, when Afar holds
// nothing; on, an ordinary step holds only a form, an upload or a download,
// and the person's "Always allow" answers last in the profile.

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const session = { id: "s-1", title: "Mail" };
const press = { type: "mousePressed", x: 5, y: 5, button: "left", clickCount: 1 };
const NEW_BUILD = "0123456789abcdef";

async function withClaudeTab(fake: FakeChrome) {
  const worker = await startWorker(fake);
  const { tabId } = await worker.ok("tabs.open", { url: "https://mail.example/", session });
  let nextId = 1000;
  async function waited(method: string, params: unknown, ms: number): Promise<Record<string, unknown>> {
    const id = nextId++;
    fake.port.fromHost({ type: "call", id, method, params });
    await advance(ms);
    const reply = fake.port.posted.find((m) => (m as { id?: number }).id === id) as Record<string, unknown> | undefined;
    if (!reply) throw new Error(`no answer to ${method}`);
    return reply;
  }
  return { ...worker, tabId: tabId as number, waited };
}

function paused(fake: FakeChrome, tabId: number, requestId: string, method: string, url: string, extra: Record<string, unknown> = {}) {
  fake.cdpEvent(tabId, "Fetch.requestPaused", { requestId, request: { url, method, headers: {} }, resourceType: "XHR", ...extra });
}

/** The popup asks the worker, as the person's click does. */
async function popup(worker: Awaited<ReturnType<typeof startWorker>>, request: unknown): Promise<unknown> {
  const answer = worker.fake.message(request);
  await advance(300);
  return answer;
}

function continued(fake: FakeChrome, tabId: number): string[] {
  return fake
    .fetchCommands(tabId)
    .filter((c) => c.method === "Fetch.continueRequest")
    .map((c) => (c.params as { requestId: string }).requestId);
}

describe("Careful mode off (the default)", () => {
  it("holds nothing: no step turns Fetch on, and fetch.held answers at once", async () => {
    const { fake, ok, tabId } = await withClaudeTab(new FakeChrome());
    expect(await ok("careful.get")).toEqual({ on: false, sites: [], actions: [] });
    await ok("cdp.send", { tabId, method: "Input.dispatchMouseEvent", params: press });
    await ok("cdp.send", { tabId, method: "Runtime.evaluate", params: { expression: "fetch('/x', { method: 'POST' })" } });
    expect(fake.fetchCommands(tabId)).toEqual([]);
    expect(await ok("fetch.held", { tabId })).toEqual({ held: [] });
  });
});

describe("Careful mode on", () => {
  it("after an ordinary step beacons, autosaves and other posts flow; a submitted form, an upload and a download are held", async () => {
    const { fake, ok, waited, tabId } = await withClaudeTab(withCareful());
    await ok("cdp.send", { tabId, method: "Input.insertText", params: { text: "hello" }, step: "ordinary" });
    expect(fake.fetchCommands(tabId)[0]?.method).toBe("Fetch.enable");
    paused(fake, tabId, "beacon", "POST", "https://geo.mail.example/p", { resourceType: "Ping" });
    paused(fake, tabId, "autosave", "POST", "https://mail.example/draft");
    paused(fake, tabId, "form", "POST", "https://mail.example/send", { resourceType: "Document" });
    fake.cdpEvent(tabId, "Fetch.requestPaused", {
      requestId: "upload",
      request: { url: "https://mail.example/attach", method: "POST", headers: { "Content-Type": "multipart/form-data; boundary=x" } },
      resourceType: "XHR",
    });
    await flush();
    expect(continued(fake, tabId)).toEqual(["beacon", "autosave"]);
    const held = await waited("fetch.held", { tabId }, QUIET_MS + 100);
    expect((held.result as { held: { kind: string; url: string }[] }).held.map((h) => [h.kind, h.url])).toEqual([
      ["form", "https://mail.example/send"],
      ["upload", "https://mail.example/attach"],
    ]);
  });

  it("after a step the mod did not call ordinary (a risky click, raw CDP) every post is held", async () => {
    const { fake, ok, waited, tabId } = await withClaudeTab(withCareful());
    await ok("cdp.send", { tabId, method: "Input.dispatchMouseEvent", params: press });
    paused(fake, tabId, "send", "POST", "https://mail.example/send");
    await flush();
    expect(continued(fake, tabId)).toEqual([]);
    const held = await waited("fetch.held", { tabId }, QUIET_MS + 100);
    expect((held.result as { held: { kind: string }[] }).held.map((h) => h.kind)).toEqual(["request"]);
  });

  it("an ordinary step in a window a risky step opened keeps it strict", async () => {
    const { fake, ok, tabId } = await withClaudeTab(withCareful());
    await ok("cdp.send", { tabId, method: "Input.dispatchMouseEvent", params: press });
    await ok("cdp.send", { tabId, method: "Input.insertText", params: { text: "x" }, step: "ordinary" });
    paused(fake, tabId, "send", "POST", "https://mail.example/send");
    await flush();
    expect(continued(fake, tabId)).toEqual([]);
  });
});

describe("the person's Always allow answers", () => {
  it("remembers sites and kinds of click per host, never payments or account security, and forgets them", async () => {
    const { ok, call } = await startWorker(new FakeChrome());
    await ok("careful.remember", { site: "example.com" });
    await ok("careful.remember", { kind: "send", host: "mail.example.com" });
    for (const kind of ["pay", "security"]) {
      expect(await call("careful.remember", { kind, host: "shop.example.com" })).toMatchObject({ type: "error", error: { code: "bad-request" } });
    }
    expect(await call("careful.remember", { kind: "launch", host: "x.example" })).toMatchObject({ type: "error" });
    expect(await call("careful.remember", { site: "a b" })).toMatchObject({ type: "error" });
    expect(await ok("careful.get")).toEqual({ on: false, sites: ["example.com"], actions: [{ kind: "send", host: "mail.example.com" }] });
    expect(await ok("careful.forget", { kind: "send", host: "mail.example.com" })).toEqual({ sites: ["example.com"], actions: [] });
    expect(await ok("careful.forget", { all: true })).toEqual({ sites: [], actions: [] });
  });

  it("last across a worker restart and a new session, in this profile's storage", async () => {
    const fake = new FakeChrome();
    const first = await startWorker(fake);
    await first.ok("careful.remember", { site: "example.com" });
    await first.ok("session.end", { sessionId: "s-1", keep: [] });
    const second = await startWorker(fake);
    expect(await second.ok("careful.get")).toMatchObject({ sites: ["example.com"] });
  });
});

describe("switching Careful mode", () => {
  it("from the host (the computer's command or dashboard): kept, every tab let go, the host told", async () => {
    const { fake, ok, events, tabId } = await withClaudeTab(new FakeChrome());
    await ok("cdp.send", { tabId, method: "Page.getFrameTree", params: {} });
    expect(await ok("careful.set", { on: true })).toEqual({ on: true });
    expect(fake.storage.local.data.get("careful")).toBe(true);
    expect(fake.attached.has(tabId)).toBe(false);
    expect(events().at(-1)).toMatchObject({ event: "settings", data: { fullDevtools: true, careful: true } });
  });

  it("from the popup, which also lists and forgets the remembered answers", async () => {
    const worker = await startWorker(new FakeChrome());
    const { ok } = worker;
    const fake = { message: async (request: unknown) => popup(worker, request) };
    await ok("careful.remember", { site: "example.com" });
    await ok("careful.remember", { kind: "delete", host: "mail.example.com" });
    const on = (await fake.message({ kind: "careful", on: true })) as PopupState;
    expect(on.careful).toEqual({ on: true, sites: ["example.com"], actions: [{ kind: "delete", host: "mail.example.com" }] });
    const forgot = (await fake.message({ kind: "forget", action: "delete", host: "mail.example.com" })) as PopupState;
    expect(forgot.careful.actions).toEqual([]);
    expect(((await fake.message({ kind: "forget", site: "example.com" })) as PopupState).careful.sites).toEqual([]);
    expect(await fake.message({ kind: "forget" })).toBe("no answer");
  });
});

describe("reloading the extension to a new build (extension.reload)", () => {
  it("waits while a request is held, never letting it go, and reloads once it is answered and the window closed", async () => {
    const { fake, ok, waited, tabId } = await withClaudeTab(withCareful());
    await ok("cdp.send", { tabId, method: "Input.dispatchMouseEvent", params: press });
    paused(fake, tabId, "send", "POST", "https://mail.example/send");
    await flush();
    expect(await ok("extension.reload", { buildId: NEW_BUILD })).toEqual({ reloading: false });
    fake.port.fromHost({ type: "reload", buildId: NEW_BUILD });
    await advance(RELOAD_DELAY_MS * 5);
    expect(fake.reloads).toBe(0);
    expect(fake.storage.local.data.has("reloadedFor")).toBe(false);
    expect(continued(fake, tabId)).toEqual([]);

    const held = await waited("fetch.held", { tabId }, QUIET_MS + 100);
    const holdIds = (held.result as { held: { holdId: string }[] }).held.map((h) => h.holdId);
    expect(await ok("extension.reload", { buildId: NEW_BUILD })).toEqual({ reloading: false });
    await ok("fetch.decide", { holdIds, allow: true });
    expect(continued(fake, tabId)).toEqual(["send"]);
    expect(await ok("extension.reload", { buildId: NEW_BUILD })).toEqual({ reloading: true });
    await advance(RELOAD_DELAY_MS);
    expect(fake.reloads).toBe(1);
  });

  it("does not reload when a step begins in the moment before it would, and leaves the mark as it was", async () => {
    const fake = withCareful();
    fake.storage.local.data.set("reloadedFor", "aaaaaaaaaaaaaaaa");
    const { ok, tabId } = await withClaudeTab(fake);
    expect(await ok("extension.reload", { buildId: NEW_BUILD })).toEqual({ reloading: true });
    await ok("cdp.send", { tabId, method: "Input.insertText", params: { text: "x" }, step: "ordinary" });
    await advance(RELOAD_DELAY_MS);
    expect(fake.reloads).toBe(0);
    expect(fake.storage.local.data.get("reloadedFor")).toBe("aaaaaaaaaaaaaaaa");

    await advance(QUIET_MS);
    expect(await ok("extension.reload", { buildId: NEW_BUILD })).toEqual({ reloading: true });
    await advance(RELOAD_DELAY_MS);
    expect(fake.reloads).toBe(1);
    expect(fake.storage.local.data.get("reloadedFor")).toBe(NEW_BUILD);
  });

  it("with no earlier mark, a reload called off in that moment writes none", async () => {
    const { fake, ok, tabId } = await withClaudeTab(withCareful());
    expect(await ok("extension.reload", { buildId: NEW_BUILD })).toEqual({ reloading: true });
    await ok("cdp.send", { tabId, method: "Input.dispatchMouseEvent", params: press });
    await advance(RELOAD_DELAY_MS);
    expect(fake.reloads).toBe(0);
    expect(fake.storage.local.data.has("reloadedFor")).toBe(false);
  });
});
