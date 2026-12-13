import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IDLE_DETACH_MS } from "../src/background/debugger";
import { PAGE_EXPRESSIONS } from "../src/expressions";
import { FakeChrome } from "./fake-chrome";
import { advance, flush, startWorker, withDevtoolsOff } from "./harness";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const session = { id: "s-1", title: "Fix checkout" };

async function withClaudeTab(fake = new FakeChrome()) {
  const worker = await startWorker(fake);
  const { tabId } = await worker.ok("tabs.open", { url: "https://example.com/", session });
  return { ...worker, tabId: tabId as number };
}

describe("cdp.send", () => {
  it("attaches once with protocol 1.3 and relays the result", async () => {
    const { fake, ok, tabId } = await withClaudeTab();
    fake.commandResults.set("Page.captureScreenshot", { data: "iVBOR" });
    expect(await ok("cdp.send", { tabId, method: "Page.captureScreenshot", params: { format: "png" } })).toEqual({ data: "iVBOR" });
    await ok("cdp.send", { tabId, method: "DOM.getDocument" });
    expect(fake.attached.has(tabId)).toBe(true);
    expect(fake.relayed.map((c) => c.method)).toEqual(["Page.captureScreenshot", "DOM.getDocument"]);
    expect(fake.badge).toBe(" ");
  });

  it("attaches once when two calls race", async () => {
    const { fake, call, tabId } = await withClaudeTab();
    const [a, b] = await Promise.all([call("cdp.send", { tabId, method: "DOM.enable" }), call("cdp.send", { tabId, method: "Page.enable" })]);
    expect(a.type).toBe("result");
    expect(b.type).toBe("result");
    expect(fake.relayed).toHaveLength(2);
    expect(fake.watchCommands(tabId)).toHaveLength(4);
  });

  it("relays to the person's own web tab, marking it for the session without moving it", async () => {
    const { fake, ok, worker } = await startWorker();
    const mine = fake.addTab({ url: "https://mail.example.com/" });
    const ownGroup = fake.addGroup([mine.id]);
    fake.commandResults.set("Page.captureScreenshot", { data: "iVBOR" });
    expect(await ok("cdp.send", { tabId: mine.id, method: "Page.captureScreenshot", sessionId: "s-1" })).toEqual({ data: "iVBOR" });
    expect(fake.attached.has(mine.id)).toBe(true);
    expect(fake.tabMap.get(mine.id)?.groupId).toBe(ownGroup);
    expect(worker.state.tab(mine.id)).toEqual({ borrowed: true, sessionId: "s-1" });
  });

  it("refuses the person's tabs that are not web pages, without attaching", async () => {
    const { fake, call, worker } = await startWorker();
    for (const url of ["chrome://settings/", "file:///C:/notes.txt", "chrome-extension://abc/popup.html"]) {
      const tab = fake.addTab({ url });
      expect(await call("cdp.send", { tabId: tab.id, method: "DOM.getDocument", sessionId: "s-1" }), url).toMatchObject({ error: { code: "not-allowed" } });
      expect(worker.state.tab(tab.id)).toBeUndefined();
    }
    expect(fake.attached.size).toBe(0);
  });

  it("still uses a tab the person dragged out of Claude's group", async () => {
    const { fake, ok, tabId } = await withClaudeTab();
    await fake.tabs.ungroup(tabId);
    expect(await ok("cdp.send", { tabId, method: "DOM.getDocument" })).toEqual({});
  });

  it("with full DevTools access off, refuses methods outside the allowlist before touching the tab, naming the switch where it would allow them", async () => {
    const { fake, call, tabId } = await withClaudeTab(withDevtoolsOff());
    for (const [method, params] of [
      ["Target.getTargets", {}],
      ["Storage.getCookies", {}],
    ] as const) {
      expect(await call("cdp.send", { tabId, method, params }), method).toMatchObject({ error: { code: "not-allowed" } });
    }
    for (const [method, params] of [
      ["Network.getCookies", {}],
      ["Network.getResponseBody", { requestId: "1" }],
      ["Runtime.evaluate", { expression: "document.cookie", returnByValue: true }],
    ] as const) {
      expect(await call("cdp.send", { tabId, method, params }), method).toMatchObject({
        error: { code: "devtools-off", message: expect.stringContaining("Full DevTools access is off") },
      });
    }
    expect(fake.attached.size).toBe(0);
  });

  it("relays a fixed page expression", async () => {
    const { fake, ok, tabId } = await withClaudeTab();
    await ok("cdp.send", { tabId, method: "Runtime.evaluate", params: { expression: PAGE_EXPRESSIONS.pageText, returnByValue: true } });
    expect(fake.relayed[0]).toMatchObject({ method: "Runtime.evaluate", params: { expression: PAGE_EXPRESSIONS.pageText } });
  });

  it("passes a CDP error on as failed", async () => {
    const { fake, call, tabId } = await withClaudeTab();
    fake.debugger.sendCommand = async () => {
      throw new Error('{"code":-32000,"message":"No node with given id found"}');
    };
    expect(await call("cdp.send", { tabId, method: "DOM.getBoxModel", params: { nodeId: 9 } })).toMatchObject({
      type: "error",
      error: { code: "failed", message: expect.stringContaining("No node") },
    });
  });
});

