import { createRoot } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { threadScroll, type RowLocator } from "./thread-scroll";

/** A scroller as the browser keeps one: its position stays within its content. */
class FakeList {
  scrollHeight = 0;
  clientHeight = 600;
  private top = 0;
  get scrollTop() {
    return this.top;
  }
  set scrollTop(value: number) {
    this.top = Math.max(0, Math.min(value, this.scrollHeight - this.clientHeight));
  }
  addEventListener() {}
  removeEventListener() {}
  getBoundingClientRect() {
    return { top: 0, bottom: this.clientHeight } as DOMRect;
  }
}

let layout: (() => void) | undefined;
const frames: (() => void)[] = [];
const globals = globalThis as unknown as Record<string, unknown>;

beforeEach(() => {
  layout = undefined;
  frames.length = 0;
  // The layout's ResizeObserver, called by hand as a frame would before paint.
  globals.ResizeObserver = class {
    constructor(callback: () => void) {
      layout = callback;
    }
    observe() {}
    disconnect() {}
  };
  globals.requestAnimationFrame = (run: () => void) => frames.push(run);
  globals.cancelAnimationFrame = () => {};
});
afterEach(() => {
  delete globals.ResizeObserver;
  delete globals.requestAnimationFrame;
  delete globals.cancelAnimationFrame;
});

const rows: RowLocator = { firstInView: () => undefined, elementOf: () => undefined, isOnScreen: () => false };

function open(height: number) {
  const list = new FakeList();
  list.scrollHeight = height;
  return createRoot(dispose => {
    const scroll = threadScroll();
    scroll.attach(list as unknown as HTMLElement, list as unknown as HTMLElement, rows);
    return { list, scroll, dispose };
  });
}
const fromEnd = (list: FakeList) => list.scrollHeight - list.scrollTop - list.clientHeight;

describe("threadScroll", () => {
  it("opens at the newest row, following the end", () => {
    const { list, scroll, dispose } = open(90_000);
    expect(fromEnd(list)).toBe(0);
    expect(scroll.isPinned()).toBe(true);
    dispose();
  });

  it("stays at the end when rows grow below before the layout follows, as a first page arriving does", () => {
    const { list, scroll, dispose } = open(5_000);
    // The page lands, then a scroll event from the last move to the end runs before this frame's layout.
    list.scrollHeight += 800;
    scroll.onScroll();
    expect(scroll.isPinned()).toBe(true);
    layout?.();
    expect(fromEnd(list)).toBe(0);
    dispose();
  });

  /** Opens a thread, moves the view up with no finger, wheel or key, and reports a change to the rows before the scroll event. */
  function movedUpDuring(records: object[]) {
    let changed: (records: object[]) => void = () => {};
    vi.stubGlobal("MutationObserver", class {
      constructor(callback: (records: object[]) => void) { changed = callback; }
      observe() {}
      disconnect() {}
    });
    const { list, scroll, dispose } = open(5_000);
    try {
      list.scrollTop -= 400;
      changed(records);
      scroll.onScroll();
      return [scroll.isPinned(), fromEnd(list)];
    } finally {
      dispose();
      vi.unstubAllGlobals();
    }
  }

  it("keeps following when replacing a streamed block clamps the scroll position without resizing the content", () => {
    expect(movedUpDuring([{ removedNodes: [{ nodeType: 1 }] }])).toEqual([true, 0]);
  });

  it("stays where the browser's find or a screen reader moved the view, as a row comes or a clock ticks", () => {
    expect(movedUpDuring([{ removedNodes: [] }, { removedNodes: [{ nodeType: 3 }] }])).toEqual([false, 400]);
  });

  it("leaves the end on a scroll up, and the jump goes back to it", () => {
    const { list, scroll, dispose } = open(5_000);
    list.scrollTop -= 2_000;
    scroll.onScroll();
    expect(scroll.isPinned()).toBe(false);
    // Rows coming meanwhile leave the view where the person reads.
    list.scrollHeight += 400;
    layout?.();
    expect(fromEnd(list)).toBe(2_400);
    scroll.jumpToEnd();
    expect([fromEnd(list), scroll.isPinned()]).toEqual([0, true]);
    dispose();
  });

  it("follows the end again once the person scrolls back near it", () => {
    const { list, scroll, dispose } = open(5_000);
    list.scrollTop -= 2_000;
    scroll.onScroll();
    list.scrollTop += 1_950;
    scroll.onScroll();
    expect(scroll.isPinned()).toBe(true);
    dispose();
  });
});

