import type { Message } from "@afar/protocol";
import { createRoot } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { homeEntries } from "../model/home";
import type { AgentSummary } from "../model/types";
import { workSummary } from "../ui/thread/work-summary";
import { AGENT_STEPS, agentDetails, keepUnchanged, mergeAgent } from "./agents";
import { LiveState } from "./live-state";
import type { Outgoing } from "./wire";

type Answer = Extract<Message, { type: "agent.detail" }>;
const T0 = 1_800_000_000_000;
const answer = (more: Partial<Answer>): Answer =>
  ({ v: 1, type: "agent.detail", sessionId: "s", agentId: "a1", rev: 1, status: "running", steps: [], ...more });

afterEach(() => vi.useRealTimers());

describe("mergeAgent", () => {
  it("keeps blocks by id in their order, replaces one that grew, and leaves out a kind it does not know", () => {
    const first = mergeAgent(undefined, answer({ rev: 2,
      steps: [{ stepId: "b1", status: "done", text: "Run the tests", tool: "Bash", seq: 1, command: "npm test" }],
      blocks: [{ blockId: "w", kind: "text", text: "Running", seq: 2 }, { blockId: "th", kind: "thinking", text: "Plan", seq: 0, isCut: true },
        { blockId: "x", kind: "chart", text: "?", seq: 3 }] }), false, T0);
    expect(first.blocks?.map(b => [b.id, b.kind, b.isCut ?? false])).toEqual([["th", "thinking", true], ["w", "text", false]]);
    expect(first.steps[0]).toMatchObject({ id: "b1", title: "Run the tests", seq: 1, command: "npm test" });
    const next = mergeAgent(first, answer({ rev: 4, steps: [],
      blocks: [{ blockId: "w", kind: "text", text: "Running the tests.", seq: 2 },
        { blockId: "m", kind: "message", text: "Check coupons.", seq: 4, at: T0 + 5, from: "main" }] }), false, T0 + 10);
    expect(next.blocks?.map(b => [b.id, b.text, b.from ?? ""])).toEqual([["th", "Plan", ""], ["w", "Running the tests.", ""], ["m", "Check coupons.", "main"]]);
    // An answer with no blocks keeps those held; an older computer sends none at all.
    expect(mergeAgent(next, answer({ rev: 5 }), false).blocks).toBe(next.blocks);
    expect(mergeAgent(undefined, answer({ rev: 1 }), false).blocks).toBe(undefined);
  });

  it("keeps steps by id in the order they started, the newest AGENT_STEPS, and texts until an answer carries new ones", () => {
    const first = mergeAgent(undefined, answer({
      rev: 3, description: "Review", subagentType: "Explore", prompt: "Look.", text: "Reading", cut: ["text"],
      steps: Array.from({ length: AGENT_STEPS + 5 }, (_, i) => ({ stepId: `s${i}`, status: "done", text: `Read f${i}`, tool: "Read" })),
    }), false, T0);
    expect(first.steps).toHaveLength(AGENT_STEPS);
    expect([first.steps[0]!.id, first.skipped]).toEqual(["s5", 5]);
    expect([first.prompt, first.text, first.cut, first.type]).toEqual(["Look.", "Reading", ["text"], "Explore"]);
    const next = mergeAgent(first, answer({ rev: 5, status: "done", report: "All good.", totals: "3 tool uses", endedAt: T0 + 9,
      steps: [{ stepId: "s7", status: "failed", text: "Read f7" }, { stepId: "n1", status: "done", text: "Explore: Dig", tool: "Agent", agentId: "a2" }] }), false, T0 + 10);
    // A step that changed keeps its place and its start; one it did not send keeps its object.
    expect(next.steps[1]).toMatchObject({ id: "s7", status: "failed", tool: "Read", at: T0 });
    expect(next.steps[0]).toBe(first.steps[1]);
    // The new one pushes the oldest out: each surviving step's place plus `skipped` stays the same.
    expect([next.steps.at(-1)!.id, next.steps.at(-1)!.agentId, next.steps[0]!.id, next.skipped]).toEqual(["n1", "a2", "s6", 6]);
    expect([next.prompt, next.text, next.report, next.cut, next.status, next.totals, next.rev]).toEqual(
      ["Look.", "Reading", "All good.", ["text"], "done", "3 tool uses", 5]);
  });
});

