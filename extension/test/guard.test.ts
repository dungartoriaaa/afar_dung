import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IDLE_DETACH_MS } from "../src/background/debugger";
import { secretPathRefusal } from "../src/background/files";
import { HOLD_MS, QUIET_MS, SCRIPT_HOLD_MS, startsWindow, WINDOW_CAP_MS } from "../src/background/guard";
import { PAGE_EXPRESSIONS } from "../src/expressions";
import { FakeChrome } from "./fake-chrome";
import { advance, flush, startWorker, withCareful } from "./harness";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const session = { id: "s-1", title: "Shop" };
const press = { type: "mousePressed", x: 5, y: 5, button: "left", clickCount: 1 };

async function withClaudeTab(fake = withCareful()) {
  const worker = await startWorker(fake);
  const { tabId } = await worker.ok("tabs.open", { url: "https://shop.example/", session });
  let nextId = 1000;
  /** A call whose answer may wait on the clock (fetch.held waits for the window to close). */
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

/** Chrome pauses a request of the tab at the response stage: it is no longer in flight. */
function answered(fake: FakeChrome, tabId: number, requestId: string, url: string) {
  fake.cdpEvent(tabId, "Fetch.requestPaused", { requestId, request: { url, method: "GET", headers: {} }, resourceType: "XHR", responseStatusCode: 200 });
}

/** Chrome pauses a request of the tab at the request stage. */
function paused(fake: FakeChrome, tabId: number, requestId: string, method: string, url: string, extra: Record<string, unknown> = {}) {
  fake.cdpEvent(tabId, "Fetch.requestPaused", { requestId, request: { url, method, headers: {} }, resourceType: "XHR", ...extra });
}

describe("which steps open the window", () => {
  it("presses, keys, typing, the pointer and page script do; reading does not", () => {
    expect(startsWindow("Input.dispatchMouseEvent", press)).toBe(true);
    expect(startsWindow("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter" })).toBe(true);
    expect(startsWindow("Runtime.evaluate", { expression: "fetch('/x', { method: 'POST' })" })).toBe(true);
    expect(startsWindow("Runtime.callFunctionOn", { functionDeclaration: "function () {}" })).toBe(true);
    expect(startsWindow("DOM.setFileInputFiles", { files: [] })).toBe(true);
    expect(startsWindow("Page.reload", {})).toBe(true);
    expect(startsWindow("Input.insertText", { text: "hi" })).toBe(true);
    expect(startsWindow("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 })).toBe(true);
    expect(startsWindow("Input.dispatchMouseEvent", { type: "mouseWheel", x: 1, y: 1, deltaX: 0, deltaY: 100 })).toBe(true);
    expect(startsWindow("Runtime.evaluate", { expression: PAGE_EXPRESSIONS.pageText, returnByValue: true })).toBe(false);
    for (const method of ["Accessibility.getFullAXTree", "DOM.getBoxModel", "DOM.describeNode", "Page.captureScreenshot", "Page.getFrameTree", "Performance.getMetrics"]) {
      expect(startsWindow(method, {}), method).toBe(false);
    }
  });
});

describe("held requests", () => {
  it("a press turns Fetch on first; a POST in its window is held until the person lets it go, GET and preflights pass", async () => {
    const { fake, ok, waited, tabId } = await withClaudeTab();
    await ok("cdp.send", { tabId, method: "Input.dispatchMouseEvent", params: press });
    const order = fake.commands.filter((c) => c.tabId === tabId).map((c) => c.method);
    expect(order.indexOf("Fetch.enable")).toBeLessThan(order.indexOf("Input.dispatchMouseEvent"));
    paused(fake, tabId, "r1", "POST", "https://shop.example/order");
    paused(fake, tabId, "r2", "GET", "https://shop.example/logo.png");
    paused(fake, tabId, "r3", "OPTIONS", "https://api.example/order", { resourceType: "Preflight" });
    answered(fake, tabId, "r2", "https://shop.example/logo.png");
    answered(fake, tabId, "r3", "https://api.example/order");
    await flush();
    expect(fake.fetchCommands(tabId).filter((c) => c.method === "Fetch.continueRequest").map((c) => (c.params as { requestId: string }).requestId)).toEqual(["r2", "r3", "r2", "r3"]);

    const held = await waited("fetch.held", { tabId }, QUIET_MS + 100);
    expect(held).toMatchObject({ type: "result", result: { held: [{ method: "POST", url: "https://shop.example/order", kind: "request", resourceType: "XHR" }] } });
    const holdId = (held.result as { held: { holdId: string }[] }).held[0]!.holdId;
    expect(await ok("fetch.decide", { holdIds: [holdId], allow: true })).toEqual({ outcomes: { [holdId]: "sent" } });
    expect(fake.fetchCommands(tabId).at(-1)).toEqual({ method: "Fetch.continueRequest", params: { requestId: "r1" } });
    // Window closed and nothing held: Fetch goes off.
    await advance(300);
    expect(fake.fetchCommands(tabId).at(-1)?.method).toBe("Fetch.disable");
    // A pause Chrome sent as Fetch went off is not left waiting.
    paused(fake, tabId, "r9", "POST", "https://shop.example/late");
    await flush();
    expect(fake.fetchCommands(tabId).at(-1)).toEqual({ method: "Fetch.continueRequest", params: { requestId: "r9" } });
  });

  it("beacons and <a ping> POSTs are held like any POST", async () => {
    const { fake, ok, waited, tabId } = await withClaudeTab();
    await ok("cdp.send", { tabId, method: "Input.dispatchMouseEvent", params: press });
    paused(fake, tabId, "b1", "POST", "https://stats.example/collect", { resourceType: "Ping" });
    paused(fake, tabId, "b2", "POST", "https://shop.example/a-ping", { resourceType: "Ping" });
    paused(fake, tabId, "c1", "POST", "https://shop.example/csp", { resourceType: "CSPViolationReport" });
    const held = (await waited("fetch.held", { tabId }, QUIET_MS + 100)).result as { held: { url: string }[] };
    expect(held.held.map((h) => h.url)).toEqual(["https://stats.example/collect", "https://shop.example/a-ping"]);
    expect(fake.fetchCommands(tabId).filter((c) => c.method === "Fetch.continueRequest").map((c) => (c.params as { requestId: string }).requestId)).toEqual(["c1"]);
  });

  it("a refused request is failed, and one after the window closed is not held", async () => {
    const { fake, ok, waited, tabId } = await withClaudeTab();
    await ok("cdp.send", { tabId, method: "Input.dispatchKeyEvent", params: { type: "keyDown", key: "Enter" } });
    paused(fake, tabId, "r1", "PUT", "https://api.example/item/1");
    const held = await waited("fetch.held", { tabId }, QUIET_MS + 10);
    const holdId = (held.result as { held: { holdId: string }[] }).held[0]!.holdId;
    // The page's own request, after the window: it goes on.
    paused(fake, tabId, "r2", "POST", "https://api.example/poll");
    await flush();
    expect(await ok("fetch.decide", { holdIds: [holdId], allow: false })).toEqual({ outcomes: { [holdId]: "blocked" } });
    expect(fake.fetchCommands(tabId).slice(-2)).toEqual([
      { method: "Fetch.continueRequest", params: { requestId: "r2" } },
      { method: "Fetch.failRequest", params: { requestId: "r1", errorReason: "BlockedByClient" } },
    ]);
  });

  it("typing opens the window too: an autosave a moment later is held", async () => {
    const { fake, ok, waited, tabId } = await withClaudeTab();
    await ok("cdp.send", { tabId, method: "Input.insertText", params: { text: "hello" } });
    await advance(2_500);
    paused(fake, tabId, "a1", "POST", "https://shop.example/autosave");
    const held = (await waited("fetch.held", { tabId }, QUIET_MS + 300)).result as { held: { url: string }[] };
    expect(held.held.map((h) => h.url)).toEqual(["https://shop.example/autosave"]);
  });

  it("a request in flight keeps the window open; it closes a quiet time after the last, and at the cap however busy", async () => {
    const { fake, ok, waited, tabId } = await withClaudeTab();
    await ok("cdp.send", { tabId, method: "Input.dispatchMouseEvent", params: press });
    await advance(1_000);
    paused(fake, tabId, "g1", "GET", "https://shop.example/api/check");
    // Slower than the quiet time: still in flight, so the window stays open.
    await advance(QUIET_MS + 1_000);
    answered(fake, tabId, "g1", "https://shop.example/api/check");
    await advance(1_000);
    paused(fake, tabId, "p1", "POST", "https://shop.example/order");
    // A page that keeps loading: the window still closes at the cap.
    for (let i = 0; i < 3; i++) {
      await advance(500);
      paused(fake, tabId, `poll${i}`, "GET", "https://shop.example/poll");
    }
    const held = (await waited("fetch.held", { tabId }, WINDOW_CAP_MS)).result as { held: { url: string }[] };
    expect(held.held.map((h) => h.url)).toEqual(["https://shop.example/order"]);
    paused(fake, tabId, "p2", "POST", "https://shop.example/late");
    await flush();
    expect(fake.fetchCommands(tabId).at(-1)).toEqual({ method: "Fetch.continueRequest", params: { requestId: "p2" } });
  });

  it("after page script the tab stays held a while, or until Claude's next step", async () => {
    const { fake, ok, waited, tabId } = await withClaudeTab();
    await ok("cdp.send", { tabId, method: "Runtime.evaluate", params: { expression: "setTimeout(() => fetch('/x', { method: 'POST' }), 20000)" } });
    // fetch.held answers once the page is quiet; the tab stays held after.
    expect(await waited("fetch.held", { tabId }, QUIET_MS + 300)).toMatchObject({ result: { held: [] } });
    await advance(20_000);
    paused(fake, tabId, "t1", "POST", "https://shop.example/x");
    await flush();
    expect(fake.fetchCommands(tabId).filter((c) => c.method === "Fetch.continueRequest")).toEqual([]);
    expect(await ok("fetch.held", { tabId, waitMs: 0 })).toMatchObject({ held: [{ url: "https://shop.example/x" }] });
    // The next step ends that hold: once its own window closes, a request goes on.
    await ok("cdp.send", { tabId, method: "Input.dispatchKeyEvent", params: { type: "keyDown", key: "Tab" } });
    await advance(QUIET_MS + 300);
    paused(fake, tabId, "t2", "POST", "https://shop.example/y");
    await flush();
    expect(fake.fetchCommands(tabId).at(-1)).toEqual({ method: "Fetch.continueRequest", params: { requestId: "t2" } });
    expect(SCRIPT_HOLD_MS).toBeGreaterThan(20_000);
  });

  it("no answer in time fails the request; a late answer hears it timed out", async () => {
    const { fake, ok, waited, tabId } = await withClaudeTab();
    await ok("cdp.send", { tabId, method: "Input.dispatchMouseEvent", params: press });
    paused(fake, tabId, "r1", "POST", "https://shop.example/pay");
    const holdId = ((await waited("fetch.held", { tabId }, QUIET_MS + 10)).result as { held: { holdId: string }[] }).held[0]!.holdId;
    // Waiting on the person keeps the tab attached past the idle detach.
    await advance(IDLE_DETACH_MS + 1_000);
    expect(fake.attached.has(tabId)).toBe(true);
    await advance(HOLD_MS);
    expect(fake.fetchCommands(tabId)).toContainEqual({ method: "Fetch.failRequest", params: { requestId: "r1", errorReason: "BlockedByClient" } });
    expect(await ok("fetch.decide", { holdIds: [holdId], allow: true })).toEqual({ outcomes: { [holdId]: "timed-out" } });
  });

  it("the person taking the tab fails what is held before detaching", async () => {
    const { fake, ok, waited, tabId } = await withClaudeTab();
    await ok("cdp.send", { tabId, method: "Input.dispatchMouseEvent", params: press });
    paused(fake, tabId, "r1", "DELETE", "https://shop.example/cart/2");
    const holdId = ((await waited("fetch.held", { tabId }, QUIET_MS + 10)).result as { held: { holdId: string }[] }).held[0]!.holdId;
    fake.personInput(tabId);
    await flush();
    expect(fake.attached.has(tabId)).toBe(false);
    expect(fake.fetchCommands(tabId).at(-1)).toEqual({ method: "Fetch.failRequest", params: { requestId: "r1", errorReason: "BlockedByClient" } });
    expect(await ok("fetch.decide", { holdIds: [holdId], allow: true })).toEqual({ outcomes: { [holdId]: "let-go" } });
  });

  it("a download marked by the server and a multipart upload are held, an ordinary page response is not", async () => {
    const { fake, ok, waited, tabId } = await withClaudeTab();
    await ok("cdp.send", { tabId, method: "Input.dispatchMouseEvent", params: press });
    const document = { request: { url: "https://shop.example/invoice", method: "GET", headers: {} }, resourceType: "Document", responseStatusCode: 200 };
    fake.cdpEvent(tabId, "Fetch.requestPaused", { ...document, requestId: "d1", responseHeaders: [{ name: "Content-Disposition", value: "attachment; filename=a.pdf" }] });
    fake.cdpEvent(tabId, "Fetch.requestPaused", { ...document, requestId: "d2", responseHeaders: [{ name: "Content-Type", value: "text/html" }] });
    paused(fake, tabId, "u1", "POST", "https://files.example/up", { request: { url: "https://files.example/up", method: "POST", headers: { "Content-Type": "multipart/form-data; boundary=x" } } });
    const held = (await waited("fetch.held", { tabId }, QUIET_MS + 10)).result as { held: { kind: string; url: string }[] };
    expect(held.held.map((h) => [h.kind, h.url])).toEqual([["download", "https://shop.example/invoice"], ["upload", "https://files.example/up"]]);
    expect(fake.fetchCommands(tabId).filter((c) => c.method === "Fetch.continueRequest")).toEqual([{ method: "Fetch.continueRequest", params: { requestId: "d2" } }]);
  });

  it("a press is refused when Fetch cannot be turned on", async () => {
    const fake = withCareful();
    const { call, tabId } = await withClaudeTab(fake);
    const send = fake.debugger.sendCommand;
    fake.debugger.sendCommand = async (target, method, params) => {
      if (method === "Fetch.enable") throw new Error("Not allowed");
      return send(target, method, params);
    };
    expect(await call("cdp.send", { tabId, method: "Input.dispatchMouseEvent", params: press })).toMatchObject({
      type: "error",
      error: { message: expect.stringContaining("could not hold this page's requests") },
    });
    expect(fake.relayed.map((c) => c.method)).not.toContain("Input.dispatchMouseEvent");
  });

  it("the host can never send Fetch itself", async () => {
    const { call, tabId } = await withClaudeTab();
    expect(await call("cdp.send", { tabId, method: "Fetch.continueRequest", params: { requestId: "r1" } })).toMatchObject({ type: "error", error: { code: "not-allowed" } });
  });
});

describe("frames and workers of the page", () => {
  /** Chrome attaches the page's existing children while answering setAutoAttach, as it does. */
  function withChildren(fake: FakeChrome, children: { sessionId: string; type: string; url: string }[]) {
    const send = fake.debugger.sendCommand;
    fake.debugger.sendCommand = async (target, method, params) => {
      const result = await send(target, method, params);
      if (method === "Target.setAutoAttach" && target.sessionId === undefined && (params as { autoAttach: boolean }).autoAttach) {
        for (const { sessionId, type, url } of children) {
          fake.cdpEvent(target.tabId!, "Target.attachedToTarget", { sessionId, targetInfo: { type, url }, waitingForDebugger: false });
        }
      }
      return result;
    };
  }
  const childCommands = (fake: FakeChrome, sessionId: string) => fake.commands.filter((c) => c.sessionId === sessionId).map((c) => c.method);

  it("a cross-site frame and a service worker get Fetch before the step runs; what they send is held and answered through them", async () => {
    const fake = withCareful();
    withChildren(fake, [
      { sessionId: "frame-1", type: "iframe", url: "https://pay.example/widget" },
      { sessionId: "sw-1", type: "service_worker", url: "https://shop.example/sw.js" },
    ]);
    fake.targets = [{ id: "w1", type: "worker", url: "https://shop.example/sw.js" }];
    const { ok, waited, tabId } = await withClaudeTab(fake);
    await ok("cdp.send", { tabId, method: "Input.dispatchMouseEvent", params: press });
    const order = fake.commands.map((c) => `${c.sessionId ?? "tab"} ${c.method}`);
    expect(order.indexOf("frame-1 Fetch.enable")).toBeLessThan(order.indexOf("tab Input.dispatchMouseEvent"));
    expect(order.indexOf("sw-1 Fetch.enable")).toBeLessThan(order.indexOf("tab Input.dispatchMouseEvent"));
    expect(childCommands(fake, "frame-1")).toEqual(["Fetch.enable", "Target.setAutoAttach", "Runtime.runIfWaitingForDebugger"]);

    fake.cdpEvent(tabId, "Fetch.requestPaused", { requestId: "f1", request: { url: "https://pay.example/charge", method: "POST", headers: {} }, resourceType: "XHR" }, "frame-1");
    fake.cdpEvent(tabId, "Fetch.requestPaused", { requestId: "s1", request: { url: "https://shop.example/passthrough", method: "POST", headers: {} }, resourceType: "Fetch" }, "sw-1");
    const held = (await waited("fetch.held", { tabId }, QUIET_MS + 100)).result as { held: { holdId: string; url: string }[] };
    expect(held.held.map((h) => h.url)).toEqual(["https://pay.example/charge", "https://shop.example/passthrough"]);
    await ok("fetch.decide", { holdIds: [held.held[0]!.holdId], allow: false });
    await ok("fetch.decide", { holdIds: [held.held[1]!.holdId], allow: true });
    expect(fake.commands.filter((c) => c.method === "Fetch.failRequest")).toEqual([
      { tabId, sessionId: "frame-1", method: "Fetch.failRequest", params: { requestId: "f1", errorReason: "BlockedByClient" } },
    ]);
    expect(fake.commands.filter((c) => c.method === "Fetch.continueRequest").at(-1)).toEqual({ tabId, sessionId: "sw-1", method: "Fetch.continueRequest", params: { requestId: "s1" } });

    // Window closed, nothing held: Fetch off everywhere; the children stay followed and get it back with the next step.
    await advance(300);
    expect(childCommands(fake, "frame-1").at(-1)).toBe("Fetch.disable");
    expect(fake.commands.filter((c) => c.sessionId === undefined).at(-1)?.method).toBe("Fetch.disable");
    await ok("cdp.send", { tabId, method: "Input.dispatchMouseEvent", params: press });
    expect(childCommands(fake, "frame-1").at(-1)).toBe("Fetch.enable");
    expect(childCommands(fake, "sw-1").at(-1)).toBe("Fetch.enable");
    expect(fake.commands.filter((c) => c.method === "Target.setAutoAttach" && c.sessionId === undefined)).toHaveLength(1);
  });

  it("a frame started during the window is held before it runs; a dedicated worker is resumed through its frame's Fetch", async () => {
    const { fake, ok, tabId } = await withClaudeTab();
    await ok("cdp.send", { tabId, method: "Input.dispatchMouseEvent", params: press });
    fake.cdpEvent(tabId, "Target.attachedToTarget", { sessionId: "frame-2", targetInfo: { type: "iframe", url: "" }, waitingForDebugger: true });
    fake.cdpEvent(tabId, "Target.attachedToTarget", { sessionId: "worker-1", targetInfo: { type: "worker", url: "blob:https://shop.example/1" }, waitingForDebugger: true });
    await flush();
    expect(childCommands(fake, "frame-2")).toEqual(["Fetch.enable", "Target.setAutoAttach", "Runtime.runIfWaitingForDebugger"]);
    expect(childCommands(fake, "worker-1")).toEqual(["Target.setAutoAttach", "Runtime.runIfWaitingForDebugger"]);
  });

  it("a child whose Fetch cannot be turned on refuses the step, and the next", async () => {
    const fake = withCareful();
    withChildren(fake, [{ sessionId: "sw-1", type: "service_worker", url: "https://shop.example/sw.js" }]);
    const send = fake.debugger.sendCommand;
    fake.debugger.sendCommand = async (target, method, params) => {
      if (method === "Fetch.enable" && target.sessionId === "sw-1") throw new Error("'Fetch.enable' wasn't found");
      return send(target, method, params);
    };
    const { call, tabId } = await withClaudeTab(fake);
    const refused = { type: "error", error: { message: "Afar could not hold the requests of a service worker on this page, so the step did not run" } };
    expect(await call("cdp.send", { tabId, method: "Input.dispatchMouseEvent", params: press })).toMatchObject(refused);
    expect(fake.relayed.map((c) => c.method)).not.toContain("Input.dispatchMouseEvent");
  });

  it("a worker of the page's site that auto-attach does not reach (a shared worker) refuses the step; another site's does not", async () => {
    const fake = withCareful();
    fake.targets = [{ id: "w2", type: "worker", url: "https://other.example/shared.js" }];
    const { call, ok, tabId } = await withClaudeTab(fake);
    await ok("cdp.send", { tabId, method: "Input.dispatchMouseEvent", params: press });
    fake.targets = [{ id: "w1", type: "worker", url: "https://cdn.shop.example/shared.js" }];
    expect(await call("cdp.send", { tabId, method: "Input.dispatchMouseEvent", params: press })).toMatchObject({
      type: "error",
      error: { message: "This page runs a worker (cdn.shop.example/shared.js) whose requests Afar cannot hold, so the step did not run" },
    });
    fake.targets = null;
    expect(await call("cdp.send", { tabId, method: "Input.dispatchMouseEvent", params: press })).toMatchObject({
      type: "error",
      error: { message: expect.stringContaining("could not check this page's workers") },
    });
  });
});

describe("files.attach", () => {
  it("needs file access, a file field and a path outside the secret places", async () => {
    const fake = withCareful();
    const { call, ok, tabId } = await withClaudeTab(fake);
    const attach = (path: string) => call("files.attach", { tabId, backendNodeId: 7, path, sessionId: "s-1" });
    expect(await attach("C:\\work\\shop\\photo.png")).toMatchObject({ error: { code: "no-file-access" } });
    fake.fileAccess = true;
    expect(await attach("C:\\Users\\someone\\.ssh\\id_ed25519")).toMatchObject({ error: { code: "not-allowed" } });
    expect(await attach("relative\\photo.png")).toMatchObject({ error: { code: "not-allowed" } });
    fake.commandResults.set("DOM.describeNode", { node: { nodeName: "INPUT", attributes: ["type", "text"] } });
    expect(await attach("C:\\work\\shop\\photo.png")).toMatchObject({ error: { code: "not-allowed", message: expect.stringContaining("not a file field") } });
    fake.commandResults.set("DOM.describeNode", { node: { nodeName: "INPUT", attributes: ["type", "file"] } });
    expect(await ok("files.attach", { tabId, backendNodeId: 7, path: "C:\\work\\shop\\photo.png", sessionId: "s-1" })).toEqual({});
    expect(fake.relayed.at(-1)).toEqual({ tabId, method: "DOM.setFileInputFiles", params: { files: ["C:\\work\\shop\\photo.png"], backendNodeId: 7 } });
    // Setting the files may start the page's own upload: that opens a window too.
    expect(fake.fetchCommands(tabId).map((c) => c.method)).toContain("Fetch.enable");
  });

  it("refuses keys, sign-ins, browser data and Afar's own files", () => {
    for (const path of ["C:\\proj\\.env", "/home/me/proj/.env.local", "/home/me/.ssh/config", "C:\\keys\\server.pem", "/tmp/id_rsa",
      "C:\\Users\\me\\AppData\\Local\\Google\\Chrome\\User Data\\Default\\Cookies", "/home/me/.aws/credentials",
      "C:\\Users\\me\\AppData\\Local\\Afar\\chrome\\abc.json", "C:\\proj\\..\\Users\\me\\notes.txt",
      // Names Windows opens as a secret file: short 8.3 names, trailing dots and spaces, data streams, any case.
      "C:\\Users\\me\\KUBE~1\\config", "C:\\proj\\ENV~1", "C:\\proj\\id_rsa.", "C:\\proj\\id_rsa ", "C:\\Users\\me\\.kube.\\config",
      "C:\\Users\\me\\.KUBE \\config", "C:\\proj\\.env::$DATA", "C:\\proj\\id_rsa::$DATA", "C:\\proj\\.ENV", "C:\\proj\\.. \\x.txt"]) {
      expect(secretPathRefusal(path), path).not.toBeNull();
    }
    for (const path of ["C:\\work\\shop\\photo.png", "/home/me/report.pdf", "/home/me/env/notes.txt", "C:\\work\\.\\v1.2.png"]) expect(secretPathRefusal(path), path).toBeNull();
  });
});
