import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PopupState } from "../src/messages";
import { FakeChrome } from "./fake-chrome";
import { advance, flush, startWorker } from "./harness";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const fixCheckout = { id: "s-1", title: "Fix checkout" };
const pricing = { id: "s-2", title: "Pricing check" };

/** Asks the worker as the popup would, letting the connection settle first. */
async function popup(worker: Awaited<ReturnType<typeof startWorker>>, request: unknown): Promise<PopupState> {
  const answer = worker.fake.message(request);
  await advance(300);
  return (await answer) as PopupState;
}

describe("Let Claude use this tab", () => {
  it("hands the tab to the only session, moves it into the session's group and tells the host", async () => {
    const worker = await startWorker();
    const { fake, ok, events } = worker;
    await ok("tabs.open", { url: "https://example.com/", session: fixCheckout });
    const mine = fake.addTab({ url: "https://shop.example.com/cart", active: true });
    const state = await popup(worker, { kind: "handover", tabId: mine.id });
    expect(state.tab).toEqual({ tabId: mine.id, web: true, handedOver: true, borrowed: false, controlled: true, paused: false });
    expect(fake.groupMap.get(fake.tabMap.get(mine.id)?.groupId ?? -1)?.title).toBe("Claude · Fix checkout");
    expect(events()).toContainEqual({ type: "event", event: "handover", data: { tabId: mine.id, sessionId: "s-1" } });
    expect(await ok("cdp.send", { tabId: mine.id, method: "DOM.getDocument" })).toEqual({});
  });

  it("uses the session the person picked when several share the profile", async () => {
    const worker = await startWorker();
    const { fake, ok, events } = worker;
    await ok("tabs.open", { url: "https://example.com/a", session: fixCheckout });
    await ok("tabs.open", { url: "https://example.com/b", session: pricing });
    const mine = fake.addTab({ url: "https://shop.example.com/" });
    await popup(worker, { kind: "handover", tabId: mine.id, sessionId: "s-2" });
    expect(fake.groupMap.get(fake.tabMap.get(mine.id)?.groupId ?? -1)?.title).toBe("Claude · Pricing check");
    expect(events()).toContainEqual({ type: "event", event: "handover", data: { tabId: mine.id, sessionId: "s-2" } });
  });

  it("marks the tab handed over without a group when no session has one yet", async () => {
    const worker = await startWorker();
    const mine = worker.fake.addTab({ url: "https://shop.example.com/" });
    const state = await popup(worker, { kind: "handover", tabId: mine.id });
    expect(state.tab?.handedOver).toBe(true);
    expect(worker.fake.tabMap.get(mine.id)?.groupId).toBe(-1);
    expect(worker.events()).toContainEqual({ type: "event", event: "handover", data: { tabId: mine.id } });
  });

  it("does not hand over pages that are not on the web", async () => {
    const worker = await startWorker();
    const settings = worker.fake.addTab({ url: "chrome://settings/" });
    const state = await popup(worker, { kind: "handover", tabId: settings.id });
    expect(state.tab).toMatchObject({ web: false, handedOver: false });
    expect(worker.events()).toEqual([]);
  });

  it("listens only to this extension's own pages", async () => {
    const worker = await startWorker();
    const mine = worker.fake.addTab({ url: "https://shop.example.com/" });
    const fromElsewhere = await worker.fake.message({ kind: "handover", tabId: mine.id }, { id: "another-extension" });
    const fromATab = await worker.fake.message({ kind: "handover", tabId: mine.id }, { id: worker.fake.runtime.id, tab: { ...mine } });
    const malformed = await worker.fake.message({ kind: "handover", tabId: "1" });
    expect([fromElsewhere, fromATab, malformed]).toEqual(["no answer", "no answer", "no answer"]);
    await flush();
    expect(worker.events()).toEqual([]);
  });
});

describe("Stop", () => {
  it("detaches every tab at once and tells the host", async () => {
    const worker = await startWorker();
    const { fake, ok, events } = worker;
    const a = await ok("tabs.open", { url: "https://example.com/a", session: fixCheckout });
    const b = await ok("tabs.open", { url: "https://example.com/b", session: pricing });
    await ok("cdp.send", { tabId: a.tabId, method: "DOM.enable" });
    await ok("cdp.send", { tabId: b.tabId, method: "DOM.enable" });
    await popup(worker, { kind: "stop" });
    expect(fake.attached.size).toBe(0);
    expect(fake.badge).toBe("");
    expect(events()).toContainEqual({ type: "event", event: "stop", data: {} });
  });
});

