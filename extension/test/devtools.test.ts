import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ENTRIES_MAX, redactHeaders, TABS_MAX, TEXT_MAX } from "../src/background/monitor";
import { BODY_MAX } from "../src/background/methods";
import { PAGE_EXPRESSIONS } from "../src/expressions";
import type { PopupState } from "../src/messages";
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

/** The popup flips the switch, as the person does. */
async function flip(worker: Awaited<ReturnType<typeof startWorker>>, on: boolean): Promise<PopupState> {
  const answer = worker.fake.message({ kind: "devtools", on });
  await advance(300);
  return (await answer) as PopupState;
}

function consoleCall(type: string, text: string, url = "https://example.com/app.js", lineNumber = 11) {
  return { type, args: [{ type: "string", value: text }], timestamp: 1_765_000_000_000, stackTrace: { callFrames: [{ url, lineNumber, columnNumber: 4 }] } };
}

describe("the Full DevTools access switch", () => {
  it("is on until the person turns it off, and the host can read it", async () => {
    const { ok } = await startWorker();
    expect(await ok("settings.get")).toEqual({ fullDevtools: true, careful: false });
  });

  it("changes only from the extension's own popup: no host method, other senders or bad messages", async () => {
    const worker = await startWorker();
    const { fake, call } = worker;
    for (const method of ["settings.set", "settings.update", "storage.set"]) {
      expect(await call(method, { fullDevtools: false }), method).toMatchObject({ error: { code: "unknown-method" } });
    }
    const tab = fake.addTab({ url: "https://example.com/" });
    expect(await fake.message({ kind: "devtools", on: false }, { id: "another-extension" })).toBe("no answer");
    expect(await fake.message({ kind: "devtools", on: false }, { id: fake.runtime.id, tab: { ...tab } })).toBe("no answer");
    expect(await fake.message({ kind: "devtools", on: "false" })).toBe("no answer");
    expect(fake.storage.local.data.has("fullDevtools")).toBe(false);
    expect(await worker.ok("settings.get")).toEqual({ fullDevtools: true, careful: false });
  });

  it("turned off from the popup: kept in the profile, every tab let go, the log cleared, the host told", async () => {
    const worker = await withClaudeTab();
    const { fake, ok, events, tabId } = worker;
    await ok("devtools.console", { tabId });
    fake.cdpEvent(tabId, "Runtime.consoleAPICalled", consoleCall("log", "hello"));
    await flush();
    expect(fake.attached.has(tabId)).toBe(true);
    expect((await flip(worker, false)).fullDevtools).toBe(false);
    expect(fake.storage.local.data.get("fullDevtools")).toBe(false);
    expect(fake.attached.size).toBe(0);
    expect(events()).toContainEqual({ type: "event", event: "settings", data: { fullDevtools: false } });
    expect(await ok("settings.get")).toEqual({ fullDevtools: false, careful: false });
    // On again: the old log is gone.
    await flip(worker, true);
    expect((await ok("devtools.console", { tabId })).entries).toEqual([]);
  });

  it("stays off across a worker restart", async () => {
    const fake = new FakeChrome();
    const first = await startWorker(fake);
    await flip(first, false);
    const second = await startWorker(fake);
    expect(await second.ok("settings.get")).toEqual({ fullDevtools: false, careful: false });
  });
});

