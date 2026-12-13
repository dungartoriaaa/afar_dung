import { describe, expect, it } from "vitest";

import type { AgentBlock, AgentView, ThreadItem } from "../../model/types";
import { entriesOf, hasTimeline, segmentsOf, type Segment } from "./agent-timeline";

type Step = Extract<ThreadItem, { kind: "step" }>;
const step = (id: string, seq?: number): Step =>
  ({ kind: "step", id, tool: "Bash", title: `Run ${id}`, status: "done", at: 1, ...(seq !== undefined && { seq }) });
const block = (id: string, kind: AgentBlock["kind"], seq: number, text = id): AgentBlock => ({ id, kind, text, seq });
const view = (steps: Step[], blocks?: AgentBlock[], more: Partial<AgentView> = {}): AgentView =>
  ({ id: "a", status: "done", steps, cut: [], rev: 1, isFull: false, skipped: 0, ...(blocks && { blocks }), ...more });

/** Each segment as a short line: "fold 12" or the ids it shows. */
const shape = (segments: Segment[]) => segments.map(s => (s.kind === "fold" ? `fold ${s.steps}` :
  s.entries.map(e => (e.kind === "step" ? e.step.id : e.block.id)).join(" ")));

describe("agent timeline", () => {
  it("reads an older computer's agent as steps alone", () => {
    expect(hasTimeline(view([step("s1")]))).toBe(false);
    expect(hasTimeline(view([step("s1", 0)]))).toBe(true);
    expect(hasTimeline(view([], []))).toBe(true);
  });

  it("puts its thinking, words and messages between its steps in order", () => {
    const agent = view([step("s1", 1), step("s2", 3)], [block("t", "thinking", 0), block("w", "text", 2), block("m", "message", 4)]);
    expect(shape(segmentsOf(entriesOf(agent), false))).toEqual(["t s1 w s2 m"]);
  });

  it("folds a long run of steps so its words stay in view, the thinking among them inside", () => {
    const steps = Array.from({ length: 15 }, (_, i) => step(`s${i}`, i + 2));
    const agent = view(steps, [block("w1", "text", 0), block("t", "thinking", 1), block("m", "message", 17), block("w2", "text", 18)]);
    expect(shape(segmentsOf(entriesOf(agent), false))).toEqual(["w1", "fold 15", "m w2"]);
    const fold = segmentsOf(entriesOf(agent), false)[1]!;
    expect(fold.kind === "fold" && [fold.id, fold.entries.length]).toEqual(["t", 16]);
  });

  it("keeps the newest steps out of the last fold while it works, and short runs as they are", () => {
    const steps = Array.from({ length: 15 }, (_, i) => step(`s${i}`, i + 1));
    const live = segmentsOf(entriesOf(view(steps, [block("w", "text", 0)], { status: "running" })), true);
    expect(shape(live)).toEqual(["w", "fold 12", "s12 s13 s14"]);
    // Its fold keeps its id as steps arrive, so an open fold stays open.
    const more = segmentsOf(entriesOf(view([...steps, step("s15", 16)], [block("w", "text", 0)], { status: "running" })), true);
    expect([shape(more), more[1]!.kind === "fold" && more[1]!.id]).toEqual([["w", "fold 13", "s13 s14 s15"], "s0"]);
    expect(shape(segmentsOf(entriesOf(view(steps.slice(0, 3), [])), false))).toEqual(["s0 s1 s2"]);
    // Words it writes after its newest steps leave those steps out still; an earlier run folds whole.
    const writing = view(steps, [block("w", "text", 0), block("m", "message", 6), block("end", "text", 20)], { status: "running" });
    expect(shape(segmentsOf(entriesOf(writing), true))).toEqual(["w", "fold 6", "m", "fold 6", "s12 s13 s14 end"]);
  });

  it("leaves its last words out once they are its report", () => {
    const agent = view([step("s1", 0)], [block("w", "text", 1, "All tests pass.")], { report: "All tests pass." });
    expect(shape(segmentsOf(entriesOf(agent), false))).toEqual(["s1"]);
    expect(shape(segmentsOf(entriesOf({ ...agent, report: "Other words." }), false))).toEqual(["s1 w"]);
  });
});