describe("auto-detach", () => {
  it("detaches after 30 s without a call and tells the host", async () => {
    const { fake, ok, events, tabId } = await withClaudeTab();
    await ok("cdp.send", { tabId, method: "DOM.enable" });
    await advance(IDLE_DETACH_MS - 1);
    expect(fake.attached.has(tabId)).toBe(true);
    await advance(1);
    expect(fake.attached.has(tabId)).toBe(false);
    expect(fake.badge).toBe("");
    expect(events()).toContainEqual({ type: "event", event: "detached", data: { tabId, reason: "idle" } });
  });

  it("restarts the clock on every call", async () => {
    const { fake, ok, tabId } = await withClaudeTab();
    await ok("cdp.send", { tabId, method: "DOM.enable" });
    await advance(20_000);
    await ok("cdp.send", { tabId, method: "DOM.getDocument" });
    await advance(20_000);
    expect(fake.attached.has(tabId)).toBe(true);
    await advance(10_000);
    expect(fake.attached.has(tabId)).toBe(false);
  });

  it("detaches on cdp.detach without an event", async () => {
    const { fake, ok, events, tabId } = await withClaudeTab();
    await ok("cdp.send", { tabId, method: "DOM.enable" });
    await ok("cdp.detach", { tabId });
    expect(fake.attached.has(tabId)).toBe(false);
    await advance(IDLE_DETACH_MS);
    expect(events().filter((e) => e.event === "detached")).toEqual([]);
  });
});

describe("Chrome-side detach and closed tabs", () => {
  it("reports a cancelled debugging bar", async () => {
    const { fake, ok, events, tabId } = await withClaudeTab();
    await ok("cdp.send", { tabId, method: "DOM.enable" });
    fake.cancelDebugging(tabId);
    await flush();
    expect(events()).toContainEqual({ type: "event", event: "detached", data: { tabId, reason: "canceled_by_user" } });
    await advance(IDLE_DETACH_MS);
    expect(events().filter((e) => e.event === "detached")).toHaveLength(1);
  });

  it("reports a closed tab Claude was using, and not the person's other tabs", async () => {
    const { fake, ok, events, tabId } = await withClaudeTab();
    const mine = fake.addTab({ url: "https://mail.example.com/" });
    await ok("cdp.send", { tabId, method: "DOM.enable" });
    fake.closeTab(tabId);
    fake.closeTab(mine.id);
    await flush();
    expect(events()).toContainEqual({ type: "event", event: "tabClosed", data: { tabId } });
    expect(events()).toContainEqual({ type: "event", event: "detached", data: { tabId, reason: "target_closed" } });
    expect(events().some((e) => e.data.tabId === mine.id)).toBe(false);
  });

  it("detaches what an earlier worker left attached, since its timers are gone", async () => {
    const fake = new FakeChrome();
    const first = await startWorker(fake);
    const { tabId } = await first.ok("tabs.open", { url: "https://example.com/", session });
    await first.ok("cdp.send", { tabId, method: "DOM.enable" });
    await first.worker.state.flush();
    expect(fake.attached.has(tabId as number)).toBe(true);
    await startWorker(fake);
    await flush();
    expect(fake.attached.has(tabId as number)).toBe(false);
  });
});