describe("with full DevTools access on", () => {
  it("relays any page script and DevTools method on a tab Claude may use", async () => {
    const { fake, ok, tabId } = await withClaudeTab();
    fake.commandResults.set("Runtime.evaluate", { result: { type: "number", value: 2 } });
    expect(await ok("cdp.send", { tabId, method: "Runtime.evaluate", params: { expression: "1 + 1", awaitPromise: true, replMode: true } })).toEqual({
      result: { type: "number", value: 2 },
    });
    for (const method of ["Performance.getMetrics", "Debugger.enable", "Network.getResponseBody", "Emulation.setGeolocationOverride", "DOMStorage.enable"]) {
      await ok("cdp.send", { tabId, method });
    }
    expect(fake.relayed.map((c) => c.method)).toContain("Performance.getMetrics");
  });

  it("still refuses what acts beyond the page, the person's files, closing their tab, and Afar's watch on their input", async () => {
    const { fake, call, tabId } = await withClaudeTab();
    for (const [method, params] of [
      ["Browser.close", {}],
      ["Target.closeTarget", { targetId: "x" }],
      ["Storage.getCookies", {}],
      ["Extensions.setStorageItems", { id: "x", storageArea: "local", values: {} }],
      ["Network.getAllCookies", {}],
      ["Network.getCookies", { urls: ["https://bank.example/"] }],
      ["DOM.setFileInputFiles", { files: ["C:/notes.txt"] }],
      ["Fetch.continueRequest", { requestId: "1" }],
      ["Page.close", {}],
      ["Page.disable", {}],
      ["Runtime.disable", {}],
      ["Input.setIgnoreInputEvents", { ignore: true }],
      ["Page.navigate", { url: "file:///C:/notes.txt" }],
    ] as const) {
      expect(await call("cdp.send", { tabId, method, params }), method).toMatchObject({ error: { code: "not-allowed" } });
    }
    expect(fake.relayed).toEqual([]);
  });

  it("keeps the rules of both modes: web pages only, the paused tab, Stop", async () => {
    const { fake, ok, call, tabId } = await withClaudeTab();
    const settings = fake.addTab({ url: "chrome://settings/" });
    for (const method of ["cdp.send", "devtools.console", "devtools.network"]) {
      expect(await call(method, { tabId: settings.id, method: "Runtime.evaluate", params: { expression: "1" } }), method).toMatchObject({
        error: { code: "not-allowed" },
      });
    }
    await ok("cdp.send", { tabId, method: "DOM.enable" });
    await advance(1_000);
    fake.personInput(tabId);
    await flush();
    for (const method of ["cdp.send", "devtools.console", "devtools.network"]) {
      expect(await call(method, { tabId, method: "Runtime.evaluate", params: { expression: "1" } }), method).toMatchObject({
        error: { code: "not-allowed", message: expect.stringContaining("hand it back") },
      });
    }
  });
});

describe("with full DevTools access off", () => {
  it("answers the DevTools methods with a refusal naming the switch, and keeps today's fixed expressions", async () => {
    const { fake, ok, call, tabId } = await withClaudeTab(withDevtoolsOff());
    for (const method of ["devtools.console", "devtools.network", "devtools.request"]) {
      expect(await call(method, { tabId, requestId: "1" }), method).toMatchObject({
        error: { code: "devtools-off", message: expect.stringContaining("Afar Browser Link popup") },
      });
    }
    expect(fake.attached.size).toBe(0);
    await ok("cdp.send", { tabId, method: "Runtime.evaluate", params: { expression: PAGE_EXPRESSIONS.pageText, returnByValue: true } });
    expect(fake.relayed.map((c) => c.method)).toEqual(["Runtime.evaluate"]);
  });

  it("records nothing", async () => {
    const worker = await withClaudeTab(withDevtoolsOff());
    const { fake, ok, tabId } = worker;
    await ok("cdp.send", { tabId, method: "DOM.enable" });
    fake.cdpEvent(tabId, "Runtime.consoleAPICalled", consoleCall("error", "boom"));
    await flush();
    await flip(worker, true);
    expect((await ok("devtools.console", { tabId })).entries).toEqual([]);
  });
});