describe("popup state", () => {
  it("shows the connection and the profile's session groups with their tab counts", async () => {
    const worker = await startWorker();
    await worker.ok("tabs.open", { url: "https://example.com/a", session: fixCheckout });
    await worker.ok("tabs.open", { url: "https://example.com/b", session: fixCheckout });
    const state = await popup(worker, { kind: "state" });
    expect(state).toEqual({ connected: true, sessions: [{ id: "s-1", title: "Fix checkout", color: "blue", tabs: 2 }], borrowed: 0, fullDevtools: true, careful: { on: false, sites: [], actions: [] } });
  });

  it("says not connected while the host is missing, and connects at once when the popup opens after the fix", async () => {
    const fake = new FakeChrome();
    fake.hostMissing = true;
    const worker = await startWorker(fake);
    expect((await popup(worker, { kind: "state" })).connected).toBe(false);
    // The person ran /afar chrome connect: opening the popup tries again without waiting out the backoff.
    fake.hostMissing = false;
    const before = fake.ports.length;
    expect((await popup(worker, { kind: "state" })).connected).toBe(true);
    expect(fake.ports).toHaveLength(before + 1);
    expect((await popup(worker, { kind: "state" })).connected).toBe(true);
    expect(fake.ports).toHaveLength(before + 1);
  });
});

describe("the person's own tabs Claude uses", () => {
  it("shows the tab as Claude's in the popup and counts it, without a group", async () => {
    const worker = await startWorker();
    const mine = worker.fake.addTab({ url: "https://mail.example.com/", active: true });
    await worker.ok("cdp.send", { tabId: mine.id, method: "DOM.enable", sessionId: "s-1" });
    const state = await popup(worker, { kind: "state", tabId: mine.id });
    expect(state.tab).toEqual({ tabId: mine.id, web: true, handedOver: false, borrowed: true, controlled: true, paused: false });
    expect(state.borrowed).toBe(1);
    expect(state.sessions).toEqual([]);
  });

  it("Stop detaches it too", async () => {
    const worker = await startWorker();
    const mine = worker.fake.addTab({ url: "https://mail.example.com/" });
    await worker.ok("cdp.send", { tabId: mine.id, method: "DOM.enable", sessionId: "s-1" });
    await popup(worker, { kind: "stop" });
    expect(worker.fake.attached.size).toBe(0);
  });

  it("pauses Claude there when the person clicks, until they hand it back from the popup", async () => {
    const worker = await startWorker();
    const { fake, ok, call, events } = worker;
    const mine = fake.addTab({ url: "https://mail.example.com/" });
    await ok("cdp.send", { tabId: mine.id, method: "DOM.enable", sessionId: "s-1" });
    await advance(1_000);
    fake.personInput(mine.id);
    await flush();
    expect(events()).toContainEqual({ type: "event", event: "userInput", data: { tabId: mine.id } });
    expect(await call("cdp.send", { tabId: mine.id, method: "DOM.getDocument", sessionId: "s-1" })).toMatchObject({ error: { code: "not-allowed" } });
    expect((await popup(worker, { kind: "state", tabId: mine.id })).tab).toMatchObject({ paused: true, borrowed: true });
    await popup(worker, { kind: "handover", tabId: mine.id });
    expect(events()).toContainEqual({ type: "event", event: "handover", data: { tabId: mine.id, sessionId: "s-1" } });
    expect(await ok("cdp.send", { tabId: mine.id, method: "DOM.getDocument", sessionId: "s-1" })).toEqual({});
    expect(fake.tabMap.get(mine.id)?.groupId).toBe(-1);
  });

  it("is detached and left as it was at the session's end, never closed or moved; another session's end leaves it attached", async () => {
    const worker = await startWorker();
    const { fake, ok } = worker;
    const mine = fake.addTab({ url: "https://mail.example.com/" });
    const ownGroup = fake.addGroup([mine.id]);
    const theirs = fake.addTab({ url: "https://news.example.com/" });
    await ok("tabs.open", { url: "https://example.com/", session: fixCheckout });
    await ok("cdp.send", { tabId: mine.id, method: "DOM.enable", sessionId: "s-1" });
    await ok("cdp.send", { tabId: theirs.id, method: "DOM.enable", sessionId: "s-2" });

    await ok("session.end", { sessionId: "s-1", keep: [] });

    expect(fake.tabMap.get(mine.id)).toMatchObject({ url: "https://mail.example.com/", groupId: ownGroup });
    expect(fake.attached.has(mine.id)).toBe(false);
    expect(worker.worker.state.tab(mine.id)).toBeUndefined();
    expect(fake.attached.has(theirs.id)).toBe(true);
    expect((await popup(worker, { kind: "state" })).borrowed).toBe(1);
    // Still open: only Claude's call to close it would close it.
    expect(fake.tabMap.has(theirs.id)).toBe(true);
  });

  it("from a mod that names no session, any session's end lets it go", async () => {
    const worker = await startWorker();
    const mine = worker.fake.addTab({ url: "https://mail.example.com/" });
    await worker.ok("cdp.send", { tabId: mine.id, method: "DOM.enable" });
    await worker.ok("session.end", { sessionId: "s-9", keep: [] });
    expect(worker.fake.attached.size).toBe(0);
    expect(worker.worker.state.tab(mine.id)).toBeUndefined();
  });
});

