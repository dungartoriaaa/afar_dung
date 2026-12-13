import type { Message } from "@afar/protocol";
import { describe, expect, it } from "vitest";

import { HISTORY_MOST } from "../model/types";
import { LiveState } from "./live-state";

// Older pages (protocol `history.get` `before`, `history.start` `before`/`olderFrom`): scrolling up, the phone asks
// for the page above the oldest row it holds that the computer named, and puts it above that row.

const T0 = 1_800_000_000_000;

function phone() {
  const s = new LiveState(undefined, () => {});
  const apply = (m: Record<string, unknown>) => s.apply({ v: 1, sessionId: "d", ...m } as Message, T0);
  const end = () => apply({ type: "session.update", session: { sessionId: "d", title: "Docs", status: "idle" } });
  const turn = (n: number) => [
    { type: "turn.start", turnId: `u${n}`, text: `Prompt ${n}`, from: "computer" },
    { type: "turn.delta", rowId: `u${n}:0`, text: `Answer ${n}` },
  ];
  const page = (start: Record<string, unknown>, rows: Record<string, unknown>[]) => {
    apply({ type: "history.start", ...start });
    for (const row of rows) apply(row);
    end();
  };
  const ids = () => s.thread("d")[0]().map(row => row.id);
  return { s, apply, page, turn, ids, history: () => s.history("d")[0]() };
}