/** A row at `y` in the content, drawn where the list's scroll and the content's margin put it. */
function rowsIn(list: FakeList, inner: { style: { marginTop: string } }) {
  const ys = new Map<string, number>();
  const el = (id: string) => ({
    getBoundingClientRect: () => {
      const top = ys.get(id)! - list.scrollTop + (Number.parseFloat(inner.style.marginTop) || 0);
      return { top, bottom: top + 40 } as DOMRect;
    },
  }) as unknown as HTMLElement;
  const locator: RowLocator = {
    firstInView: () => {
      const sorted = [...ys].sort((a, b) => a[1] - b[1]).map(([key]) => key);
      const at = sorted.findIndex(key => el(key).getBoundingClientRect().bottom > 0);
      if (at < 0) return undefined;
      return { id: sorted[at]!, el: el(sorted[at]!), next: sorted.slice(at + 1, at + 4).map(id => ({ id, el: el(id) })) };
    },
    elementOf: id => (ys.has(id) ? el(id) : undefined),
    isOnScreen: () => true,
  };
  return { ys, locator };
}

function openWithRows(height: number) {
  const list = new FakeList();
  list.scrollHeight = height;
  const inner = { style: { marginTop: "" } };
  const { ys, locator } = rowsIn(list, inner);
  const touches: Record<string, () => void> = {};
  (list as unknown as { addEventListener: (type: string, run: () => void) => void }).addEventListener = (type, run) => (touches[type] = run);
  return createRoot(dispose => {
    const scroll = threadScroll();
    scroll.attach(list as unknown as HTMLElement, inner as unknown as HTMLElement, locator);
    return { list, inner, ys, scroll, touches, dispose };
  });
}

