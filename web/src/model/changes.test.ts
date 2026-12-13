import { describe, expect, it } from "vitest";

import { addedShare, displayPath, foldFiles, withChanges } from "./changes";
import type { ChangedFile, ThreadItem } from "./types";

const file = (path: string, added: number, removed: number): ChangedFile => ({ file: `/w/${path}`, path, added, removed, stepIds: [path] });
const step =(id: string, status: "running" | "done" | "failed", more: Partial<Extract<ThreadItem, { kind: "step" }>> = {}): ThreadItem =>
  ({ kind: "step", id, tool: "Edit", title: id, status, at: 1, ...more });

describe("the Changes card", () => {
  it("sums a turn's edits once it is over, a failed Agent's edits included, and keeps the card while nothing changes", () => {
    const items: ThreadItem[] = [
      { kind: "user", id: "u1", text: "fix", at: 1, from: "phone" },
      step("e1", "done", { change: { file: "/w/shop/src/a.ts", added: 3, removed: 1 } }),
      step("e2", "failed", { change: { file: "/w/shop/src/b.ts", added: 9, removed: 9 } }),
      step("ag", "failed", { tool: "Agent", edits: [{ stepId: "s1", file: "/w/shop/src/a.ts", added: 2, removed: 0 }] }),
    ];
    const cache = new Map();
    expect(withChanges(items, true, "~/shop", cache).some(i => i.kind === "changes")).toBe(false);
    const done = withChanges(items, false, "~/shop", cache);
    const card = done.at(-1);
    expect(card).toMatchObject({ kind: "changes", files: [{ file: "/w/shop/src/a.ts", path: "src/a.ts", added: 5, removed: 1, stepIds: ["e1", "s1"] }] });
    expect(withChanges(items, false, "~/shop", cache).at(-1)).toBe(card);
  });

  it("shows every file of a short card in the turn's order", () => {
    const five = [file("a", 1, 0), file("b", 90, 0), file("c", 2, 2), file("d", 40, 1), file("e", 3, 0)];
    expect(foldFiles(five)).toEqual({ shown: five, more: [] });
    expect(foldFiles([file("a", 1, 0)])).toEqual({ shown: [file("a", 1, 0)], more: [] });
  });

  it("folds a long card to its four largest changes, ties in the turn's order, the rest after them", () => {
    const six = [file("a", 1, 0), file("b", 90, 0), file("c", 2, 2), file("d", 40, 1), file("e", 3, 1), file("f", 0, 1)];
    const { shown, more } = foldFiles(six);
    expect(shown.map(f => f.path)).toEqual(["b", "d", "c", "e"]);
    expect(more.map(f => f.path)).toEqual(["a", "f"]);
    const forty = Array.from({ length: 40 }, (_, i) => file(`f${i}`, i, 0));
    expect(foldFiles(forty).shown.map(f => f.path)).toEqual(["f39", "f38", "f37", "f36"]);
    expect(foldFiles(forty).more).toHaveLength(36);
  });

  it("gives the added share of a card's lines for its bar", () => {
    expect(addedShare(3, 1)).toBe(0.75);
    expect(addedShare(0, 5)).toBe(0);
    expect(addedShare(0, 0)).toBe(1);
  });

  it("names a file from the session's folder, or by its last three parts", () => {
    expect(displayPath(String.raw`C:\code\shop\src\cart.ts`, "~/code/shop")).toBe("src/cart.ts");
    expect(displayPath("/etc/nginx/sites/app.conf", "~/code/shop")).toBe("nginx/sites/app.conf");
  });
});
