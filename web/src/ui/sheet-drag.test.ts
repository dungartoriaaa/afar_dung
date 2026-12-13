import { describe, expect, it } from "vitest";

import { FLICK_SPEED, SHEET_SLOP, SheetDrag, closeDistance, rubberBand } from "./sheet-drag";

const HEIGHT = 600;

/** A finger from y 100 straight down by `dy`, one move every 16 ms, `msPerPx` slow; ends `restMs` after the last move. */
function swipe(dy: number, opts: { grip?: "handle" | "content"; atTop?: boolean; msPerPx?: number; restMs?: number } = {}) {
  const drag = new SheetDrag();
  const msPerPx = opts.msPerPx ?? 4;
  drag.start(50, 100, 0, opts.grip ?? "handle");
  const moves: string[] = [];
  let t = 0;
  for (let y = 4; y <= dy; y += 4) {
    t = y * msPerPx;
    moves.push(drag.move(50, 100 + y, t, opts.atTop ?? true, true));
  }
  return { drag, moves, release: () => drag.end(t + (opts.restMs ?? 0), HEIGHT) };
}

describe("rubberBand and closeDistance", () => {
  it("resists a pull up past the rest, more and more, within a bound", () => {
    expect(rubberBand(0)).toBe(0);
    expect(rubberBand(20)).toBeLessThan(20);
    expect(rubberBand(200) - rubberBand(100)).toBeLessThan(rubberBand(100));
    expect(rubberBand(10_000)).toBeLessThanOrEqual(40);
  });

  it("closes a short sheet after a third of its height and a tall one after a fixed travel", () => {
    expect(closeDistance(200)).toBe(70);
    expect(closeDistance(900)).toBe(160);
    expect(closeDistance(100)).toBe(64);
  });
});

describe("SheetDrag from the grabber", () => {
  it("follows the finger down from the first move past the slop", () => {
    const { drag, moves } = swipe(100);
    expect(moves[0]).toBe("hold");
    expect(moves.at(-1)).toBe("drag");
    expect(drag.offset).toBe(100 - SHEET_SLOP);
  });

  it("closes past the distance, even released slowly", () => {
    expect(swipe(240, { restMs: 200 }).release()).toBe("close");
  });

  it("springs back when let go short of it and slowly", () => {
    expect(swipe(80, { restMs: 200 }).release()).toBe("back");
  });

  it("closes on a quick flick down, however short", () => {
    const { drag, release } = swipe(60, { msPerPx: 0.5 });
    expect(drag.speedDown(60 * 0.5)).toBeGreaterThan(FLICK_SPEED);
    expect(release()).toBe("close");
  });

  it("forgets the flick when the finger held still before lifting", () => {
    expect(swipe(60, { msPerPx: 0.5, restMs: 200 }).release()).toBe("back");
  });

  it("resists being pulled up past where it rests", () => {
    const drag = new SheetDrag();
    drag.start(50, 300, 0, "handle");
    drag.move(50, 280, 16, true, true);
    drag.move(50, 100, 32, true, true);
    expect(drag.offset).toBeLessThan(0);
    expect(drag.offset).toBeGreaterThan(-40);
    expect(drag.end(300, HEIGHT)).toBe("back");
  });

  it("takes a tap for a tap", () => {
    const drag = new SheetDrag();
    drag.start(50, 100, 0, "handle");
    drag.move(51, 102, 16, true, true);
    expect(drag.end(32, HEIGHT)).toBe("none");
  });
});

describe("SheetDrag on content that scrolls", () => {
  it("drags at once when the content sits at its top", () => {
    const { moves, release } = swipe(240, { grip: "content", atTop: true, restMs: 200 });
    expect(moves.at(-1)).toBe("drag");
    expect(release()).toBe("close");
  });

  it("scrolls the content first while it is not at its top, and never closes from that", () => {
    const { drag, moves, release } = swipe(240, { grip: "content", atTop: false });
    expect(moves.every(move => move === "scroll")).toBe(true);
    expect(drag.offset).toBe(0);
    expect(release()).toBe("none");
  });

  it("takes the sheet along once the content reached its top in the same swipe, if the browser still lets it", () => {
    const drag = new SheetDrag();
    drag.start(50, 100, 0, "content");
    expect(drag.move(50, 140, 16, false, true)).toBe("scroll");
    expect(drag.move(50, 180, 32, true, true)).toBe("drag");
    expect(drag.move(50, 260, 48, true, true)).toBe("drag");
    expect(drag.offset).toBe(80);
  });

  it("leaves a swipe the browser already scrolls to the content: the next one drags", () => {
    const drag = new SheetDrag();
    drag.start(50, 100, 0, "content");
    drag.move(50, 140, 16, false, true);
    expect(drag.move(50, 180, 32, true, false)).toBe("scroll");
    expect(drag.end(48, HEIGHT)).toBe("none");
  });

  it("keeps the sheet open if Safari took the scroll before the first decisive move", () => {
    const drag = new SheetDrag();
    drag.start(50, 100, 0, "content");
    expect(drag.move(50, 190, 25, true, false)).toBe("scroll");
    expect(drag.move(50, 300, 50, true, false)).toBe("scroll");
    expect(drag.end(60, HEIGHT)).toBe("none");
  });

  it("lets a swipe up scroll the content", () => {
    const drag = new SheetDrag();
    drag.start(50, 300, 0, "content");
    expect(drag.move(50, 280, 16, true, true)).toBe("scroll");
    expect(drag.move(50, 200, 32, true, true)).toBe("scroll");
    expect(drag.offset).toBe(0);
  });

  it("leaves a sideways swipe on content alone, and holds one on the grabber", () => {
    const content = new SheetDrag();
    content.start(50, 100, 0, "content");
    expect(content.move(90, 104, 16, true, true)).toBe("none");
    const handle = new SheetDrag();
    handle.start(50, 100, 0, "handle");
    expect(handle.move(90, 104, 16, true, true)).toBe("hold");
    expect(handle.move(150, 104, 32, true, true)).toBe("hold");
    expect(handle.offset).toBe(0);
  });

  it("springs back when the touch is taken away mid-drag", () => {
    const { drag } = swipe(100);
    expect(drag.cancel()).toBe("back");
  });
});
