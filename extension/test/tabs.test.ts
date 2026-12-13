import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { groupTitle, pickColor } from "../src/background/groups";
import { NAVIGATE_TIMEOUT_MS } from "../src/background/methods";
import { IN_USE_MS } from "../src/background/tab-use";
import { INPUT_BINDING, STOP_PAYLOAD } from "../src/background/user-input";
import { FakeChrome } from "./fake-chrome";
import { advance, flush, startWorker } from "./harness";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const fixCheckout = { id: "s-1", title: "Fix checkout" };
const pricing = { id: "s-2", title: "Pricing check" };

describe("tabs.open", () => {
  it("opens a background tab in a new group named after the session", async () => {
    const { fake, ok } = await startWorker();
    const { tabId } = await ok("tabs.open", { url: "https://example.com/", session: fixCheckout });
    const tab = fake.tabMap.get(tabId as number);
    expect(tab).toMatchObject({ url: "https://example.com/", active: false });
    const group = fake.groupMap.get(tab?.groupId ?? -1);
    expect(group).toMatchObject({ title: "Claude · Fix checkout", color: "blue" });
  });

  it("puts a session's next tab in the same group and gives another session its own colour", async () => {
    const { fake, ok } = await startWorker();
    const a = await ok("tabs.open", { url: "https://example.com/a", session: fixCheckout });
    const b = await ok("tabs.open", { url: "https://example.com/b", session: fixCheckout });
    const c = await ok("tabs.open", { url: "https://example.com/c", session: pricing });
    const groupOf = (r: Record<string, unknown>) => fake.tabMap.get(r.tabId as number)?.groupId;
    expect(groupOf(a)).toBe(groupOf(b));
    expect(groupOf(c)).not.toBe(groupOf(a));
    expect(fake.groupMap.get(groupOf(c) ?? -1)).toMatchObject({ title: "Claude · Pricing check", color: "purple" });
  });

  it("makes a new group when the old one is gone, keeping the session's colour", async () => {
    const { fake, ok } = await startWorker();
    const first = await ok("tabs.open", { url: "https://example.com/a", session: fixCheckout });
    fake.closeTab(first.tabId as number);
    await flush();
    const second = await ok("tabs.open", { url: "https://example.com/b", session: fixCheckout });
    const group = fake.groupMap.get(fake.tabMap.get(second.tabId as number)?.groupId ?? -1);
    expect(group).toMatchObject({ title: "Claude · Fix checkout", color: "blue" });
  });

  it("renames the group when the session title changes", async () => {
    const { fake, ok } = await startWorker();
    const { tabId } = await ok("tabs.open", { url: "https://example.com/", session: fixCheckout });
    await ok("tabs.open", { url: "https://example.com/2", session: { id: "s-1", title: "Fix checkout tax" } });
    expect(fake.groupMap.get(fake.tabMap.get(tabId as number)?.groupId ?? -1)?.title).toBe("Claude · Fix checkout tax");
  });

  it("refuses URLs other than http and https, and a missing session", async () => {
    const { fake, call } = await startWorker();
    for (const url of ["file:///C:/notes.txt", "chrome://settings", "javascript:alert(1)"]) {
      expect(await call("tabs.open", { url, session: fixCheckout })).toMatchObject({ type: "error", error: { code: "not-allowed" } });
    }
    expect(await call("tabs.open", { url: "https://example.com/" })).toMatchObject({ type: "error", error: { code: "bad-request" } });
    expect(fake.tabMap.size).toBe(0);
  });
});

describe("group naming", () => {
  it("prefixes the title and shortens a long one", () => {
    expect(groupTitle("  Fix checkout ")).toBe("Claude · Fix checkout");
    expect(groupTitle("")).toBe("Claude");
    expect(groupTitle("x".repeat(80))).toHaveLength("Claude · ".length + 60);
  });

  it("picks the first free colour, then a stable one per session", () => {
    expect(pickColor(new Set(["blue"]), "s")).toBe("purple");
    const all = new Set(["blue", "purple", "cyan", "green", "orange", "pink", "red", "yellow"] as const);
    expect(pickColor(all, "s-9")).toBe(pickColor(all, "s-9"));
  });
});

