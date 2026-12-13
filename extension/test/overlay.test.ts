import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stepLabel, TabOverlay } from "../src/background/overlay";
import { INPUT_BINDING, INPUT_WORLD } from "../src/background/user-input";
import { caretBox, chipOffset, covers, GLIDE_MAX_MS, GLIDE_MIN_MS, glideMs, quadBox, quadCentre } from "../src/content/geometry";
import { FakeChrome } from "./fake-chrome";
import { flush, startWorker } from "./harness";

// Claude's cursor and frame (src/content/overlay.ts, src/background/overlay.ts).
// The drawing itself is checked in headless Chromium by test/overlay.e2e.mjs.

describe("geometry", () => {
  it("glides in 250 to 330 ms, longer for a longer way, and not at all with reduced motion", () => {
    const from = { x: 0, y: 0 };
    expect(glideMs(from, from, false)).toBe(GLIDE_MIN_MS);
    expect(glideMs(from, { x: 300, y: 400 }, false)).toBe(292);
    expect(glideMs(from, { x: 5000, y: 5000 }, false)).toBe(GLIDE_MAX_MS);
    expect(glideMs(from, { x: 300, y: 400 }, true)).toBe(0);
  });

  it("puts the chip below and right of the cursor, flipped at the viewport's edges", () => {
    const chip = { width: 120, height: 20 };
    const viewport = { width: 800, height: 600 };
    expect(chipOffset({ x: 100, y: 100 }, chip, viewport)).toEqual({ x: 18, y: 20 });
    expect(chipOffset({ x: 700, y: 100 }, chip, viewport)).toEqual({ x: -134, y: 20 });
    expect(chipOffset({ x: 100, y: 580 }, chip, viewport)).toEqual({ x: 18, y: -32 });
  });

  it("reads CDP quads as bounds and centre, refusing malformed ones", () => {
    const quad = [100, 200, 140, 200, 140, 220, 100, 220];
    expect(quadBox(quad)).toEqual({ x: 100, y: 200, width: 40, height: 20 });
    expect(quadCentre(quad)).toEqual({ x: 120, y: 210 });
    expect(quadBox([1, 2, 3])).toBeUndefined();
    expect(quadCentre([0, 0, 1, 1, 1, NaN, 0, 1])).toBeUndefined();
  });

  it("knows when a point falls on the pill, and where the caret pulses in a field", () => {
    const pill = { x: 500, y: 8, width: 200, height: 30 };
    expect(covers(pill, { x: 600, y: 20 })).toBe(true);
    expect(covers(pill, { x: 600, y: 43 })).toBe(true);
    expect(covers(pill, { x: 600, y: 60 })).toBe(false);
    expect(caretBox({ x: 80, y: 420, width: 300, height: 32 })).toEqual({ x: 92, y: 426.4, width: 2, height: 19.2 });
    expect(caretBox({ x: 0, y: 0, width: 20, height: 100 }).height).toBe(28);
  });
});

describe("labels", () => {
  it("names the step with the verb and the element on one line, cut at 40 characters", () => {
    expect(stepLabel("Click", "Gửi email này")).toBe("Click · Gửi email này");
    expect(stepLabel("Type", "  Chủ\n  đề ")).toBe("Type · Chủ đề");
    expect(stepLabel("Press", undefined)).toBe("Press");
    expect(stepLabel("Click", "   ")).toBe("Click");
    const long = stepLabel("Click", "A very long button label that keeps going and going");
    expect(long).toBe("Click · A very long button label that keeps goi…");
    expect([...long.slice("Click · ".length)]).toHaveLength(40);
    // Characters outside the basic plane are never split in half.
    expect([...stepLabel("Click", "😀".repeat(50)).slice(8)]).toHaveLength(40);
  });
});