describe("the console log", () => {
  it("attaches on first read, then keeps console calls, uncaught errors and log entries with level, source and line", async () => {
    const { fake, ok, tabId } = await withClaudeTab();
    expect(await ok("devtools.console", { tabId })).toEqual({ entries: [], total: 0, isFresh: true });
    expect(fake.monitorCommands(tabId)).toEqual(["Log.enable", "Network.enable"]);
    fake.cdpEvent(tabId, "Runtime.consoleAPICalled", consoleCall("log", "loaded"));
    fake.cdpEvent(tabId, "Runtime.consoleAPICalled", {
      type: "warning",
      args: [{ type: "string", value: "%cstyled %s: %d" }, { type: "string", value: "color: red" }, { type: "string", value: "count" }, { type: "number", value: 3.7 }],
      timestamp: 1_765_000_000_001,
    });
    fake.cdpEvent(tabId, "Runtime.consoleAPICalled", {
      type: "info",
      args: [{ type: "object", className: "Object", description: "Object", preview: { type: "object", properties: [{ name: "a", value: "1" }], overflow: false } }],
      timestamp: 1_765_000_000_002,
    });
    fake.cdpEvent(tabId, "Runtime.exceptionThrown", {
      timestamp: 1_765_000_000_003,
      exceptionDetails: {
        text: "Uncaught",
        lineNumber: 41,
        columnNumber: 9,
        url: "https://example.com/app.js",
        exception: { type: "object", subtype: "error", description: "TypeError: x is not a function\n    at go (app.js:42:10)" },
      },
    });
    fake.cdpEvent(tabId, "Log.entryAdded", {
      entry: { source: "network", level: "error", text: "Failed to load resource: 404", url: "https://example.com/missing.png", timestamp: 1_765_000_000_004 },
    });
    fake.cdpEvent(tabId, "Runtime.consoleAPICalled", consoleCall("debug", "noise"));
    await flush();
    const all = (await ok("devtools.console", { tabId })) as { entries: Record<string, unknown>[]; total: number; isFresh: boolean };
    expect(all.isFresh).toBe(false);
    expect(all.entries).toEqual([
      { level: "log", source: "console", text: "loaded", url: "https://example.com/app.js", line: 12, column: 5, time: 1_765_000_000_000 },
      { level: "warning", source: "console", text: "styled count: 3", time: 1_765_000_000_001 },
      { level: "info", source: "console", text: "{a: 1}", time: 1_765_000_000_002 },
      {
        level: "error",
        source: "exception",
        text: "TypeError: x is not a function\n    at go (app.js:42:10)",
        url: "https://example.com/app.js",
        line: 42,
        column: 10,
        time: 1_765_000_000_003,
      },
      { level: "error", source: "network", text: "Failed to load resource: 404", url: "https://example.com/missing.png", time: 1_765_000_000_004 },
      { level: "debug", source: "console", text: "noise", url: "https://example.com/app.js", line: 12, column: 5, time: 1_765_000_000_000 },
    ]);
    expect(((await ok("devtools.console", { tabId, level: "error" })) as { entries: { text: string }[] }).entries.map((e) => e.text)).toEqual([
      "TypeError: x is not a function\n    at go (app.js:42:10)",
      "Failed to load resource: 404",
    ]);
    expect(((await ok("devtools.console", { tabId, level: "info" })) as { total: number }).total).toBe(5);
    expect(((await ok("devtools.console", { tabId, limit: 2 })) as { entries: unknown[]; total: number }).entries).toHaveLength(2);
  });

  it("is bounded per tab, cuts long text, and starts over at each attach since Chrome replays the page's console then", async () => {
    const { fake, ok, tabId } = await withClaudeTab();
    await ok("devtools.console", { tabId });
    for (let i = 0; i < ENTRIES_MAX + 20; i += 1) fake.cdpEvent(tabId, "Runtime.consoleAPICalled", consoleCall("log", `line ${i}`));
    fake.cdpEvent(tabId, "Runtime.consoleAPICalled", consoleCall("log", "y".repeat(TEXT_MAX + 50)));
    await flush();
    const kept = (await ok("devtools.console", { tabId, limit: 1_000 })) as { entries: { text: string }[]; total: number };
    expect(kept.total).toBe(ENTRIES_MAX);
    expect(kept.entries[0]?.text).toBe("line 21");
    expect(kept.entries.at(-1)?.text).toHaveLength(TEXT_MAX + 1);
    await advance(30_000);
    expect(fake.attached.has(tabId)).toBe(false);
    expect(await ok("devtools.console", { tabId })).toMatchObject({ entries: [], isFresh: true });
  });

  it("starts over when the main frame loads a new page, not for a frame inside it", async () => {
    const { fake, ok, tabId } = await withClaudeTab();
    await ok("devtools.console", { tabId });
    fake.cdpEvent(tabId, "Runtime.consoleAPICalled", consoleCall("log", "old page"));
    fake.cdpEvent(tabId, "Page.frameNavigated", { frame: { id: "child", parentId: "main", loaderId: "L9" } });
    await flush();
    expect(((await ok("devtools.console", { tabId })) as { total: number }).total).toBe(1);
    fake.cdpEvent(tabId, "Page.frameNavigated", { frame: { id: "main", loaderId: "L2" } });
    await flush();
    expect(((await ok("devtools.console", { tabId })) as { total: number }).total).toBe(0);
  });

  it("keeps the logs of at most a few tabs, and forgets a closed tab's and those a turn's end lets go", async () => {
    const worker = await startWorker();
    const { fake, ok } = worker;
    const tabs: number[] = [];
    for (let i = 0; i <= TABS_MAX; i += 1) {
      const tab = fake.addTab({ url: `https://site${i}.example/` });
      tabs.push(tab.id);
      await ok("devtools.console", { tabId: tab.id, sessionId: "s-1" });
      fake.cdpEvent(tab.id, "Runtime.consoleAPICalled", consoleCall("log", `tab ${i}`));
    }
    await flush();
    // The first tab's log went to make room; its next read attaches again from nothing.
    expect(worker.worker.monitor.console(tabs[0] as number).total).toBe(0);
    expect(worker.worker.monitor.console(tabs[TABS_MAX] as number).total).toBe(1);
    fake.closeTab(tabs[TABS_MAX] as number);
    expect(worker.worker.monitor.console(tabs[TABS_MAX] as number).total).toBe(0);
    await ok("session.end", { sessionId: "s-1", keep: [] });
    expect(worker.worker.monitor.console(tabs[1] as number).total).toBe(0);
  });
});