describe("tabs.list", () => {
  it("lists every tab with its flags and leaves out URLs of non-web pages", async () => {
    const { fake, ok } = await startWorker();
    const mine = fake.addTab({ url: "https://mail.example.com/", title: "Mail", active: true });
    const settings = fake.addTab({ url: "chrome://settings/", title: "Settings" });
    const { tabId } = await ok("tabs.open", { url: "https://example.com/", session: fixCheckout });
    const { tabs } = (await ok("tabs.list", {})) as { tabs: Record<string, unknown>[] };
    const byId = new Map(tabs.map((t) => [t.tabId, t]));
    expect(byId.get(mine.id)).toMatchObject({ url: "https://mail.example.com/", title: "Mail", active: true, inGroup: false, handedOver: false, openedByClaude: false });
    expect(byId.get(settings.id)).not.toHaveProperty("url");
    expect(byId.get(settings.id)).toMatchObject({ title: "Settings" });
    expect(byId.get(tabId)).toMatchObject({ inGroup: true, openedByClaude: true, handedOver: false });
  });
});

describe("tabs.navigate", () => {
  it("answers once the tab has loaded the new URL", async () => {
    const { fake, ok } = await startWorker();
    const { tabId } = await ok("tabs.open", { url: "https://example.com/", session: fixCheckout });
    expect(await ok("tabs.navigate", { tabId, url: "https://example.com/next" })).toEqual({});
    expect(fake.tabMap.get(tabId as number)?.url).toBe("https://example.com/next");
  });

  it("gives up waiting after 20 s", async () => {
    const { fake, ok } = await startWorker();
    const { tabId } = await ok("tabs.open", { url: "https://example.com/", session: fixCheckout });
    fake.loadsComplete = false;
    fake.port.fromHost({ type: "call", id: 99, method: "tabs.navigate", params: { tabId, url: "https://example.com/slow" } });
    await advance(NAVIGATE_TIMEOUT_MS - 1);
    expect(fake.port.posted.some((m) => (m as { id?: number }).id === 99)).toBe(false);
    await advance(1);
    expect(fake.port.posted.find((m) => (m as { id?: number }).id === 99)).toMatchObject({ type: "result", result: {} });
  });

  it("navigates the person's own web tab where it is, and refuses their other pages and non-web URLs", async () => {
    const { fake, ok, call } = await startWorker();
    const mine = fake.addTab({ url: "https://news.example.com/" });
    expect(await ok("tabs.navigate", { tabId: mine.id, url: "https://example.com/", sessionId: "s-1" })).toEqual({});
    expect(fake.tabMap.get(mine.id)).toMatchObject({ url: "https://example.com/", groupId: -1 });
    const settings = fake.addTab({ url: "chrome://settings/" });
    expect(await call("tabs.navigate", { tabId: settings.id, url: "https://example.com/" })).toMatchObject({ error: { code: "not-allowed" } });
    expect(fake.tabMap.get(settings.id)?.url).toBe("chrome://settings/");
    expect(await call("tabs.navigate", { tabId: mine.id, url: "https://example.com/", sessionId: 7 })).toMatchObject({ error: { code: "bad-request" } });
    const { tabId } = await ok("tabs.open", { url: "https://example.com/", session: fixCheckout });
    expect(await call("tabs.navigate", { tabId, url: "file:///C:/" })).toMatchObject({ error: { code: "not-allowed" } });
    expect(await call("tabs.navigate", { tabId: 12345, url: "https://example.com/" })).toMatchObject({ error: { code: "not-found" } });
    expect(await call("tabs.navigate", { tabId: "1", url: "https://example.com/" })).toMatchObject({ error: { code: "bad-request" } });
  });
});