describe("older pages", () => {
  it("allows two threads to time out and retry their own earlier pages independently", () => {
    const { s } = phone();
    const a = s.askEarlier("a")!;
    const b = s.askEarlier("b")!;
    s.earlierGaveUp("a", a.ask);
    expect(s.history("a")[0]()).toMatchObject({ isEarlier: false, hasFailed: true, depth: 50 });
    expect(s.history("b")[0]().isEarlier).toBe(true);
    s.earlierGaveUp("b", b.ask);
    expect(s.askEarlier("a")?.depth).toBe(a.depth);
    expect(s.askEarlier("b")?.depth).toBe(b.depth);
  });

  it("renders the historical task card without replacing the current task list", () => {
    const p = phone();
    const task = (status: string) => ({ type: "tasks.update", tasks: [{ taskId: "a", text: "Compile", status }] });
    p.page({ hasMore: true, olderFrom: "u3" }, [...p.turn(3), task("completed")]);
    p.s.askEarlier("d");
    p.page({ before: "u3" }, [...p.turn(2), task("pending")]);
    expect(p.s.tasks("d")[0]()[0]?.status).toBe("completed");
    const cards = p.s.thread("d")[0]().flatMap(row => row.kind === "tasks" ? row.tasks.map(t => t.status) : []);
    expect(cards).toEqual(["pending", "completed"]);
  });

  it("leaves a new prompt and a held prompt in place when older phone messages used the same words", () => {
    const p = phone();
    p.page({ hasMore: true, olderFrom: "u3" }, p.turn(3));
    expect(p.s.addOwnPrompt("d", "first", "continue")).toBe(false);
    expect(p.s.addOwnPrompt("d", "second", "continue")).toBe(true);
    p.apply({ type: "prompt.queued", promptId: "second", position: 0, reason: "held" });
    p.s.askEarlier("d");
    p.page({ before: "u3" }, [{ type: "turn.start", turnId: "old", text: "continue", from: "phone" }]);
    expect(p.ids()).toEqual(["old", "u3", "u3:0", "p:first"]);
    expect(p.s.queue("d")[0]().map(item => item.id)).toEqual(["second"]);
  });

  it("keeps Stop aimed at the visible turn while receiving rows above it", () => {
    const p = phone();
    p.page({ hasMore: true, olderFrom: "u3" }, [...p.turn(3), ...p.turn(4)]);
    p.s.askEarlier("d");
    p.apply({ type: "history.start", before: "u3" });
    expect(p.s.shownTurn("d")).toBe("u4");
    p.apply(p.turn(2)[0]!);
    expect(p.s.shownTurn("d")).toBe("u4");
  });

  it("ask from the row the newest page named, and go above it, the rows above it read again under their names", () => {
    const p = phone();
    // The newest page opens mid-turn: its first rows are named by where the read began.
    p.page({ hasMore: true, olderFrom: "u3" }, [{ type: "turn.delta", rowId: "d:history:0", text: "Answer 2" }, ...p.turn(3), ...p.turn(4)]);
    expect(p.history().olderFrom).toBe("u3");
    const held = p.s.thread("d")[0]();
    const asked = p.s.askEarlier("d");
    expect(asked?.before).toBe("u3");
    expect(p.s.askEarlier("d")).toBeUndefined();
    p.page({ before: "u3", hasMore: true, olderFrom: "u1" }, [...p.turn(1), ...p.turn(2)]);
    expect(p.ids()).toEqual(["u1", "u1:0", "u2", "u2:0", "u3", "u3:0", "u4", "u4:0"]);
    // The rows held from that row on are the same objects: nothing on screen is drawn again.
    expect(p.s.thread("d")[0]().at(-1)).toBe(held.at(-1));
    expect(p.history()).toMatchObject({ olderFrom: "u1", hasMore: true, isEarlier: false, isLoading: false });
    expect(p.s.askEarlier("d")?.before).toBe("u1");
  });

  it("end at the start of the conversation, or say the rest stays on the computer where none is named", () => {
    const start = phone();
    start.page({ hasMore: true, olderFrom: "u1" }, [...start.turn(1)]);
    start.s.askEarlier("d");
    start.page({ before: "u1" }, [...start.turn(0)]);
    expect(start.ids()).toEqual(["u0", "u0:0", "u1", "u1:0"]);
    expect(start.history()).toMatchObject({ hasMore: false, olderFrom: undefined });
    const far = phone();
    far.page({ hasMore: true, olderFrom: "u1" }, [...far.turn(1)]);
    far.s.askEarlier("d");
    far.page({ before: "u1", hasMore: true }, []);
    expect(far.history()).toMatchObject({ hasMore: true, olderFrom: undefined, depth: HISTORY_MOST });
    // No longer page of the newest rows in its place: those are held already.
    expect(far.s.askEarlier("d")).toBeUndefined();
  });

  it("from a computer that names no row, ask for a longer page of the newest rows as before", () => {
    const p = phone();
    p.page({ hasMore: true }, [...p.turn(3)]);
    expect(p.s.askEarlier("d")).toEqual({ depth: 150, ask: expect.any(Number) });
  });

  it("keeps the visible rows above the cursor if compaction made the older page unreachable", () => {
    const p = phone();
    p.page({ hasMore: true, olderFrom: "u3" }, [{ type: "turn.delta", rowId: "fragment", text: "Answer 2" }, ...p.turn(3)]);
    const before = p.ids();
    p.s.askEarlier("d");
    p.page({ before: "u3", hasMore: true }, []);
    expect(p.ids()).toEqual(before);
    expect(p.s.askEarlier("d")).toBeUndefined();
  });

  it("keep the row to ask from while the newest page read again leaves the older rows held in front", () => {
    const p = phone();
    p.page({ hasMore: true, olderFrom: "u3" }, [...p.turn(3), ...p.turn(4)]);
    p.s.askEarlier("d");
    p.page({ before: "u3", hasMore: true, olderFrom: "u1" }, [...p.turn(1), ...p.turn(2)]);
    // Back after time away: the newest page again, which names its own first prompt.
    p.page({ hasMore: true, olderFrom: "u4" }, [...p.turn(4), ...p.turn(5)]);
    expect(p.ids()).toEqual(["u1", "u1:0", "u2", "u2:0", "u3", "u3:0", "u4", "u4:0", "u5", "u5:0"]);
    expect(p.history().olderFrom).toBe("u1");
  });

  it("ask from the newest page's own row when it shares none with the rows held, so the rows between come next", () => {
    const p = phone();
    p.page({ hasMore: true, olderFrom: "u3" }, [...p.turn(3), ...p.turn(4)]);
    p.s.askEarlier("d");
    p.page({ before: "u3", hasMore: true, olderFrom: "u1" }, [...p.turn(1), ...p.turn(2)]);
    // Back after long away: more came than a page holds.
    p.page({ hasMore: true, olderFrom: "u8" }, [...p.turn(8), ...p.turn(9)]);
    expect(p.history()).toMatchObject({ hasGap: true, olderFrom: "u8" });
    p.s.askEarlier("d");
    p.page({ before: "u8", hasMore: true, olderFrom: "u5" }, [...p.turn(5), ...p.turn(6), ...p.turn(7)]);
    expect(p.ids()).toEqual(["u5", "u5:0", "u6", "u6:0", "u7", "u7:0", "u8", "u8:0", "u9", "u9:0"]);
  });

  it("leave the rows as they were when the row the page goes above is no longer held", () => {
    const p = phone();
    p.page({ hasMore: true, olderFrom: "u3" }, [...p.turn(3)]);
    p.s.askEarlier("d");
    p.page({ before: "u9", hasMore: true, olderFrom: "u1" }, [...p.turn(1)]);
    expect(p.ids()).toEqual(["u3", "u3:0"]);
    expect(p.history().olderFrom).toBeUndefined();
  });
});