describe("session.end", () => {
  it("detaches, closes Claude's tabs except kept ones, and gives handed-over tabs back", async () => {
    const worker = await startWorker();
    const { fake, ok } = worker;
    const closing = await ok("tabs.open", { url: "https://example.com/a", session: fixCheckout });
    const kept = await ok("tabs.open", { url: "https://example.com/b", session: fixCheckout });
    const other = await ok("tabs.open", { url: "https://example.com/c", session: pricing });
    const mine = fake.addTab({ url: "https://shop.example.com/" });
    const ownGroup = fake.addGroup([mine.id, fake.addTab({ url: "https://news.example.com/" }).id]);
    await popup(worker, { kind: "handover", tabId: mine.id, sessionId: "s-1" });
    await ok("cdp.send", { tabId: mine.id, method: "DOM.enable" });
    await ok("cdp.send", { tabId: kept.tabId, method: "DOM.enable" });
    await ok("cdp.send", { tabId: other.tabId, method: "DOM.enable" });

    expect(await ok("session.end", { sessionId: "s-1", keep: [kept.tabId] })).toEqual({});

    expect(fake.tabMap.has(closing.tabId as number)).toBe(false);
    expect(fake.tabMap.has(kept.tabId as number)).toBe(true);
    expect(fake.tabMap.get(mine.id)?.groupId).toBe(ownGroup);
    expect([...fake.attached]).toEqual([other.tabId]);
    const { tabs } = (await ok("tabs.list", {})) as { tabs: { tabId: number; handedOver: boolean; openedByClaude: boolean }[] };
    expect(tabs.find((t) => t.tabId === mine.id)).toMatchObject({ handedOver: false });
    expect(tabs.find((t) => t.tabId === kept.tabId)).toMatchObject({ openedByClaude: true });
    // The handed-over tab is the person's again: using it now only marks it, where it is.
    await ok("cdp.send", { tabId: mine.id, method: "DOM.enable", sessionId: "s-1" });
    expect(worker.worker.state.tab(mine.id)).toEqual({ borrowed: true, sessionId: "s-1" });
    expect(fake.tabMap.get(mine.id)?.groupId).toBe(ownGroup);
  });

  it("takes a handed-over tab out of Claude's group when it had no group before", async () => {
    const worker = await startWorker();
    const { fake, ok } = worker;
    await ok("tabs.open", { url: "https://example.com/a", session: fixCheckout });
    const mine = fake.addTab({ url: "https://shop.example.com/" });
    await popup(worker, { kind: "handover", tabId: mine.id });
    await ok("session.end", { sessionId: "s-1", keep: [] });
    expect(fake.tabMap.get(mine.id)?.groupId).toBe(-1);
    expect(fake.tabMap.has(mine.id)).toBe(true);
  });

  it("needs a session id", async () => {
    const worker = await startWorker();
    expect(await worker.call("session.end", { keep: [] })).toMatchObject({ error: { code: "bad-request" } });
  });
});

describe("handing a paused tab back", () => {
  it("lets Claude carry on in the tab after the person hands it back", async () => {
    const worker = await startWorker();
    const { fake, ok, events } = worker;
    const { tabId } = await ok("tabs.open", { url: "https://example.com/", session: fixCheckout });
    await ok("cdp.send", { tabId, method: "DOM.enable" });
    await advance(1_000);
    fake.personInput(tabId as number);
    await flush();
    const paused = await popup(worker, { kind: "state", tabId });
    expect(paused.tab).toMatchObject({ paused: true, controlled: true });
    const resumed = await popup(worker, { kind: "handover", tabId });
    expect(resumed.tab).toMatchObject({ paused: false, handedOver: false });
    expect(events()).toContainEqual({ type: "event", event: "handover", data: { tabId, sessionId: "s-1" } });
    expect(await ok("cdp.send", { tabId, method: "DOM.getDocument" })).toEqual({});
  });

  it("gives a paused tab Claude opened to the person at the end of the turn instead of closing it", async () => {
    const worker = await startWorker();
    const { fake, ok } = worker;
    const { tabId } = await ok("tabs.open", { url: "https://example.com/", session: fixCheckout });
    await ok("cdp.send", { tabId, method: "DOM.enable" });
    await advance(1_000);
    fake.personInput(tabId as number);
    await flush();
    await ok("session.end", { sessionId: "s-1", keep: [] });
    expect(fake.tabMap.get(tabId as number)).toMatchObject({ groupId: -1 });
    const { tabs } = (await ok("tabs.list", {})) as { tabs: { tabId: number; openedByClaude: boolean }[] };
    expect(tabs.find((t) => t.tabId === tabId)).toMatchObject({ openedByClaude: false });
  });
});