describe("tabs.close", () => {
  it("closes Claude's tabs and the person's alike, detaching first, but never one the person is using", async () => {
    const { fake, ok, call, worker } = await startWorker();
    const { tabId } = await ok("tabs.open", { url: "https://example.com/", session: fixCheckout });
    await ok("cdp.send", { tabId, method: "DOM.enable" });
    expect(await ok("tabs.close", { tabId })).toEqual({});
    expect(fake.tabMap.has(tabId as number)).toBe(false);
    expect(fake.attached.has(tabId as number)).toBe(false);
    // The person's own tab: the mod's skill closes one only when they ask.
    const mine = fake.addTab({ url: "https://mail.example.com/" });
    expect(await ok("tabs.close", { tabId: mine.id })).toEqual({});
    expect(fake.tabMap.has(mine.id)).toBe(false);
    const used = fake.addTab({ url: "https://docs.example.com/" });
    worker.state.setTab(used.id, { paused: true });
    expect(await call("tabs.close", { tabId: used.id })).toMatchObject({ error: { code: "not-allowed" } });
    expect(fake.tabMap.has(used.id)).toBe(true);
    expect(await call("tabs.close", { tabId: 9_999 })).toMatchObject({ error: { code: "not-found" } });
  });
});

describe("tabs.focus and opening in front", () => {
  it("brings a tab and its window to the front", async () => {
    const { fake, ok, call } = await startWorker();
    const first = fake.addTab({ url: "https://mail.example.com/", windowId: 3 });
    const second = fake.addTab({ url: "https://docs.example.com/", windowId: 3 });
    expect(await ok("tabs.focus", { tabId: first.id })).toEqual({});
    expect(fake.tabMap.get(first.id)?.active).toBe(true);
    expect(fake.tabMap.get(second.id)?.active).toBe(false);
    expect(fake.focusedWindows).toEqual([3]);
    expect(await call("tabs.focus", { tabId: 9_999 })).toMatchObject({ error: { code: "not-found" } });
  });

  it("opens in the background by default, and in front with background false", async () => {
    const { fake, ok, call } = await startWorker();
    const behind = await ok("tabs.open", { url: "https://example.com/a", session: fixCheckout });
    expect(fake.tabMap.get(behind.tabId as number)?.active).toBe(false);
    expect(fake.focusedWindows).toEqual([]);
    const shown = await ok("tabs.open", { url: "https://example.com/b", session: fixCheckout, background: false });
    expect(fake.tabMap.get(shown.tabId as number)?.active).toBe(true);
    expect(fake.focusedWindows).toEqual([fake.tabMap.get(shown.tabId as number)?.windowId]);
    expect(await call("tabs.open", { url: "https://example.com/c", session: fixCheckout, background: "no" })).toMatchObject({ error: { code: "bad-request" } });
  });
});

