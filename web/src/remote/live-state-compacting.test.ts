import type { Message } from "@afar/protocol";
import { describe, expect, it } from "vitest";

import { LiveState } from "./live-state";

const T0 = 1_800_000_000_000;

function state(status = "idle") {
  const s = new LiveState(undefined, () => {});
  const apply = (m: Record<string, unknown>, at = T0) => s.apply({ v: 1, sessionId: "c", ...m } as Message, at);
  const summary = (status: string, more: Record<string, unknown> = {}, at = T0) =>
    apply({ type: "session.update", session: { sessionId: "c", title: "Totals", status, ...more } }, at);
  summary(status);
  const session = () => {
    const { state, activity, compacting } = s.sessions()[0]!;
    return { state, activity, compacting };
  };
  return { s, apply, summary, session };
}

describe("a session compacting its conversation", () => {
  it("reads working with the compaction's line, from an idle prompt too, then idle with the note as before", () => {
    const { s, apply, summary, session } = state();
    summary("idle", { compacting: true });
    expect(session()).toEqual({ state: "working", activity: "Compacting conversation…", compacting: true });
    apply({ type: "turn.note", rowId: "b1", kind: "compacted", text: "" }, T0 + 40_000);
    summary("idle", {}, T0 + 40_000);
    expect(session()).toEqual({ state: "idle", activity: "Idle", compacting: undefined });
    expect(s.thread("c")[0]()).toEqual([{ kind: "note", id: "b1", note: "compacted", text: "", at: T0 + 40_000 }]);
  });

  it("mid-turn leaves the step's line behind it, and the turn reads working again once it is over", () => {
    const { apply, summary, session } = state("working");
    apply({ type: "step.update", stepId: "s1", status: "running", text: "Running npm test" });
    summary("working", { compacting: true });
    expect(session()).toEqual({ state: "working", activity: "Compacting conversation…", compacting: true });
    summary("working");
    expect(session()).toEqual({ state: "working", activity: "Working", compacting: undefined });
  });

  it("keeps its line through rows that say it works, and a prompt sent meanwhile waits in the queue", () => {
    const { s, apply, summary, session } = state("working");
    summary("working", { compacting: true });
    apply({ type: "turn.start", turnId: "t2", text: "/compact", from: "computer", isCommand: true });
    expect(s.addOwnPrompt("c", "p1", "and the README")).toBe(true);
    expect(session()).toEqual({ state: "working", activity: "Compacting conversation…", compacting: true });
  });

  it("gives way to a decision waiting, and an ended session compacts nothing", () => {
    const { summary, session } = state();
    summary("waiting", { compacting: true });
    expect(session()).toEqual({ state: "waiting", activity: "Waiting for you", compacting: undefined });
    summary("ended", { compacting: true });
    expect(session()).toEqual({ state: "ended", activity: "Ended", compacting: undefined });
  });
});
