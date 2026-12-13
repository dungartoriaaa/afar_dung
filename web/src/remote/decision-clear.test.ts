import type { Message } from "@afar/protocol";
import { describe, expect, it } from "vitest";

import { homeEntries, needsYou } from "../model/home";
import { LiveState } from "./live-state";
import { noticeTag, settledDecisionTags } from "./settled-notices";

// A question or decision ends on every phone at once, wherever it ended: its card,
// the session under "Needs you", the thread header's "Waiting for you" and its
// notification all go, on the phone that answered and on every other one.

const T0 = 1_800_000_000_000;
const QUESTION = { header: "Chrome", question: "Which Chrome profile should Claude use?", multiSelect: false,
  options: [{ label: "Work" }, { label: "Personal" }] };

function phone() {
  const s = new LiveState(undefined, () => {});
  const apply = (m: Record<string, unknown>, at = T0) => s.apply({ v: 1, ...m } as Message, at);
  apply({ type: "session.update", session: { sessionId: "d", title: "Browse", status: "working" } });
  const ask = (decisionId = "q") => apply({ type: "decision.request", sessionId: "d", decisionId, kind: "question",
    text: QUESTION.question, questions: [QUESTION], tool: "AskUserQuestion", choices: [{ choiceId: "answer", label: "Submit answers" }] });
  /** What this phone shows of the session: its card, whether it is under Needs you, its header line, and whether its notification is settled. */
  const shown = () => ({
    cards: s.waiting().map(d => d.id),
    needsYou: needsYou(homeEntries(s.sessions(), [])).map(e => e.id),
    header: s.sessions()[0]?.activity,
    isSettled: settledDecisionTags(s.sessions(), s.waiting()).has(noticeTag("d", "decision")),
  });
  return { s, apply, ask, shown };
}

const ASKING = { cards: ["q"], needsYou: ["d"], header: "Waiting for you", isSettled: false };
const CLEAR = { cards: [], needsYou: [], header: "Working", isSettled: true };

describe("a decision answered anywhere", () => {
  it("answered on the computer, dismissed there or withdrawn when its time was up, clears this phone", () => {
    const p = phone();
    p.ask();
    expect(p.shown()).toEqual(ASKING);
    p.apply({ type: "decision.resolved", sessionId: "d", decisionId: "q", answeredBy: "computer" });
    expect(p.shown()).toEqual(CLEAR);
  });

  it("answered on this phone clears it at once, and on the other phone with the computer's word", () => {
    const answering = phone(), other = phone();
    answering.ask();
    other.ask();
    // What the app does as it sends the answer (live.ts answer).
    answering.s.resolveDecision("d", "q");
    expect(answering.shown()).toEqual(CLEAR);
    expect(other.shown()).toEqual(ASKING);
    other.apply({ type: "decision.resolved", sessionId: "d", decisionId: "q", answeredBy: "phone" });
    expect(other.shown()).toEqual(CLEAR);
  });

  it("a copy of its request arriving after its end, the long way round, asks nothing", () => {
    const p = phone();
    p.ask();
    p.apply({ type: "decision.resolved", sessionId: "d", decisionId: "q", answeredBy: "computer" });
    p.ask();
    expect(p.shown()).toEqual(CLEAR);
    // A new decision still asks.
    p.ask("q2");
    expect(p.shown()).toEqual({ ...ASKING, cards: ["q2"] });
  });

  it("keeps a phone answer settled if a repeated request arrives before the computer confirms it", () => {
    const p = phone();
    p.ask("first");
    p.ask("second");
    p.s.resolveDecision("d", "second");
    p.ask("second");
    expect(p.shown()).toEqual({ ...ASKING, cards: ["first"] });
  });

  it("whose resolution never came is dropped by the next list or update that says the session no longer waits", () => {
    for (const word of ["list", "update"] as const) {
      const p = phone();
      p.ask();
      const session = { sessionId: "d", title: "Browse", status: "working" };
      if (word === "list") p.apply({ type: "session.list", sessions: [session] });
      else p.apply({ type: "session.update", session });
      expect(p.shown()).toEqual(CLEAR);
    }
  });

  it("clears the header too when the computer's word that the session works again comes before the resolution", () => {
    // The usual order: the session's update leaves on its own link at once, the resolution after it by the relay.
    const p = phone();
    p.ask();
    p.apply({ type: "session.update", session: { sessionId: "d", title: "Browse", status: "working" } });
    p.apply({ type: "decision.resolved", sessionId: "d", decisionId: "q", answeredBy: "computer" });
    expect(p.shown()).toEqual(CLEAR);
    // A step's own line still carries on through an update that says the session works.
    p.apply({ type: "step.update", sessionId: "d", stepId: "s1", tool: "Bash", status: "running", text: "npm test" });
    p.apply({ type: "session.update", session: { sessionId: "d", title: "Browse", status: "working" } });
    expect(p.shown().header).toBe("npm test");
  });

  it("goes with its session when the session ends while it waits", () => {
    const p = phone();
    p.ask();
    p.apply({ type: "session.update", session: { sessionId: "d", title: "Browse", status: "ended" } });
    expect(p.shown()).toEqual({ cards: [], needsYou: [], header: "Ended", isSettled: true });
  });
});