describe("threadScroll keeping the row read", () => {
  it("holds the row read where it is when a page comes above it", () => {
    const { list, ys, scroll, dispose } = openWithRows(10_000);
    for (let i = 0; i < 100; i++) ys.set(`r${i}`, i * 100);
    list.scrollTop = 3_000;
    scroll.onScroll();
    const before = list.scrollTop;
    // 2,500 px of older rows come above every row.
    for (const [id, y] of ys) ys.set(id, y + 2_500);
    list.scrollHeight += 2_500;
    layout?.();
    expect(list.scrollTop).toBe(before + 2_500);
    dispose();
  });

  it("holds the rows read by the next one when the row read is drawn away, as a fold opening into its rows above them", () => {
    const { list, ys, scroll, dispose } = openWithRows(10_000);
    for (let i = 0; i < 100; i++) ys.set(`r${i}`, i * 100);
    list.scrollTop = 3_000;
    scroll.onScroll();
    const before = list.scrollTop;
    // The row read (r30) goes, and 400 px of rows take its place above r31.
    ys.delete("r30");
    for (const [id, y] of ys) if (y > 3_000) ys.set(id, y + 400);
    list.scrollHeight += 400;
    layout?.();
    expect(list.scrollTop).toBe(before + 400);
    dispose();
  });

  it("keeps the rows read still when rows go from the end it shows, with room below them until rows come to fill it", () => {
    const { list, inner, ys, scroll, dispose } = openWithRows(10_000);
    // The content's height as the browser has it: the rows' own, and the room below them.
    let rowsHeight = 10_000;
    Object.defineProperty(list, "scrollHeight", { get: () => rowsHeight + (Number.parseFloat((inner.style as { borderBottom?: string }).borderBottom ?? "") || 0) });
    for (let i = 0; i < 100; i++) ys.set(`r${i}`, i * 100);
    list.scrollTop = 9_200;
    scroll.onScroll();
    expect(scroll.isPinned()).toBe(false);
    // The view shows near the end; 363 px of a checklist card go from below the rows read, and the browser pulls the view in.
    rowsHeight -= 363;
    list.scrollTop = list.scrollTop;
    layout?.();
    expect([list.scrollTop, list.scrollHeight]).toEqual([9_200, 9_800]);
    // Rows come at the end: they take the room first, and nothing on screen moves.
    rowsHeight += 100;
    layout?.();
    expect([list.scrollTop, list.scrollHeight]).toEqual([9_200, 9_800]);
    dispose();
  });

  it("never writes the scroll position under a finger or a flick: the margin holds the rows, then goes back into it", () => {
    vi.useFakeTimers();
    const { list, inner, ys, scroll, touches, dispose } = openWithRows(10_000);
    for (let i = 0; i < 100; i++) ys.set(`r${i}`, i * 100);
    list.scrollTop = 3_000;
    scroll.onScroll();
    touches.touchstart?.();
    for (const [id, y] of ys) ys.set(id, y + 2_500);
    list.scrollHeight += 2_500;
    layout?.();
    expect([list.scrollTop, inner.style.marginTop]).toEqual([3_000, "-2500px"]);
    touches.touchend?.();
    // Still for a moment after the flick: the margin goes back into the scroll position, the rows where they were.
    vi.advanceTimersByTime(2_000);
    expect([list.scrollTop, inner.style.marginTop]).toEqual([5_500, ""]);
    dispose();
    vi.useRealTimers();
  });

  it("puts back a view the browser pulled in mid-change, as WebKit does when a row below goes before others come", () => {
    const { list, ys, scroll, dispose } = openWithRows(10_000);
    for (let i = 0; i < 100; i++) ys.set(`r${i}`, i * 100);
    list.scrollTop = 3_000;
    scroll.onScroll();
    // Not the person's scroll: the browser's, as the rows below changed.
    list.scrollTop -= 42;
    layout?.();
    expect(list.scrollTop).toBe(3_000);
    dispose();
  });

  it("keeps following the end as a turn ends there: the Changes card that comes below it is followed", () => {
    const { list, ys, scroll, dispose } = openWithRows(10_000);
    for (let i = 0; i < 100; i++) ys.set(`r${i}`, i * 100);
    expect(scroll.isPinned()).toBe(true);
    const end = list.scrollTop;
    list.scrollHeight += 300;
    layout?.();
    expect([scroll.isPinned(), list.scrollTop]).toEqual([true, end + 300]);
    dispose();
  });

  it("shows its first rows only once the fonts their layout asked for are in, at the end as they then lie", async () => {
    let loaded = () => {};
    const ready = new Promise<void>(resolve => (loaded = resolve));
    globals.document = { fonts: { status: "loading", ready } };
    const list = new FakeList();
    list.scrollHeight = 5_000;
    const inner = { style: { visibility: "" } };
    const row = { id: "r1", el: { getBoundingClientRect: () => ({ top: 0 }) as DOMRect } as HTMLElement };
    const dispose = createRoot(dispose => {
      threadScroll().attach(list as unknown as HTMLElement, inner as unknown as HTMLElement, { ...rows, firstInView: () => row });
      return dispose;
    });
    layout?.();
    expect(inner.style.visibility).toBe("hidden");
    // Drawn in the fonts that came, the rows grew: they show at the end.
    list.scrollHeight += 400;
    loaded();
    await ready;
    await Promise.resolve();
    expect([inner.style.visibility, fromEnd(list)]).toEqual(["", 0]);
    // Only the first rows wait: rows drawn later never hide.
    globals.document = { fonts: { status: "loading", ready: new Promise(() => {}) } };
    layout?.();
    expect(inner.style.visibility).toBe("");
    delete globals.document;
    dispose();
  });
});