describe("keepUnchanged", () => {
  const agent = (id: string, line: string): AgentSummary =>
    ({ id, stepId: `row-${id}`, description: id, status: "running", uses: 1, startedAt: T0, isBackground: false, line });

  it("keeps the object of each agent that did not change, and the list itself when none did", () => {
    const held = [agent("a", "Read x"), agent("b", "Read y")];
    const next = keepUnchanged(held, [agent("a", "Read x"), agent("b", "Grep z")]);
    expect(next[0]).toBe(held[0]);
    expect(next[1]).not.toBe(held[1]);
    expect(keepUnchanged(next, [agent("a", "Read x"), agent("b", "Grep z")])).toBe(next);
    expect(keepUnchanged(next, [agent("b", "Grep z")])).toEqual([next[1]]);
  });
});

describe("agentDetails", () => {
  function opened() {
    const sent: Outgoing[] = [];
    const details = agentDetails(async m => { sent.push(m); });
    return { sent, details };
  }

  it("asks once, then only for what changed, and for the whole texts once asked, from then on", () => createRoot(dispose => {
    const { sent, details } = opened();
    const view = details.open("s", "a1");
    expect(view()).toEqual({ status: "loading" });
    expect(details.receive({ v: 1, type: "agent.detail", sessionId: "s", agentId: "a1", rev: 4, status: "running", steps: [], text: "x", cut: ["text"] })).toBe(true);
    expect(view().status).toBe("ready");
    details.refresh("s", "a1");
    details.refresh("s", "a1", true);
    details.receive({ v: 1, type: "agent.detail", sessionId: "s", agentId: "a1", rev: 6, status: "running", steps: [], text: "xx" });
    details.refresh("s", "a1");
    // An answer older than the one held changes nothing.
    details.receive({ v: 1, type: "agent.detail", sessionId: "s", agentId: "a1", rev: 2, status: "running", steps: [], text: "old" });
    expect(sent).toEqual([
      { type: "agent.get", sessionId: "s", agentId: "a1" },
      { type: "agent.get", sessionId: "s", agentId: "a1", since: 4 },
      { type: "agent.get", sessionId: "s", agentId: "a1", isFull: true },
      { type: "agent.get", sessionId: "s", agentId: "a1", since: 6, isFull: true },
    ]);
    const now = view();
    expect(now.status === "ready" && [now.agent.text, now.agent.cut, now.agent.isFull]).toEqual(["xx", [], true]);
    expect(details.receive({ v: 1, type: "step.detail", sessionId: "s", stepId: "x" })).toBe(false);
    dispose();
  }));

  it("asks again while it waits, says the computer did not answer only after the longer wait, and asks again when opened after that", () => createRoot(dispose => {
    vi.useFakeTimers();
    const { sent, details } = opened();
    const view = details.open("s", "gone");
    // A slow link or a busy session is not a lost one: still loading, and asked again.
    vi.advanceTimersByTime(9_000);
    expect(view()).toEqual({ status: "loading" });
    expect(sent).toHaveLength(2);
    vi.advanceTimersByTime(12_000);
    expect(view()).toEqual({ status: "unavailable" });
    expect(sent).toHaveLength(3);
    details.open("s", "gone");
    expect(sent).toHaveLength(4);
    dispose();
  }));
});

