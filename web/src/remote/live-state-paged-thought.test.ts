import type { Message } from "@afar/protocol";
import { describe, expect, it } from "vitest";

import { LiveState } from "./live-state";
import { foldTurns } from "../model/turns";

// A thought the live stream showed, read again in a history page under the id the page gives it (its place in the
// transcript) while the computer sends the live row again after the page: the thread shows it once, where it was.

const T0 = 1_800_000_000_000;
const THOUGHT = "I'm going over the owner's note: the earlier UI problem may have just been a stale page that a refresh fixed.";

describe("a history page over rows the live stream showed", () => {
  it("does not time work from a live prompt to the moment a missed answer is replayed", () => {
    const s = new LiveState(undefined, () => {});
    const apply = (m: Record<string, unknown>, at: number) => s.apply({ v: 1, sessionId: "d", ...m } as Message, at);
    const prompt = { type: "turn.start", turnId: "u1", text: "Read this", from: "computer" };
    const step = { type: "step.update", stepId: "tool", status: "done", tool: "Read", text: "Read file" };
    apply(prompt, T0);
    apply(step, T0 + 100);
    apply({ type: "history.start" }, T0 + 23_000);
    apply(prompt, T0 + 23_000);
    apply(step, T0 + 23_000);
    apply({ type: "turn.delta", rowId: "answer", text: "Done" }, T0 + 23_000);
    apply({ type: "session.update", session: { sessionId: "d", title: "", status: "idle" } }, T0 + 23_000);
    const items = foldTurns(s.thread("d")[0](), false, new Map());
    expect(items.find(row => row.kind === "fold")).not.toHaveProperty("seconds");
    expect(items.find(row => row.kind === "turnEnd")).toMatchObject({ isTimed: false });
  });

  it("shows a live thought once, under its live id, in its place", () => {
    const s = new LiveState(undefined, () => {});
    const apply = (m: Record<string, unknown>) => s.apply({ v: 1, sessionId: "d", ...m } as Message, T0);
    const summary = (status: string) => apply({ type: "session.update", session: { sessionId: "d", title: "Docs", status } });
    summary("working");
    apply({ type: "turn.start", turnId: "u1", text: "Check the limits", from: "computer" });
    apply({ type: "turn.delta", rowId: "u1:0", kind: "thinking", text: THOUGHT });
    apply({ type: "step.update", stepId: "toolu_1", status: "failed", tool: "Bash", text: "Run" });
    // The page, then the live row again (the computer's streamed block, whose id the page does not hold).
    apply({ type: "history.start", hasMore: true });
    apply({ type: "turn.start", turnId: "u1", text: "Check the limits", from: "computer" });
    apply({ type: "turn.delta", rowId: "u1:1:0", kind: "thinking", text: THOUGHT });
    apply({ type: "step.update", stepId: "toolu_1", status: "failed", tool: "Bash", text: "Run" });
    apply({ type: "turn.delta", rowId: "u1:0", kind: "thinking", text: THOUGHT });
    summary("working");
    const thoughts = s.thread("d")[0]().filter(row => row.kind === "thinking");
    expect(thoughts.map(row => row.id)).toEqual(["u1:0"]);
    const ids = s.thread("d")[0]().map(row => row.id);
    expect(ids.indexOf("u1:0")).toBeLessThan(ids.indexOf("toolu_1"));
  });
});