describe("TabOverlay", () => {
  async function attached() {
    const fake = new FakeChrome();
    const tab = fake.addTab({ url: "https://example.com/" });
    await fake.api.debugger.attach({ tabId: tab.id }, "1.3");
    fake.commandResults.set("Page.getFrameTree", { frameTree: { frame: { id: "F1" } } });
    fake.commandResults.set("Page.createIsolatedWorld", { executionContextId: 7 });
    fake.commandResults.set("Runtime.evaluate", { result: { value: { waitMs: 280 } } });
    const slept: number[] = [];
    const overlay = new TabOverlay(fake.api, async (ms) => void slept.push(ms), "/*overlay*/");
    return { fake, tabId: tab.id, overlay, slept };
  }

  it("draws in the extension's world of the top frame, then waits out the glide", async () => {
    const { fake, tabId, overlay, slept } = await attached();
    expect(await overlay.cue(tabId, { kind: "click", point: { x: 10, y: 20 }, name: "Send" })).toEqual({ waitMs: 280 });
    expect(fake.commands.map((c) => c.method)).toEqual(["Page.getFrameTree", "Page.createIsolatedWorld", "Runtime.evaluate"]);
    expect(fake.commands[1]?.params).toEqual({ frameId: "F1", worldName: INPUT_WORLD });
    const evaluate = fake.commands[2]?.params as { expression: string; contextId: number; awaitPromise: boolean };
    expect(evaluate.contextId).toBe(7);
    expect(evaluate.expression.startsWith("/*overlay*/")).toBe(true);
    expect(evaluate.expression).toContain('"label":"cursorClick · Send"');
    expect(evaluate.expression).toContain('"point":{"x":10,"y":20}');
    expect(evaluate.expression).not.toContain('"from"');
    expect(slept).toEqual([280]);
    // The next cue starts from where this one ended.
    await overlay.cue(tabId, { kind: "hover", point: { x: 50, y: 60 } });
    expect((fake.commands.at(-1)?.params as { expression: string }).expression).toContain('"from":{"x":10,"y":20}');
  });

  it("finds a node's box and centre, scrolls a field into view, and names it from the accessibility tree", async () => {
    const { fake, tabId, overlay } = await attached();
    fake.commandResults.set("DOM.getBoxModel", { model: { border: [98, 198, 142, 198, 142, 222, 98, 222], content: [100, 200, 140, 200, 140, 220, 100, 220] } });
    fake.commandResults.set("Accessibility.getPartialAXTree", { nodes: [{ backendDOMNodeId: 42, name: { value: "Chủ đề" } }] });
    await overlay.cue(tabId, { kind: "type", backendNodeId: 42 });
    expect(fake.commands.slice(0, 3).map((c) => c.method)).toEqual(["DOM.scrollIntoViewIfNeeded", "DOM.getBoxModel", "Accessibility.getPartialAXTree"]);
    const expression = (fake.commands.at(-1)?.params as { expression: string }).expression;
    expect(expression).toContain('"point":{"x":120,"y":210}');
    expect(expression).toContain('"box":{"x":98,"y":198,"width":44,"height":24}');
    expect(expression).toContain('"label":"cursorType · Chủ đề"');
    expect(expression).toContain('"title":"inUse","stop":"overlayStop"');
  });

  it("never waits longer than a glide, whatever the page answers", async () => {
    const { fake, tabId, overlay, slept } = await attached();
    fake.commandResults.set("Runtime.evaluate", { result: { value: { waitMs: 60_000 } } });
    expect(await overlay.cue(tabId, { kind: "hover", point: { x: 1, y: 1 } })).toEqual({ waitMs: GLIDE_MAX_MS });
    fake.commandResults.set("Runtime.evaluate", { result: { value: "nonsense" } });
    expect(await overlay.cue(tabId, { kind: "hover", point: { x: 1, y: 1 } })).toEqual({ waitMs: 0 });
    expect(slept).toEqual([GLIDE_MAX_MS]);
  });

  it("hides itself for a capture and shows again after, only once it was drawn", async () => {
    const { fake, tabId, overlay } = await attached();
    const order: string[] = [];
    await overlay.hidden(tabId, async () => void order.push("capture"));
    expect(fake.commands).toEqual([]);
    await overlay.cue(tabId, { kind: "hover", point: { x: 1, y: 1 } });
    fake.commands.length = 0;
    await overlay.hidden(tabId, async () => {
      order.push(`capture after ${(fake.commands.at(-1)?.params as { expression: string }).expression}`);
    });
    expect(order).toEqual(["capture", "capture after globalThis.__afarOverlay?.hide()"]);
    expect((fake.commands.at(-1)?.params as { expression: string }).expression).toBe("globalThis.__afarOverlay?.show()");
  });

  it("is taken out of the page once, and only when it was drawn", async () => {
    const { fake, tabId, overlay } = await attached();
    await overlay.remove(tabId);
    expect(fake.commands).toEqual([]);
    await overlay.cue(tabId, { kind: "hover", point: { x: 1, y: 1 } });
    fake.commands.length = 0;
    await overlay.remove(tabId);
    await overlay.remove(tabId);
    expect(fake.commands.filter((c) => c.method === "Runtime.evaluate").map((c) => (c.params as { expression: string }).expression)).toEqual([
      "globalThis.__afarOverlay?.remove()",
    ]);
  });
});

describe("overlay.step and the Stop pill", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const session = { id: "s-1", title: "Write mail" };

  it("checks its params and the tab like any step", async () => {
    const { call, ok, worker } = await startWorker();
    const tabId = (await ok("tabs.open", { url: "https://example.com/", session })).tabId as number;
    expect(await ok("overlay.step", { tabId, kind: "click", x: 1, y: 2, name: "Send" })).toEqual({ waitMs: 0 });
    for (const bad of [{ kind: "drag" }, { kind: "click", x: 1 }, { kind: "click", x: "1", y: 2 }, { kind: "type", backendNodeId: 1.5 }, { kind: "key", name: 3 }]) {
      expect(await call("overlay.step", { tabId, ...bad }), JSON.stringify(bad)).toMatchObject({ error: { code: "bad-request" } });
    }
    worker.state.setTab(tabId, { ...worker.state.tab(tabId), paused: true });
    expect(await call("overlay.step", { tabId, kind: "click", x: 1, y: 2 })).toMatchObject({ error: { code: "not-allowed" } });
  });

  it("a press on the pill is the popup's Stop: every tab let go, the mod told, nothing paused, even right after Claude's input", async () => {
    const { fake, ok, worker, events } = await startWorker();
    const tabId = (await ok("tabs.open", { url: "https://example.com/", session })).tabId as number;
    await ok("cdp.send", { tabId, method: "Input.dispatchMouseEvent", params: { type: "mouseMoved", x: 1, y: 1 } });
    fake.cdpEvent(tabId, "Runtime.bindingCalled", { name: INPUT_BINDING, payload: "stop", executionContextId: 3 });
    await flush();
    expect(events().map((e) => e.event)).toEqual(["stop"]);
    expect(fake.attached.has(tabId)).toBe(false);
    expect(worker.state.tab(tabId)?.paused).toBeUndefined();
  });

  it("the person's own input in the page still pauses Claude there", async () => {
    const { fake, ok, worker, events } = await startWorker();
    const tabId = (await ok("tabs.open", { url: "https://example.com/", session })).tabId as number;
    await ok("cdp.send", { tabId, method: "DOM.getDocument" });
    fake.personInput(tabId);
    await flush();
    expect(events().map((e) => e.event)).toEqual(["userInput"]);
    expect(worker.state.tab(tabId)?.paused).toBe(true);
  });
});
