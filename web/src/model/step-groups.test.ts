import { describe, expect, it } from "vitest";

import { groupSteps, stepsId } from "./step-groups";
import type { ThreadItem } from "./types";

const T0 = 1_800_000_000_000;
const user = (id: string): ThreadItem => ({ kind: "user", id, text: id, at: T0, from: "phone" });
const claude = (id: string): ThreadItem => ({ kind: "claude", id, markdown: id, at: T0 });
const think = (id: string): ThreadItem => ({ kind: "thinking", id, text: id, at: T0 });
const step = (id: string, status: "running" | "done" = "done"): ThreadItem => ({ kind: "step", id, tool: "Bash", title: id, status, at: T0 });
const sent = (id: string): ThreadItem => ({ kind: "step", id, tool: "SendUserFile", title: id, status: "done", at: T0, sent: { files: [] } as never });
const shape = (items: ThreadItem[]) => items.map(item => (item.kind === "steps" ? `[${item.items.map(s => s.id).join(",")}]` : item.id));

describe("runs of tool rows", () => {
  it("draws the steps between Claude's words as one line at the first step, its thoughts left in view", () => {
    const items = [user("u1"), think("t1"), step("s1"), think("t2"), step("s2"), step("s3"), think("t3"), claude("c1"), step("s4")];
    expect(shape(groupSteps(items, new Map()))).toEqual(["u1", "t1", "[s1,s2,s3]", "t2", "t3", "c1", "[s4]"]);
  });

  it("keeps a run's id and object while it grows, and reuses it while nothing in it changed", () => {
    const cache = new Map<string, ThreadItem>();
    const s1 = step("s1", "running");
    const one = groupSteps([user("u1"), s1], cache)[1]!;
    const s2 = step("s2", "running");
    const two = groupSteps([user("u1"), s1, think("t1"), s2], cache)[1]!;
    expect(one.id).toBe(stepsId("s1"));
    expect(two.id).toBe(one.id);
    expect(groupSteps([user("u1"), s1, think("t1"), s2], cache)[1]).toBe(two);
  });

  it("keeps subagents' rows in view beside the run, as its thoughts", () => {
    const agent = (id: string): ThreadItem => ({ kind: "step", id, tool: "Agent", title: id, status: "running", at: T0 });
    const items = [user("u1"), step("s1"), agent("a1"), agent("a2"), step("s2"), think("t1"), step("s3")];
    expect(shape(groupSteps(items, new Map()))).toEqual(["u1", "[s1,s2,s3]", "a1", "a2", "t1"]);
  });

  it("never folds away files Claude sent the person, and runs end at them, at prompts and at words", () => {
    const items = [step("s1"), sent("f1"), step("s2"), user("u2"), step("s3")];
    expect(shape(groupSteps(items, new Map()))).toEqual(["[s1]", "f1", "[s2]", "u2", "[s3]"]);
  });
});
