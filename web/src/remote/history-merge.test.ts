import { describe, expect, it } from "vitest";

import type { ThreadItem } from "../model/types";
import { foldTurns } from "../model/turns";
import { leavesGap, mergedPage } from "./history-merge";

const user = (id: string, text: string, at = 1): ThreadItem => ({ kind: "user", id, text, at, from: "computer" });
const reply = (id: string, markdown: string, at = 1): ThreadItem => ({ kind: "claude", id, markdown, at });

describe("mergedPage", () => {
  it("keeps the object of each row that reads as before, whenever it arrived", () => {
    const held = [user("u1", "Fix it"), reply("r1", "Done")];
    const page = [user("u1", "Fix it", 99), { ...reply("r1", "Done", 99), isPaged: true } as ThreadItem, reply("r2", "More", 99)];
    const merged = mergedPage(held, page, false);
    expect(merged[0]).toBe(held[0]);
    expect(merged[1]).toBe(held[1]);
    expect(merged[2]).toBe(page[2]);
  });

  it("takes the page's row when it reads differently", () => {
    const held = [reply("r1", "Draft")];
    const page = [reply("r1", "Final")];
    expect(mergedPage(held, page, false)[0]).toBe(page[0]);
  });

  it("keeps measured work time when history supplies the rest of a live answer", () => {
    const start = user("delivery", "Check again", 1000);
    const work: ThreadItem = { kind: "thinking", id: "thought", text: "Checking", at: 1100 };
    const held = [start, work, reply("answer", "Almo", 2000)];
    const page = [{ ...start, isPaged: true }, work, reply("answer", "Almost done.", 24000)];
    const items = mergedPage(held, page, false);
    expect(items.at(-1)).toMatchObject({ markdown: "Almost done.", at: 2000 });
    expect(foldTurns(items, false, new Map()).find(row => row.kind === "fold")).toMatchObject({ seconds: 1 });
  });

  it("keeps older rows in front while the transcript has more than the page", () => {
    const held = [user("u0", "Start"), reply("r0", "Hi"), user("u1", "Next")];
    const page = [user("u1", "Next"), reply("r1", "Ok")];
    expect(mergedPage(held, page, true).map(row => row.id)).toEqual(["u0", "r0", "u1", "r1"]);
  });

  it("drops them when the page is the whole conversation", () => {
    const held = [user("u0", "Start"), user("u1", "Next")];
    expect(mergedPage(held, [user("u1", "Next")], false).map(row => row.id)).toEqual(["u1"]);
  });

  it("keeps them in front of a page whose first rows it never held, or that shares none, as after time away", () => {
    const held = [user("u0", "Start"), reply("r0", "Hi"), user("u1", "Next")];
    expect(mergedPage(held, [reply("m1", "Missed"), user("u1", "Next"), reply("r1", "Ok")], true).map(row => row.id))
      .toEqual(["u0", "r0", "m1", "u1", "r1"]);
    expect(mergedPage(held, [reply("m1", "Missed"), reply("m2", "Too")], true).map(row => row.id)).toEqual(["u0", "r0", "u1", "m1", "m2"]);
    // Only the page that shares none leaves rows out between them.
    expect(leavesGap(held, [reply("m1", "Missed"), reply("m2", "Too")], true)).toBe(true);
    expect(leavesGap(held, [reply("m1", "Missed"), user("u1", "Next")], true)).toBe(false);
    expect(leavesGap(held, [reply("m1", "Missed")], false)).toBe(false);
  });

  it("shows a thought the live stream showed once, under its live id, where the page reads it", () => {
    const thought = "I'm going over the owner's note: the earlier UI problem may have just been a stale page.";
    const think = (id: string, text: string, extra: object = {}): ThreadItem => ({ kind: "thinking", id, text, at: 1, ...extra }) as ThreadItem;
    const step = (id: string): ThreadItem => ({ kind: "step", id, tool: "Bash", title: "Run", status: "failed", at: 1 });
    const held = [user("u1", "Next"), think("live:0:1", thought), step("toolu_1")];
    // The page names the thought by its place in the transcript, and the computer sends the live row again after it.
    const page = [user("u1", "Next"), think("u1:1:0", thought, { isPaged: true }), step("toolu_1"), think("live:0:1", thought)];
    const merged = mergedPage(held, page, true);
    expect(merged.map(row => row.id)).toEqual(["u1", "live:0:1", "toolu_1"]);
    expect(merged[1]).toBe(held[1]);
  });

  it("matches a thought still being written live to the whole of it in the page", () => {
    const start = "Now I'm checking how Afar shows the weekly reset";
    const held = [user("u1", "Next"), { kind: "thinking", id: "live:0:1", text: start, at: 1 } as ThreadItem];
    const page = [user("u1", "Next"), { kind: "thinking", id: "u1:1:0", text: start + ": it displays the time only.", at: 1 } as ThreadItem];
    const merged = mergedPage(held, page, false);
    expect(merged.map(row => row.id)).toEqual(["u1", "live:0:1"]);
    expect((merged[1] as { text: string }).text).toBe(start + ": it displays the time only.");
  });

  it("leaves rows read only from pages, and short replies that only start alike, as they are", () => {
    const held = [user("u0", "Start"), { ...reply("p1", "Done", 1), isPaged: true } as ThreadItem, reply("l1", "Ok")];
    const page = [user("u0", "Start"), reply("h1", "Done"), reply("h2", "Ok, and more")];
    expect(mergedPage(held, page, false).map(row => row.id)).toEqual(["u0", "h1", "h2"]);
  });

  it("keeps the same words said live in another turn as their own row", () => {
    const held = [user("u0", "One"), { ...reply("p0", "Done.", 1), isPaged: true } as ThreadItem, user("u1", "Two"), reply("u1:0", "Done.")];
    const page = [user("u0", "One"), reply("u0:0", "Done."), user("u1", "Two"), reply("u1:0", "Done.")];
    expect(mergedPage(held, page, false).map(row => row.id)).toEqual(["u0", "u0:0", "u1", "u1:0"]);
  });
});