describe("a tab the person used in the last 10 seconds", () => {
  const inUse = { type: "error", error: { code: "not-allowed", message: expect.stringMatching(/in the last 10 seconds/) } };

  it("is not closed: the tab they switched to and the one they left, until 10 s have passed", async () => {
    const fake = new FakeChrome();
    const reading = fake.addTab({ url: "https://news.example.com/", active: true });
    const next = fake.addTab({ url: "https://mail.example.com/" });
    const { ok, call } = await startWorker(fake);
    fake.personActivates(next.id);
    expect(await call("tabs.close", { tabId: next.id })).toMatchObject(inUse);
    expect(await call("tabs.close", { tabId: reading.id })).toMatchObject(inUse);
    expect(fake.tabMap.has(next.id) && fake.tabMap.has(reading.id)).toBe(true);
    await advance(IN_USE_MS);
    expect(await ok("tabs.close", { tabId: reading.id })).toEqual({});
    expect(fake.tabMap.has(reading.id)).toBe(false);
  });

  it("is not closed after they pressed Stop in it, nor when the turn ends while they look at Claude's tab", async () => {
    const { fake, ok, call } = await startWorker();
    const { tabId } = (await ok("tabs.open", { url: "https://example.com/", session: fixCheckout })) as { tabId: number };
    await ok("cdp.send", { tabId, method: "DOM.enable" });
    fake.debugger.onEvent.fire({ tabId }, "Runtime.bindingCalled", { name: INPUT_BINDING, payload: STOP_PAYLOAD });
    await flush();
    expect(await call("tabs.close", { tabId })).toMatchObject(inUse);

    const watched = (await ok("tabs.open", { url: "https://example.com/b", session: fixCheckout })) as { tabId: number };
    fake.personActivates(watched.tabId);
    await ok("session.end", { sessionId: fixCheckout.id, keep: [] });
    expect(fake.tabMap.has(watched.tabId)).toBe(true);
    await advance(IN_USE_MS);
    await ok("session.end", { sessionId: fixCheckout.id, keep: [] });
    expect(fake.tabMap.has(watched.tabId)).toBe(false);
  });

  it("is not covered by tabs.focus, in the target's window or in the window they are in, until 10 s have passed", async () => {
    const fake = new FakeChrome();
    const typing = fake.addTab({ url: "https://docs.example.com/", active: true, windowId: 1 });
    const behind = fake.addTab({ url: "https://news.example.com/", windowId: 1 });
    const elsewhere = fake.addTab({ url: "https://example.com/", windowId: 3 });
    const { ok, call } = await startWorker(fake);
    fake.personFocuses(3);
    fake.personFocuses(1);
    // The front tab of the target's own window.
    expect(await call("tabs.focus", { tabId: behind.id })).toMatchObject({ error: { code: "not-allowed", message: expect.stringContaining(`tab ${typing.id} in the last 10 seconds`) } });
    expect(fake.tabMap.get(behind.id)?.active).toBe(false);
    await advance(IN_USE_MS);
    // The front tab of the window the person is in, which another window would cover.
    fake.personActivates(behind.id);
    expect(await call("tabs.focus", { tabId: elsewhere.id })).toMatchObject({ error: { message: expect.stringContaining("keystrokes would land in Claude's tab") } });
    expect(fake.focusedWindows).toEqual([]);
    await advance(IN_USE_MS);
    expect(await ok("tabs.focus", { tabId: elsewhere.id })).toEqual({});
    expect(fake.focusedWindows).toEqual([3]);
  });

  it("is not covered by Page.bringToFront either, which is tabs.focus by another name", async () => {
    const fake = new FakeChrome();
    const typing = fake.addTab({ url: "https://docs.example.com/", active: true });
    const { ok, call } = await startWorker(fake);
    const { tabId } = (await ok("tabs.open", { url: "https://example.com/", session: fixCheckout })) as { tabId: number };
    fake.personFocuses(-1);
    fake.personFocuses(1);
    expect(await call("cdp.send", { tabId, method: "Page.bringToFront", params: {} })).toMatchObject({ error: { message: expect.stringContaining(`tab ${typing.id} in the last 10 seconds`) } });
    expect(fake.relayed.map((c) => c.method)).not.toContain("Page.bringToFront");
    await advance(IN_USE_MS);
    expect(await ok("cdp.send", { tabId, method: "Page.bringToFront", params: {} })).toEqual({});
  });

  it("lets Claude focus and close its own tab right after it opened it in front or focused it", async () => {
    const fake = new FakeChrome();
    fake.addTab({ url: "https://news.example.com/", active: true });
    const { ok } = await startWorker(fake);
    const { tabId } = (await ok("tabs.open", { url: "https://example.com/", session: fixCheckout, background: false })) as { tabId: number };
    expect(await ok("tabs.focus", { tabId })).toEqual({});
    const other = (await ok("tabs.open", { url: "https://example.com/b", session: fixCheckout })) as { tabId: number };
    expect(await ok("tabs.focus", { tabId: other.tabId })).toEqual({});
    expect(await ok("tabs.focus", { tabId })).toEqual({});
    expect(await ok("tabs.close", { tabId })).toEqual({});
  });
});