describe("the session's agents on the phone", () => {
  it("come as a list, a row that opens its agent, a quiet line when one ends, and a count on the session", () => {
    const s = new LiveState(undefined, () => {});
    const apply = (m: Record<string, unknown>) => s.apply({ v: 1, ...m } as Message, T0);
    apply({ type: "session.update", session: { sessionId: "s", title: "Review", status: "idle", agents: 2 } });
    // Launched in the background, its call is answered at once: the session stays idle.
    apply({ type: "step.update", sessionId: "s", stepId: "a", status: "done", text: "Explore: Review", tool: "Agent", agentId: "a1" });
    // A later update without the id keeps it.
    apply({ type: "step.update", sessionId: "s", stepId: "a", status: "done", text: "Explore: Review", tool: "Agent", detail: "2 tool uses" });
    apply({ type: "turn.note", sessionId: "s", rowId: "agent:a1:1", kind: "agent", text: "Review", status: "done", detail: "2 tool uses", agentId: "a1" });
    apply({ type: "agents.update", sessionId: "s", agents: [
      { agentId: "a1", stepId: "a", description: "Review", status: "done", startedAt: T0, uses: 2, endedAt: T0 + 5, totals: "2 tool uses" },
      { agentId: "a2", stepId: "b", description: "Docs", status: "running", startedAt: T0, uses: 1, line: "Read a.md", isBackground: true }] });
    const rows = s.thread("s")[0]();
    expect(rows.map(r => (r.kind === "step" ? [r.id, r.status, r.agentId] : r.kind === "note" ? [r.note, r.status, r.agentId, r.detail] : [r.kind])))
      .toEqual([["a", "done", "a1"], ["agent", "done", "a1", "2 tool uses"]]);
    expect(s.agents("s")[0]().map(a => [a.id, a.status, a.isBackground, a.line ?? a.totals])).toEqual([
      ["a1", "done", false, "2 tool uses"], ["a2", "running", true, "Read a.md"]]);
    expect(s.sessions()[0]!.agents).toBe(2);
    expect(homeEntries(s.sessions(), []).map(e => [e.state, e.agents])).toEqual([["idle", 2]]);
    // Ended, a session says nothing of agents; hidden, it forgets them.
    apply({ type: "session.update", session: { sessionId: "s", title: "Review", status: "ended", agents: 1 } });
    expect(s.sessions()[0]!.agents).toBe(undefined);
    apply({ type: "session.update", session: { sessionId: "s", title: "Review", status: "hidden" } });
    expect(s.agents("s")[0]()).toEqual([]);
  });

  it("come with the commands left running in the background, counted on the session and its home row while its turn is over", () => {
    const s = new LiveState(undefined, () => {});
    const apply = (m: Record<string, unknown>) => s.apply({ v: 1, ...m } as Message, T0);
    apply({ type: "session.update", session: { sessionId: "s", title: "Build", status: "idle", agents: 1, background: 2 } });
    const tasks = [
      { taskId: "b1", label: "Run the test suite", kind: "command", status: "running", startedAt: T0 },
      { taskId: "m1", label: "Watch the build log", kind: "monitor", status: "running", startedAt: T0 + 1 },
      { taskId: "b0", label: "Install packages", kind: "command", status: "done", startedAt: T0 - 9, endedAt: T0 - 2 }];
    apply({ type: "agents.update", sessionId: "s", agents: [
      { agentId: "a1", stepId: "a", description: "Docs", status: "running", startedAt: T0, uses: 1, isBackground: true }], background: tasks });
    const held = s.background("s")[0]();
    expect(held.map(b => [b.id, b.label, b.kind, b.status, b.endedAt ?? 0])).toEqual([
      ["b1", "Run the test suite", "command", "running", 0], ["m1", "Watch the build log", "monitor", "running", 0],
      ["b0", "Install packages", "command", "done", T0 - 2]]);
    expect(homeEntries(s.sessions(), []).map(e => [e.state, e.agents, e.background])).toEqual([["idle", 1, 2]]);
    expect(workSummary(1, 2)).toBe("1 agent working · 2 commands in the background");
    expect([workSummary(0, 1), workSummary(3, 0), workSummary(0, 0)]).toEqual(["1 command in the background", "3 agents working", ""]);
    // A list that changed one task keeps the others' objects; one without tasks has none.
    apply({ type: "agents.update", sessionId: "s", agents: [], background: [{ ...tasks[0], status: "done", endedAt: T0 + 9 }, tasks[1], tasks[2]] });
    expect([s.background("s")[0]()[1], s.background("s")[0]()[0]!.status]).toEqual([held[1], "done"]);
    apply({ type: "agents.update", sessionId: "s", agents: [] });
    expect(s.background("s")[0]()).toEqual([]);
    // Ended, a session says nothing of them; hidden, it forgets them.
    apply({ type: "session.update", session: { sessionId: "s", title: "Build", status: "ended", background: 1 } });
    expect(s.sessions()[0]!.background).toBe(undefined);
    apply({ type: "agents.update", sessionId: "s", agents: [], background: tasks });
    apply({ type: "session.update", session: { sessionId: "s", title: "Build", status: "hidden" } });
    expect(s.background("s")[0]()).toEqual([]);
  });
});
