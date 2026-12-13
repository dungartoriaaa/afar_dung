import type { Message } from "@afar/protocol";
import { describe, expect, it } from "vitest";

import { LiveState } from "./live-state";

// The thread's revision (protocol `rev`): a phone that misses a row reads the
// thread again; one in step asks nothing. And prompts sent from both sides in
// the same moment show in the order the computer ran them, once each.

const T0 = 1_800_000_000_000;

function phone() {
  const s = new LiveState(undefined, () => {});
  const stale: string[] = [];
  s.onStale = id => stale.push(id);
  const apply = (m: Record<string, unknown>) => s.apply({ v: 1, ...m } as Message, T0);
  const step = (stepId: string, rev: number) => apply({ type: "step.update", sessionId: "d", stepId, status: "running", text: "Run", rev });
  const summary = (rev: number, status = "working") => apply({ type: "session.update", session: { sessionId: "d", title: "Docs", status, rev } });
  return { s, stale, apply, step, summary };
}

describe("thread revisions", () => {
  it("ask nothing while each row follows the last, and a summary is not ahead", () => {
    const { s, stale, step, summary } = phone();
    summary(100);
    step("a", 101);
    step("b", 102);
    summary(102, "idle");
    expect([stale, s.revision("d")]).toEqual([[], 102]);
  });

  it("read the thread again when the computer's list says the session went on past it, as another tab took those rows", () => {
    // Two tabs of one device: the other one read and acknowledged what the relay kept while both were away.
    const behind = phone();
    behind.summary(100);
    behind.step("a", 101);
    const list = (rev: number, status = "idle") => behind.apply({ type: "session.list", sessions: [{ sessionId: "d", title: "Docs", status, rev }] });
    list(101);
    expect(behind.stale).toEqual([]);
    list(104);
    expect([behind.stale, behind.s.revision("d")]).toEqual([["d"], 104]);
    // An ended session is read as a closed conversation, not checked here.
    const ended = phone();
    ended.summary(100);
    ended.apply({ type: "session.list", sessions: [{ sessionId: "d", title: "Docs", status: "ended", rev: 104 }] });
    expect(ended.stale).toEqual([]);
  });

  it("read the thread again when a row was skipped, or the turn's summary is ahead of what came", () => {
    const skipped = phone();
    skipped.summary(100);
    skipped.step("a", 101);
    skipped.step("c", 103);
    expect(skipped.stale).toEqual(["d"]);
    const behind = phone();
    behind.summary(100);
    behind.step("a", 101);
    behind.summary(104, "idle");
    expect(behind.stale).toEqual(["d"]);
  });

  it("take a page's revision, with what was sent meanwhile given again after it, and check only once it ends", () => {
    const { s, stale, apply, step, summary } = phone();
    summary(100);
    step("a", 101);
    apply({ type: "history.start", sessionId: "d", rev: 105 });
    step("b", 107);
    step("b", 106);
    summary(107, "idle");
    step("c", 108);
    expect([stale, s.revision("d")]).toEqual([[], 108]);
  });

  it("read again after a mirror that started over counts from somewhere else", () => {
    const { stale, step, summary } = phone();
    summary(100);
    step("a", 101);
    step("b", 5_000);
    expect(stale).toEqual(["d"]);
  });
});

describe("prompts from both sides in the same second", () => {
  it("show in the order the computer ran them, once each", () => {
    const { s, apply, summary } = phone();
    summary(100, "idle");
    s.addOwnPrompt("d", "p1", "From the phone");
    apply({ type: "turn.start", sessionId: "d", turnId: "t1", text: "From the computer", from: "computer" });
    apply({ type: "turn.delta", sessionId: "d", rowId: "t1:0", text: "Done." });
    apply({ type: "turn.start", sessionId: "d", turnId: "t2", text: "From the phone", from: "phone" });
    expect(s.thread("d")[0]().map(r => r.id)).toEqual(["t1", "t1:0", "t2"]);
  });

  it("keep a phone prompt in place when the computer ran it first", () => {
    const { s, apply, summary } = phone();
    summary(100, "idle");
    s.addOwnPrompt("d", "p1", "From the phone");
    apply({ type: "turn.start", sessionId: "d", turnId: "t1", text: "From the phone", from: "phone" });
    apply({ type: "turn.delta", sessionId: "d", rowId: "t1:0", text: "Done." });
    expect(s.thread("d")[0]().map(r => r.id)).toEqual(["t1", "t1:0"]);
  });
});
