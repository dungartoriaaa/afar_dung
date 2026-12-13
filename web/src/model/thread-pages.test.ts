import { describe, expect, it } from "vitest";

import { PAGE, isNearTop, isSameList, pagesOf, placeRows } from "./thread-pages";

const range = (prefix: string, count: number, from = 0) => Array.from({ length: count }, (_, i) => `${prefix}${from + i}`);
/** Each page's first and last row and its size, in order. */
const shape = (ids: string[], placed: Map<string, number>) =>
  [...pagesOf(ids, placed)].map(([page, rows]) => `${page}:${rows[0]}..${rows.at(-1)}(${rows.length})`);

describe("placeRows", () => {
  it("cuts a thread read from scratch into pages from 0", () => {
    const ids = range("r", 120);
    expect(shape(ids, placeRows(undefined, ids))).toEqual(["0:r0..r49(50)", "1:r50..r99(50)", "2:r100..r119(20)"]);
  });

  it("keeps every held row in its page when older rows come in front, the short page oldest", () => {
    const held = range("r", 60, 300);
    const before = placeRows(undefined, held);
    const ids = [...range("r", 120, 180), ...held];
    const placed = placeRows(before, ids);
    for (const id of held) expect(placed.get(id)).toBe(before.get(id));
    expect(shape(ids, placed)).toEqual(["-3:r180..r199(20)", "-2:r200..r249(50)", "-1:r250..r299(50)", "0:r300..r349(50)", "1:r350..r359(10)"]);
  });

  it("fills the last page with new rows, then opens new ones", () => {
    const before = placeRows(undefined, range("r", 45));
    const ids = range("r", 110);
    expect(shape(ids, placeRows(before, ids))).toEqual(["0:r0..r49(50)", "1:r50..r99(50)", "2:r100..r109(10)"]);
  });

  it("keeps rows in their pages when a turn folds: its steps go and a fold row joins the page before", () => {
    const ids = range("r", 100);
    const before = placeRows(undefined, ids);
    // r40..r59 fold into one row; the rows after keep their pages.
    const folded = [...range("r", 40), "fold:r39", ...range("r", 40, 60)];
    const placed = placeRows(before, folded);
    expect(placed.get("fold:r39")).toBe(0);
    for (const id of range("r", 40, 60)) expect(placed.get(id)).toBe(before.get(id));
  });

  it("puts a row inserted between in the page of the row before it, however full", () => {
    const ids = range("r", 100);
    const before = placeRows(undefined, ids);
    const placed = placeRows(before, [...range("r", 49), "new", ...range("r", 51, 49)]);
    expect(placed.get("new")).toBe(0);
    expect(placed.get("r49")).toBe(0);
    expect(placed.get("r50")).toBe(1);
  });

  it("moves a row that moved up past a later page's rows into that page, so pages stay in order", () => {
    const ids = range("r", 100);
    const before = placeRows(undefined, ids);
    const moved = [...range("r", 1, 1).slice(0, 0), ...range("r", 99, 1), "r0"];
    const placed = placeRows(before, moved);
    expect(placed.get("r0")).toBe(1);
    const pages = moved.map(id => placed.get(id)!);
    expect(pages).toEqual([...pages].sort((a, b) => a - b));
  });

  it("starts over when no row is held any more, as after a thread is read again with new rows", () => {
    const before = placeRows(undefined, range("a", 80));
    const ids = range("b", 30);
    expect(shape(ids, placeRows(before, ids))).toEqual(["0:b0..b29(30)"]);
  });

  it("holds pages of PAGE rows", () => {
    expect(PAGE).toBe(50);
  });
});

describe("isNearTop", () => {
  it("is within the given screens above the view's top", () => {
    expect(isNearTop(-900, 100, 690, 1.5)).toBe(true);
    expect(isNearTop(-1000, 100, 690, 1.5)).toBe(false);
  });
});

describe("isSameList", () => {
  it("compares items in order", () => {
    expect(isSameList(["a", "b"], ["a", "b"])).toBe(true);
    expect(isSameList(["a", "b"], ["b", "a"])).toBe(false);
    expect(isSameList(["a"], ["a", "b"])).toBe(false);
  });
});