describe("the network log", () => {
  function sent(tabId: number, fake: FakeChrome, id: string, url: string, extra: Record<string, unknown> = {}) {
    fake.cdpEvent(tabId, "Network.requestWillBeSent", {
      requestId: id,
      loaderId: "L1",
      request: { url, method: "GET", headers: { Accept: "*/*", Authorization: "Bearer abc.def.ghi", "X-Api-Key": "k-123" } },
      timestamp: 100,
      wallTime: 1_765_000_000,
      type: "Fetch",
      ...extra,
    });
  }

  function answered(tabId: number, fake: FakeChrome, id: string, status: number, timestamp = 100.25) {
    fake.cdpEvent(tabId, "Network.responseReceived", {
      requestId: id,
      type: "Fetch",
      response: { status, statusText: status === 200 ? "OK" : "Not Found", mimeType: "application/json", headers: { "content-type": "application/json", "set-cookie": "sid=secret" } },
    });
    fake.cdpEvent(tabId, "Network.dataReceived", { requestId: id, dataLength: 120, encodedDataLength: 80 });
    fake.cdpEvent(tabId, "Network.loadingFinished", { requestId: id, timestamp, encodedDataLength: 300 });
  }

  it("lists requests with method, URL, status, type, time and sizes, filtered by URL text and status", async () => {
    const { fake, ok, call, tabId } = await withClaudeTab();
    expect(await ok("devtools.network", { tabId })).toEqual({ requests: [], total: 0, isFresh: true });
    sent(tabId, fake, "1", "https://api.example.com/items?page=1");
    answered(tabId, fake, "1", 200);
    sent(tabId, fake, "2", "https://api.example.com/missing");
    answered(tabId, fake, "2", 404);
    sent(tabId, fake, "3", "https://cdn.example.com/a.js", { type: "Script" });
    fake.cdpEvent(tabId, "Network.loadingFailed", { requestId: "3", timestamp: 100.5, errorText: "net::ERR_BLOCKED_BY_CLIENT", blockedReason: "inspector" });
    sent(tabId, fake, "4", "https://api.example.com/slow");
    await flush();
    const listed = (await ok("devtools.network", { tabId })) as { requests: Record<string, unknown>[]; total: number };
    expect(listed.requests[0]).toEqual({
      requestId: "1",
      method: "GET",
      url: "https://api.example.com/items?page=1",
      type: "Fetch",
      status: 200,
      statusText: "OK",
      mimeType: "application/json",
      start: 1_765_000_000_000,
      duration: 250,
      transferred: 300,
      size: 120,
      done: true,
    });
    expect(listed.requests[2]).toMatchObject({ requestId: "3", failed: "blocked: inspector", done: true, duration: 500 });
    expect(listed.requests[3]).toMatchObject({ requestId: "4", done: false });
    // Headers come only with one request's details.
    expect(listed.requests.some((r) => "requestHeaders" in r)).toBe(false);
    const ids = async (filter: Record<string, unknown>) => ((await ok("devtools.network", { tabId, ...filter })) as { requests: { requestId: string }[] }).requests.map((r) => r.requestId);
    expect(await ids({ url: "API.example.com" })).toEqual(["1", "2", "4"]);
    expect(await ids({ status: "404" })).toEqual(["2"]);
    expect(await ids({ status: "4xx" })).toEqual(["2"]);
    expect(await ids({ status: "failed" })).toEqual(["3"]);
    expect(await ids({ status: "errors" })).toEqual(["2", "3"]);
    expect(await call("devtools.network", { tabId, status: "teapot" })).toMatchObject({ error: { code: "bad-request" } });
    expect(await call("devtools.console", { tabId, level: "loud" })).toMatchObject({ error: { code: "bad-request" } });
  });

  it("gives one request's headers with credentials redacted, and its body from Chrome, cut", async () => {
    const { fake, ok, call, tabId } = await withClaudeTab();
    await ok("devtools.network", { tabId });
    sent(tabId, fake, "1", "https://api.example.com/items");
    answered(tabId, fake, "1", 200);
    await flush();
    fake.commandResults.set("Network.getResponseBody", { body: "z".repeat(BODY_MAX + 10), base64Encoded: false });
    const detail = (await ok("devtools.request", { tabId, requestId: "1" })) as { request: Record<string, unknown>; body: Record<string, unknown> };
    expect(detail.request.requestHeaders).toEqual({
      Accept: "*/*",
      Authorization: "Bearer (redacted by Afar, 11 characters)",
      "X-Api-Key": "(redacted by Afar, 5 characters)",
    });
    expect(detail.request.responseHeaders).toEqual({ "content-type": "application/json", "set-cookie": "(redacted by Afar, 10 characters)" });
    expect(detail.body).toEqual({ text: "z".repeat(BODY_MAX), size: BODY_MAX + 10, isCut: true });
    expect(fake.relayed.at(-1)).toMatchObject({ method: "Network.getResponseBody", params: { requestId: "1" } });
    fake.commandResults.set("Network.getResponseBody", { body: "iVBORw0K", base64Encoded: true });
    expect(((await ok("devtools.request", { tabId, requestId: "1" })) as { body: unknown }).body).toEqual({ binary: true, size: 6 });
    expect(await call("devtools.request", { tabId, requestId: "nope" })).toMatchObject({ error: { code: "not-found" } });
  });

  it("says when Chrome no longer has a body, and gives none for an unfinished request", async () => {
    const { fake, ok, tabId } = await withClaudeTab();
    await ok("devtools.network", { tabId });
    sent(tabId, fake, "1", "https://api.example.com/a");
    answered(tabId, fake, "1", 200);
    sent(tabId, fake, "2", "https://api.example.com/b");
    await flush();
    const send = fake.debugger.sendCommand;
    fake.debugger.sendCommand = async (target, method, params) => {
      if (method === "Network.getResponseBody") throw new Error("No resource with given identifier found");
      return send(target, method, params);
    };
    expect(((await ok("devtools.request", { tabId, requestId: "1" })) as { body: unknown }).body).toEqual({ unavailable: "No resource with given identifier found" });
    expect(((await ok("devtools.request", { tabId, requestId: "2" })) as { body: unknown }).body).toEqual({ unavailable: "the response has not finished loading" });
  });

  it("keeps a redirect's hops apart, stays bounded, and keeps only the new page's requests when the tab loads one", async () => {
    const { fake, ok, call, tabId } = await withClaudeTab();
    await ok("devtools.network", { tabId });
    sent(tabId, fake, "nav", "https://example.com/login", { type: "Document" });
    sent(tabId, fake, "nav", "https://example.com/home", { type: "Document", loaderId: "L2", redirectResponse: { status: 302, headers: {} } });
    await flush();
    expect(((await ok("devtools.network", { tabId })) as { requests: { requestId: string; status?: number }[] }).requests).toMatchObject([
      { requestId: "nav:redirect1", status: 302, done: true },
      { requestId: "nav", url: "https://example.com/home" },
    ]);
    fake.cdpEvent(tabId, "Page.frameNavigated", { frame: { id: "main", loaderId: "L2" } });
    await flush();
    expect(((await ok("devtools.network", { tabId })) as { requests: { requestId: string }[] }).requests.map((r) => r.requestId)).toEqual(["nav"]);
    for (let i = 0; i < ENTRIES_MAX + 5; i += 1) sent(tabId, fake, `r${i}`, `https://example.com/r${i}`, { loaderId: "L2" });
    await flush();
    const kept = (await ok("devtools.network", { tabId, limit: 1_000 })) as { requests: { requestId: string }[]; total: number };
    expect(kept.total).toBe(ENTRIES_MAX);
    expect(kept.requests[0]?.requestId).toBe("r5");
    // A request pushed out of the list is gone from the details too.
    expect(await call("devtools.request", { tabId, requestId: "r0", body: false })).toMatchObject({ error: { code: "not-found" } });
  });
});

describe("header redaction", () => {
  it("hides credential values, keeps an auth scheme, and caps the headers' size", () => {
    expect(redactHeaders({ Cookie: "sid=1; theme=dark", "x-csrf-token": "t", "X-Session-Id": "s", "Content-Length": "10" })).toEqual({
      Cookie: "(redacted by Afar, 17 characters)",
      "x-csrf-token": "(redacted by Afar, 1 characters)",
      "X-Session-Id": "(redacted by Afar, 1 characters)",
      "Content-Length": "10",
    });
    const many = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`x-h${i}`, "v".repeat(50)]));
    const capped = redactHeaders(many) ?? {};
    expect(Object.keys(capped).length).toBeLessThan(100);
    expect(capped["(cut)"]).toBe("more headers left out");
    expect(redactHeaders(undefined)).toBeUndefined();
  });
});