describe("the person using a tab Claude is in", () => {
  it("sets up the page-side input listener right after attaching, then focus emulation and the DevTools log, before relaying", async () => {
    const { fake, ok, tabId } = await withClaudeTab();
    await ok("cdp.send", { tabId, method: "DOM.enable" });
    expect(fake.commands.map((c) => c.method)).toEqual([
      "Runtime.enable",
      "Page.enable",
      "Runtime.addBinding",
      "Page.addScriptToEvaluateOnNewDocument",
      // A background tab takes mouse input at once only with focus emulated.
      "Emulation.setFocusEmulationEnabled",
      "Log.enable",
      "Network.enable",
      "DOM.enable",
    ]);
    expect(fake.commands[3]?.params).toMatchObject({ worldName: "afar", runImmediately: true });
  });

  it("takes a screenshot with focus emulation off, then turns it back on for the clicks that follow", async () => {
    const { fake, ok, tabId } = await withClaudeTab();
    fake.commandResults.set("Page.captureScreenshot", { data: "iVBOR" });
    await ok("cdp.send", { tabId, method: "Input.dispatchMouseEvent", params: { type: "mouseMoved", x: 1, y: 1 } });
    await ok("cdp.send", { tabId, method: "Page.captureScreenshot", params: { format: "png" } });
    const around = fake.commands.map((c) => (c.method === "Emulation.setFocusEmulationEnabled" ? `focus ${(c.params as { enabled: boolean }).enabled}` : c.method));
    expect(around.slice(around.indexOf("Input.dispatchMouseEvent"))).toEqual([
      "Input.dispatchMouseEvent", "focus false", "Page.captureScreenshot", "focus true",
    ]);
    expect(fake.relayed.map((c) => c.method)).toEqual(["Input.dispatchMouseEvent", "Page.captureScreenshot"]);
  });

  it("sets up no DevTools log with full DevTools access off", async () => {
    const { fake, ok, tabId } = await withClaudeTab(withDevtoolsOff());
    await ok("cdp.send", { tabId, method: "DOM.enable" });
    expect(fake.watchCommands(tabId)).toHaveLength(4);
    expect(fake.monitorCommands(tabId)).toEqual([]);
  });

  it("pauses Claude in that tab, detaches and tells the host", async () => {
    const { fake, ok, call, events, tabId } = await withClaudeTab();
    await ok("cdp.send", { tabId, method: "DOM.enable" });
    await advance(1_000);
    fake.personInput(tabId);
    await flush();
    expect(events()).toContainEqual({ type: "event", event: "userInput", data: { tabId } });
    expect(fake.attached.has(tabId)).toBe(false);
    expect(await call("cdp.send", { tabId, method: "DOM.getDocument" })).toMatchObject({ error: { code: "not-allowed", message: expect.stringContaining("hand it back") } });
    expect(await call("tabs.navigate", { tabId, url: "https://example.com/x" })).toMatchObject({ error: { code: "not-allowed" } });
    expect(await call("tabs.close", { tabId })).toMatchObject({ error: { code: "not-allowed" } });
  });

  it("takes input right after Claude's own Input command as Claude's", async () => {
    const { fake, ok, events, tabId } = await withClaudeTab();
    await ok("cdp.send", { tabId, method: "Input.dispatchMouseEvent", params: { type: "mousePressed", x: 5, y: 5, button: "left" } });
    fake.personInput(tabId);
    await flush();
    expect(events().some((e) => e.event === "userInput")).toBe(false);
    await advance(600);
    fake.personInput(tabId);
    await flush();
    expect(events()).toContainEqual({ type: "event", event: "userInput", data: { tabId } });
  });

  it("ignores other bindings and tabs that are not attached", async () => {
    const { fake, ok, events, tabId } = await withClaudeTab();
    fake.personInput(tabId);
    await ok("cdp.send", { tabId, method: "DOM.enable" });
    await advance(1_000);
    fake.personInput(tabId, "somethingElse");
    await flush();
    expect(events().some((e) => e.event === "userInput")).toBe(false);
  });
});
