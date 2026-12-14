import type { Message } from "@afar/protocol";
import { describe, expect, it } from "vitest";

import { LiveState } from "./live-state";

type Summary = Extract<Message, { type: "session.update" }>["session"];

const T0 = 1_800_000_000_000;

function state() {
  const s = new LiveState(undefined, () => {});
  const apply = (m: Record<string, unknown>, at = T0) => s.apply({ v: 1, ...m } as Message, at);
  const summary = (status: string, more: Partial<Summary> = {}) =>
    apply({ type: "session.update", session: { sessionId: "d", title: "Docs", status, ...more } });
  const rows = () => s.thread("d")[0]().map(r => (r.kind === "thinking" ? [r.id, r.took] : [r.id]));
  return { s, apply, summary, rows };
}

describe("hidden sessions", () => {
  it("leave with their thread, queue, waiting decision and task list, and come back empty", () => {
    const { s, apply, summary } = state();
    summary("working");
    apply({ type: "turn.start", sessionId: "d", turnId: "t1", text: "go", from: "computer" });
    apply({ type: "tasks.update", sessionId: "d", tasks: [{ taskId: "1", text: "Plan", status: "pending" }] });
    apply({ type: "decision.request", sessionId: "d", decisionId: "x", kind: "command", text: "ls", choices: [] });
    s.addOwnPrompt("d", "p1", "and then");
    summary("hidden");
    expect([s.sessions(), s.thread("d")[0](), s.queue("d")[0](), s.waiting(), s.tasks("d")[0]()]).toEqual([[], [], [], [], []]);
    summary("idle");
    expect(s.sessions().map(x => x.id)).toEqual(["d"]);
    expect(s.thread("d")[0]()).toEqual([]);
  });
});

describe("deleted sessions", () => {
  it("leave with their thread, and its process's last word or an older list never brings them back to be found", () => {
    const { s, apply, summary } = state();
    summary("working");
    apply({ type: "turn.start", sessionId: "d", turnId: "t1", text: "go", from: "computer" });
    s.drop("d");
    expect([s.sessions(), s.thread("d")[0]()]).toEqual([[], []]);
    summary("ended");
    apply({ type: "session.list", sessions: [{ sessionId: "d", title: "Docs", status: "ended" }] });
    expect(s.sessions()).toEqual([]);
    expect(s.snapshot().sessions).toEqual([]);
    apply({ type: "turn.delta", sessionId: "d", rowId: "late", text: "old output" });
    apply({ type: "decision.request", sessionId: "d", decisionId: "late", kind: "command", text: "ls", choices: [] });
    expect([s.thread("d")[0](), s.waiting(), s.snapshot().waiting]).toEqual([[], [], []]);
  });
});

describe("a resolved decision", () => {
  it("puts a waiting session back to work", () => {
    const { s, apply, summary } = state();
    summary("working");
    apply({ type: "decision.request", sessionId: "d", decisionId: "x", kind: "command", text: "ls", choices: [] });
    apply({ type: "decision.resolved", sessionId: "d", decisionId: "x", answeredBy: "phone" });
    expect(s.sessions()[0]?.state).toBe("working");
  });

  it("leaves a session idle when its turn ended before the word came", () => {
    const { s, apply, summary } = state();
    summary("working");
    apply({ type: "decision.request", sessionId: "d", decisionId: "x", kind: "command", text: "ls", choices: [] });
    summary("idle");
    apply({ type: "decision.resolved", sessionId: "d", decisionId: "x", answeredBy: "phone" });
    expect(s.sessions()[0]?.state).toBe("idle");
  });
});

describe("a question from the computer", () => {
  const question = { header: "Relay", question: "Move?", multiSelect: false, options: [{ label: "No" }, { label: "Yes, move" }] };

  it("keeps option previews and the computer's support for notes in the form", () => {
    const { s, apply, summary } = state();
    summary("idle");
    const options = [{ label: "Stay", preview: "local\n  app.db" }];
    apply({ type: "decision.request", sessionId: "d", decisionId: "p", kind: "question", text: "Move?", choices: [],
      questions: [{ ...question, options, acceptsNotes: true }] });
    const d = s.waiting()[0];
    expect(d?.kind === "question" && d.questions[0]).toMatchObject({ acceptsNotes: true, options });
  });

  it("is one to answer here, or with the mark one only shown here and answered on the computer", () => {
    const { s, apply, summary } = state();
    summary("idle");
    apply({ type: "decision.request", sessionId: "d", decisionId: "a", kind: "question", text: "Move?", questions: [question],
      choices: [{ choiceId: "answer", label: "Submit answers" }] });
    apply({ type: "decision.request", sessionId: "d", decisionId: "s", kind: "question", text: "Move?", questions: [question],
      choices: [], isComputerOnly: true });
    expect(s.waiting().map(d => [d.id, d.kind, "isComputerOnly" in d && d.isComputerOnly, "choices" in d && d.choices.length]))
      .toEqual([["s", "question", true, 0], ["a", "question", false, 1]]);
    // Either way the session waits on the person, so it is listed under Needs you.
    expect(s.sessions()[0]?.state).toBe("waiting");
  });

  it("only shown here keeps the Cancel the computer offers, the one thing this phone may send for it", () => {
    const { s, apply, summary } = state();
    summary("idle");
    apply({ type: "decision.request", sessionId: "d", decisionId: "c", kind: "question", text: "Move?", questions: [question],
      choices: [{ choiceId: "decline", label: "Cancel" }], isComputerOnly: true });
    expect(s.waiting().map(d => ["isComputerOnly" in d && d.isComputerOnly, "choices" in d && d.choices.map(c => c.id)]))
      .toEqual([[true, ["decline"]]]);
  });
});

describe("the turn a stop names", () => {
  it("is the newest prompt row shown, a prompt taken in mid-turn included, and none while an own prompt has no turn yet", () => {
    const { s, apply, summary } = state();
    expect(s.shownTurn("d")).toBe(undefined);
    summary("working");
    apply({ type: "turn.start", sessionId: "d", turnId: "t1", text: "go", from: "computer" });
    apply({ type: "turn.delta", sessionId: "d", rowId: "t1:0", text: "On it." });
    expect(s.shownTurn("d")).toBe("t1");
    // Queued while it works: not a row yet, so the stop still names t1.
    s.addOwnPrompt("d", "p1", "and the docs");
    expect(s.shownTurn("d")).toBe("t1");
    apply({ type: "turn.start", sessionId: "d", turnId: "t1:prompt:1", text: "and the docs", from: "phone" });
    expect(s.shownTurn("d")).toBe("t1:prompt:1");
    summary("idle");
    s.addOwnPrompt("d", "p2", "next");
    expect(s.shownTurn("d")).toBe(undefined);
    apply({ type: "turn.start", sessionId: "d", turnId: "t2", text: "next", from: "phone" });
    expect(s.shownTurn("d")).toBe("t2");
  });
});

describe("thinking time", () => {
  it("is set by Claude's next row, not by a prompt that joins mid-thought", () => {
    const { apply, rows } = state();
    apply({ type: "turn.start", sessionId: "d", turnId: "t1", text: "go", from: "computer" }, T0);
    apply({ type: "turn.delta", sessionId: "d", rowId: "t1:think", kind: "thinking", text: "hmm" }, T0);
    apply({ type: "turn.start", sessionId: "d", turnId: "t1:prompt:1", text: "also this", from: "phone" }, T0 + 2_000);
    apply({ type: "turn.delta", sessionId: "d", rowId: "t1:0", text: "Done." }, T0 + 5_000);
    expect(rows()).toEqual([["t1"], ["t1:think", 5], ["t1:prompt:1"], ["t1:0"]]);
  });

  it("times the first of two thoughts in a row", () => {
    const { apply, rows } = state();
    apply({ type: "turn.delta", sessionId: "d", rowId: "a", kind: "thinking", text: "one" }, T0);
    apply({ type: "turn.delta", sessionId: "d", rowId: "b", kind: "thinking", text: "two" }, T0 + 3_000);
    expect(rows()).toEqual([["a", 3], ["b", undefined]]);
  });

  it("is never set for a thought a stopped turn left open, nor for one loaded from history", () => {
    const { apply, summary, rows } = state();
    summary("working");
    apply({ type: "turn.delta", sessionId: "d", rowId: "t1:think", kind: "thinking", text: "hmm" }, T0);
    summary("idle");
    apply({ type: "turn.delta", sessionId: "d", rowId: "t2:0", text: "Later." }, T0 + 600_000);
    expect(rows()).toEqual([["t1:think", 0], ["t2:0"]]);

    apply({ type: "history.start", sessionId: "d" });
    apply({ type: "turn.delta", sessionId: "d", rowId: "h:think", kind: "thinking", text: "old" }, T0);
    apply({ type: "turn.delta", sessionId: "d", rowId: "h:0", text: "Old answer." }, T0 + 9_000);
    summary("idle");
    expect(rows()).toEqual([["h:think", undefined], ["h:0"]]);
  });
});

describe("task lists", () => {
  it("are replaced whole per session and kept in the snapshot", () => {
    const { s, apply, summary } = state();
    summary("working");
    apply({ type: "tasks.update", sessionId: "d", tasks: [{ taskId: "1", text: "Plan", status: "in_progress" }, { taskId: "2", text: "Ship", status: "odd" }] });
    expect(s.tasks("d")[0]()).toEqual([{ id: "1", text: "Plan", status: "in_progress" }, { id: "2", text: "Ship", status: "pending" }]);
    expect(s.snapshot().tasks).toEqual({ d: s.tasks("d")[0]() });
    apply({ type: "tasks.update", sessionId: "d", tasks: [] });
    expect([s.tasks("d")[0](), s.snapshot().tasks]).toEqual([[], {}]);
    expect(new LiveState({ ...s.snapshot(), tasks: { d: [{ id: "9", text: "Cached", status: "pending" }] } }, () => {}).tasks("d")[0]()).toHaveLength(1);
  });

  it("draw each change as the running turn's card in order, a finished card staying with its turn and history rebuilding each turn's card", () => {
    const { s, apply, summary } = state();
    summary("working");
    const list = (...items: [string, string][]) => ({ type: "tasks.update", sessionId: "d",
      tasks: items.map(([taskId, status]) => ({ taskId, text: "Step " + taskId, status })) });
    const states = () => s.thread("d")[0]().flatMap(r => (r.kind === "tasks" ? [r.id + "=" + r.tasks.map(t => t.status[0]).join("")] : []));
    const seen: string[][] = [];
    apply({ type: "turn.start", sessionId: "d", turnId: "t1", text: "Fix totals", from: "computer" });
    // As the mod sends them: an update_plan plan, `advance`, `done`/`start`, `advance`.
    for (const m of [
      list(["plan-1", "in_progress"], ["plan-2", "pending"], ["plan-3", "pending"]),
      list(["plan-1", "completed"], ["plan-2", "in_progress"], ["plan-3", "pending"]),
      list(["plan-1", "completed"], ["plan-2", "completed"], ["plan-3", "in_progress"]),
      list(["plan-1", "completed"], ["plan-2", "completed"], ["plan-3", "completed"]),
    ]) {
      apply(m);
      apply({ type: "step.update", sessionId: "d", stepId: "s" + seen.length, status: "done", text: "Read" });
      seen.push(states());
    }
    // The next turn's task tools: TaskCreate, then TaskUpdate to in progress and done.
    apply({ type: "turn.start", sessionId: "d", turnId: "t2", text: "Docs", from: "computer" });
    for (const m of [list(["1", "pending"]), list(["1", "in_progress"]), list(["1", "completed"])]) {
      apply(m);
      seen.push(states());
    }
    expect(seen).toEqual([
      ["tasks:t1=ipp"], ["tasks:t1=cip"], ["tasks:t1=cci"], ["tasks:t1=ccc"],
      ["tasks:t1=ccc", "tasks:t2=p"], ["tasks:t1=ccc", "tasks:t2=i"], ["tasks:t1=ccc", "tasks:t2=c"],
    ]);
    // A history page sends each turn's card after its rows: the same cards come back in their places.
    apply({ type: "history.start", sessionId: "d" });
    apply({ type: "turn.start", sessionId: "d", turnId: "t1", text: "Fix totals", from: "computer" });
    apply(list(["plan-1", "completed"], ["plan-2", "completed"], ["plan-3", "completed"]));
    apply({ type: "turn.start", sessionId: "d", turnId: "t2", text: "Docs", from: "computer" });
    apply(list(["1", "completed"]));
    summary("idle");
    expect(states()).toEqual(["tasks:t1=ccc", "tasks:t2=c"]);
  });
});

describe("session rows", () => {
  it("keep the last reply until a newer one, and take change counts and a limit stop from each summary", () => {
    const { s, summary } = state();
    summary("idle", { lastReply: "All tests pass.", changes: { files: 2, added: 42, removed: 7 }, limitStop: { kind: "five_hour", resetsAt: T0 } });
    expect(s.sessions()[0]).toMatchObject({ lastReply: "All tests pass.", changes: { files: 2, added: 42, removed: 7 }, limitStop: { kind: "five_hour", resetsAt: T0 } });
    summary("working");
    const row = s.sessions()[0]!;
    expect([row.lastReply, row.changes, row.limitStop]).toEqual(["All tests pass.", undefined, undefined]);
  });

  it("carry the Chrome profile the session uses and whether it answers, until a summary names none", () => {
    const { s, summary } = state();
    summary("idle", { chrome: { profile: "Work", isConnected: true } });
    expect(s.sessions()[0]?.chrome).toEqual({ profile: "Work", isConnected: true });
    summary("working", { chrome: { profile: "Work", isConnected: false } });
    expect(s.sessions()[0]?.chrome).toEqual({ profile: "Work", isConnected: false });
    summary("idle");
    expect(s.sessions()[0]?.chrome).toBe(undefined);
  });

  it("carry the computer's word that Remote Control also shows the session on the Claude account, until a summary drops it", () => {
    const { s, summary } = state();
    summary("idle", { alsoVisible: true });
    expect(s.sessions()[0]?.alsoVisible).toBe(true);
    summary("working");
    expect(s.sessions()[0]?.alsoVisible).toBe(undefined);
  });

  it("say when the session's Claude Code reads waiting messages only as the turn ends", () => {
    const { s, summary } = state();
    summary("working", { waitsForTurn: true });
    expect(s.sessions()[0]?.waitsForTurn).toBe(true);
    summary("idle");
    expect(s.sessions()[0]?.waitsForTurn).toBe(undefined);
  });
});

describe("plan usage", () => {
  it("keeps every window the account has, in Claude's order", async () => {
    const { planUsage } = await import("./live");
    expect(planUsage([])).toBe(undefined);
    const week = { kind: "seven_day", percentUsed: 46, resetsAt: T0 + 5 * 86_400_000 };
    expect(planUsage([week], T0)).toEqual({ limits: [week] });
    const both = [week, { kind: "spend_limit", percentUsed: 104 }, { kind: "five_hour", percentUsed: 62, resetsAt: T0 + 3_600_000 }];
    expect(planUsage(both, T0)?.limits.map(l => l.kind)).toEqual(["five_hour", "seven_day", "spend_limit"]);
  });

  it("shows only the week for an account that has only the week, and both for one with both", async () => {
    const { planUsage } = await import("./live");
    const week = { kind: "seven_day", percentUsed: 46, resetsAt: T0 + 5 * 86_400_000 };
    const fiveHour = { kind: "five_hour", percentUsed: 62, resetsAt: T0 + 3_600_000 };
    expect(planUsage([week], T0)?.limits.map(l => l.kind)).toEqual(["seven_day"]);
    expect(planUsage([week, fiveHour], T0)?.limits.map(l => l.kind)).toEqual(["five_hour", "seven_day"]);
  });

  it("follows the windows each reading has when one appears or goes, as after an account switch", async () => {
    const { planUsage } = await import("./live");
    const week = { kind: "seven_day", percentUsed: 46, resetsAt: T0 + 5 * 86_400_000 };
    const fiveHour = { kind: "five_hour", percentUsed: 62, resetsAt: T0 + 3_600_000 };
    const readings = [[week], [fiveHour, week], [week], []];
    expect(readings.map(limits => planUsage(limits, T0)?.limits.map(l => l.kind))).toEqual([["seven_day"], ["five_hour", "seven_day"], ["seven_day"], undefined]);
  });

  it("keeps a kind it does not know after the known ones, as sent", async () => {
    const { planUsage } = await import("./live");
    const limits = [{ kind: "seven_day_opus", percentUsed: 20 }, { kind: "seven_day", percentUsed: 46 }];
    expect(planUsage(limits, T0)?.limits).toEqual([{ kind: "seven_day", percentUsed: 46 }, { kind: "seven_day_opus", percentUsed: 20 }]);
  });

  it("leaves out a window whose reset time has passed", async () => {
    const { planUsage } = await import("./live");
    const limits = [{ kind: "five_hour", percentUsed: 100, resetsAt: T0 }, { kind: "seven_day", percentUsed: 55, resetsAt: T0 + 86_400_000 }];
    expect(planUsage(limits, T0 - 1)?.limits).toHaveLength(2);
    expect(planUsage(limits, T0)).toEqual({ limits: [{ kind: "seven_day", percentUsed: 55, resetsAt: T0 + 86_400_000 }] });
    expect(planUsage(limits.slice(0, 1), T0)).toBe(undefined);
  });
});

describe("a summary that repeats what was shown", () => {
  it("keeps the session's time, so a resync or a history page's end never marks it unread or moves it", () => {
    const { s, summary, apply } = state();
    const at = () => s.sessions()[0]!.updatedAt;
    summary("idle", { lastReply: "Done." });
    expect(at()).toBe(T0);
    apply({ type: "session.update", session: { sessionId: "d", title: "Docs", status: "idle", lastReply: "Done." } }, T0 + 60_000);
    expect(at()).toBe(T0);
    // A new reply is news.
    apply({ type: "session.update", session: { sessionId: "d", title: "Docs", status: "idle", lastReply: "Shipped." } }, T0 + 90_000);
    expect(at()).toBe(T0 + 90_000);
    apply({ type: "session.update", session: { sessionId: "d", title: "Docs", status: "working", lastReply: "Shipped." } }, T0 + 95_000);
    expect(at()).toBe(T0 + 95_000);
  });
});

describe("a session's activity and seen mark", () => {
  it("are the computer's, kept through a summary without them, and a seen mark never goes back", () => {
    const { s, summary } = state();
    summary("idle", { activeAt: T0 - 3_600_000, seenAt: T0 - 7_200_000 });
    summary("idle", { activeAt: T0 - 3_600_000, seenAt: T0 - 3_600_000 });
    summary("idle", { seenAt: T0 - 7_200_000 });
    expect([s.sessions()[0]!.activeAt, s.sessions()[0]!.seenAt]).toEqual([T0 - 3_600_000, T0 - 3_600_000]);
  });

  it("reads a checklist step its interrupted turn left as stopped", () => {
    const { s, apply } = state();
    apply({ type: "tasks.update", sessionId: "d", tasks: [{ taskId: "1", text: "Plan", status: "completed" },
      { taskId: "2", text: "Build", status: "stopped" }, { taskId: "3", text: "Ship", status: "later" }] });
    expect(s.tasks("d")[0]().map(task => task.status)).toEqual(["completed", "stopped", "pending"]);
  });
});

describe("ended sessions", () => {
  it("stay listed for a week after their last change, then go with their threads", () => {
    const day = 86_400_000;
    const ended = (id: string, updatedAt: number) => ({ id, title: id, folder: "", surface: "cli" as const, accountId: "", state: "ended" as const, activity: "", updatedAt });
    const now = Date.now();
    const s = new LiveState({ sessions: [ended("old", now - 8 * day), ended("new", now - day)], threads: { old: [], new: [] }, waiting: [] }, () => {});
    expect(s.sessions().map(x => x.id)).toEqual(["new"]);
    expect(s.snapshot().threads).toEqual({ new: [] });
    s.apply({ v: 1, type: "session.list", sessions: [] } as Message, now + 7 * day);
    expect(s.sessions()).toEqual([]);
  });

  it("whose process is gone show as ended from the list, drop their decision and keep the time they ended", () => {
    const { s, apply } = state();
    const list = (status: string, at: number) =>
      apply({ type: "session.list", sessions: [{ sessionId: "d", title: "Docs", status }, { sessionId: "e", title: "Live", status: "idle" }] }, at);
    list("working", T0);
    apply({ type: "decision.request", sessionId: "d", decisionId: "x", kind: "command", text: "ls", choices: [] });
    list("ended", T0 + 200_000);
    list("ended", T0 + 230_000);
    const shown = () => s.sessions().map(x => [x.id, x.state, x.updatedAt]);
    // "e" was listed idle each time, with nothing new: it keeps the time it was first seen so.
    expect(shown()).toEqual([["e", "idle", T0], ["d", "ended", T0 + 200_000]]);
    expect(s.waiting()).toEqual([]);
    // The computer dropped it a day later: the phone keeps it as ended, as after a clean exit.
    apply({ type: "session.list", sessions: [{ sessionId: "e", title: "Live", status: "idle" }] }, T0 + 86_600_000);
    expect(s.sessions().map(x => [x.id, x.state])).toEqual([["e", "idle"], ["d", "ended"]]);
  });
});

describe("earlier history", () => {
  it("keeps the older rows a shorter page leaves out, and the objects of rows that read the same", () => {
    const { s, apply, summary, rows } = state();
    summary("idle");
    apply({ type: "history.start", sessionId: "d", hasMore: true });
    apply({ type: "turn.start", sessionId: "d", turnId: "t1", text: "oldest", from: "computer" });
    apply({ type: "turn.start", sessionId: "d", turnId: "t2", text: "older", from: "computer" });
    apply({ type: "turn.start", sessionId: "d", turnId: "t3", text: "newest", from: "computer" });
    summary("idle");
    const before = s.thread("d")[0]();
    // Read again from the first page only, as after time away: t1 is older than the page.
    apply({ type: "history.start", sessionId: "d", hasMore: true });
    apply({ type: "turn.start", sessionId: "d", turnId: "t2", text: "older", from: "computer" });
    apply({ type: "turn.start", sessionId: "d", turnId: "t3", text: "newest", from: "computer" });
    apply({ type: "turn.start", sessionId: "d", turnId: "t4", text: "new", from: "computer" });
    summary("idle");
    expect(rows()).toEqual([["t1"], ["t2"], ["t3"], ["t4"]]);
    expect(s.thread("d")[0]().slice(0, 3)).toEqual(before);
    expect(s.thread("d")[0]()[1]).toBe(before[1]);
  });

  it("keeps every row held in front of a page that shares none, and says rows may be missing between", () => {
    const { s, apply, summary, rows } = state();
    summary("idle");
    apply({ type: "history.start", sessionId: "d", hasMore: true });
    apply({ type: "turn.start", sessionId: "d", turnId: "t1", text: "asked", from: "computer" });
    summary("idle");
    expect(s.history("d")[0]().hasGap).toBe(false);
    // Back after more came than a page holds: the page is the newest rows only.
    apply({ type: "history.start", sessionId: "d", hasMore: true });
    apply({ type: "turn.start", sessionId: "d", turnId: "t8", text: "later", from: "computer" });
    apply({ type: "turn.start", sessionId: "d", turnId: "t9", text: "newest", from: "computer" });
    summary("idle");
    expect(rows()).toEqual([["t1"], ["t8"], ["t9"]]);
    expect(s.history("d")[0]().hasGap).toBe(true);
    // The longer page asked for then shares rows: nothing missing any more.
    apply({ type: "history.start", sessionId: "d", hasMore: true });
    expect(s.history("d")[0]().hasGap).toBe(false);
  });

  it("fills an empty thread from storage after the first paint, and leaves one with rows alone", () => {
    const { s, summary } = state();
    summary("idle");
    const kept = [{ kind: "claude" as const, id: "r1", markdown: "Kept", at: 1 }];
    expect(s.seed({ d: kept, gone: kept })).toEqual({ d: kept });
    expect(s.thread("d")[0]()).toBe(kept);
    expect(s.seed({ d: [] })).toEqual({});
  });

  it("asks for longer pages up to the most, and holds the rows shown until one has arrived", () => {
    const { s, apply, summary, rows } = state();
    summary("idle");
    apply({ type: "history.start", sessionId: "d", hasMore: true });
    apply({ type: "turn.start", sessionId: "d", turnId: "t9", text: "newest", from: "computer" });
    summary("idle");
    expect(s.history("d")[0]()).toEqual({ hasMore: true, isLoading: false, isEarlier: false, depth: 50, isRead: true, hasFailed: false, hasGap: false });

    expect(s.askEarlier("d")?.depth).toBe(150);
    // One at a time: a second tap while it comes asks nothing.
    expect(s.askEarlier("d")).toBe(undefined);
    expect(s.history("d")[0]().isEarlier).toBe(true);
    apply({ type: "history.start", sessionId: "d" });
    expect(s.history("d")[0]()).toEqual({ hasMore: false, isLoading: true, isEarlier: true, depth: 150, isRead: true, hasFailed: false, hasGap: false });
    apply({ type: "turn.start", sessionId: "d", turnId: "t1", text: "oldest", from: "computer" });
    apply({ type: "step.update", sessionId: "d", stepId: "s1", status: "running", text: "Reading" });
    apply({ type: "turn.start", sessionId: "d", turnId: "t9", text: "newest", from: "computer" });
    // A page of history says what happened, not that the session is working now.
    expect(s.sessions()[0]?.state).toBe("idle");
    summary("idle");
    expect(s.history("d")[0]()).toEqual({ hasMore: false, isLoading: false, isEarlier: false, depth: 150, isRead: true, hasFailed: false, hasGap: false });
    expect(rows()).toEqual([["t1"], ["s1"], ["t9"]]);

    const third = s.askEarlier("d")!;
    expect(third.depth).toBe(450);
    // The computer never answered: the rows held show again, and the next tap asks for the same page.
    s.earlierGaveUp("d", third.ask);
    expect(s.history("d")[0]()).toMatchObject({ isEarlier: false, depth: 150, hasFailed: true });
    const fourth = s.askEarlier("d")!;
    expect(fourth.depth).toBe(450);
    // A give-up from an earlier ask leaves this one alone.
    s.earlierGaveUp("d", third.ask);
    expect(s.history("d")[0]().isEarlier).toBe(true);
    apply({ type: "history.start", sessionId: "d", hasMore: true });
    summary("idle");
    // At the most, nothing more is asked, whatever the computer holds.
    expect(s.askEarlier("d")).toBe(undefined);
    // A plain ask (on open after a hide, say) starts from the first page again.
    s.askedHistory("d");
    expect(s.history("d")[0]().depth).toBe(50);
  });

  it("marks loading before the thread empties, and keeps an own prompt still on its way under the page", () => {
    const { s, apply, summary, rows } = state();
    summary("idle");
    apply({ type: "turn.start", sessionId: "d", turnId: "t1", text: "old", from: "computer" });
    summary("idle");
    s.addOwnPrompt("d", "p1", "mine");
    const seen: [number, boolean][] = [];
    // What a view reading both would see at each write.
    const watch = () => seen.push([s.thread("d")[0]().length, s.history("d")[0]().isLoading]);
    const [, setThread] = s.thread("d");
    const [, setHistory] = s.history("d");
    s.thread = ((id: string) => { const pair = LiveState.prototype.thread.call(s, id); return [pair[0], (v: never) => { const r = setThread(v); watch(); return r; }]; }) as never;
    s.history = ((id: string) => { const pair = LiveState.prototype.history.call(s, id); return [pair[0], (v: never) => { const r = setHistory(v); watch(); return r; }]; }) as never;
    apply({ type: "history.start", sessionId: "d" });
    // Never an empty thread that is not marked loading.
    expect(seen.length > 0 && seen.every(([count, isLoading]) => count > 0 || isLoading)).toBe(true);
    apply({ type: "turn.start", sessionId: "d", turnId: "t1", text: "old", from: "computer" });
    summary("idle");
    expect(rows()).toEqual([["t1"], ["p:p1"]]);
    apply({ type: "turn.start", sessionId: "d", turnId: "t2", text: "mine", from: "phone" });
    expect(rows()).toEqual([["t1"], ["t2"]]);
  });

  it("read again after time away, shows an own prompt once, wherever its turn's start came from or if none came", () => {
    // Not at the computer yet: it stays under the page.
    const a = state();
    a.summary("idle");
    a.s.addOwnPrompt("d", "p1", "mine");
    a.apply({ type: "history.start", sessionId: "d" });
    a.summary("idle");
    expect(a.rows()).toEqual([["p:p1"]]);
    // Its turn ran while every phone was closed, so its start never came live: the page holds it.
    a.apply({ type: "history.start", sessionId: "d" });
    a.apply({ type: "turn.start", sessionId: "d", turnId: "t1", text: "mine", from: "phone" });
    a.apply({ type: "turn.delta", sessionId: "d", rowId: "t1:0", text: "Done." });
    a.summary("idle");
    expect(a.rows()).toEqual([["t1"], ["t1:0"]]);
    // Its start came in the backlog, before the page.
    const b = state();
    b.summary("idle");
    b.s.addOwnPrompt("d", "p1", "mine");
    b.apply({ type: "turn.start", sessionId: "d", turnId: "t1", text: "mine", from: "phone" });
    b.apply({ type: "history.start", sessionId: "d" });
    b.apply({ type: "turn.start", sessionId: "d", turnId: "t1", text: "mine", from: "phone" });
    b.summary("working");
    expect(b.rows()).toEqual([["t1"]]);
  });
});

describe("a session the computer is still starting", () => {
  const opening = { name: "shop", folder: "~/code/shop", at: T0 };

  it("is marked until its first update, which also hands on the held prompts", () => {
    const { s, summary, apply } = state();
    const handed: [string, string[]][] = [];
    s.onAppeared = (id, prompts) => handed.push([id, prompts.map(p => p.text)]);
    s.markOpening("d", opening);
    expect(s.opening("d")[0]()).toEqual(opening);
    expect(s.isOpening("d")).toBe(true);

    s.holdPrompt("d", { id: "h1", text: "first", photos: [] });
    s.holdPrompt("d", { id: "h2", text: "second", photos: [] });
    // Shown as the person's messages on their way, never as queued: nothing runs yet to queue behind.
    expect(s.thread("d")[0]().map(r => [r.id, r.kind === "user" && r.text])).toEqual([["p:h1", "first"], ["p:h2", "second"]]);
    expect(s.queue("d")[0]()).toEqual([]);
    expect(handed).toEqual([]);

    summary("idle");
    expect(s.opening("d")[0]()).toBeUndefined();
    expect(handed).toEqual([["d", ["first", "second"]]]);
    // The rows stay, and the turn the computer starts for each takes its row.
    apply({ type: "turn.start", sessionId: "d", turnId: "t1", text: "first", from: "phone" });
    expect(s.thread("d")[0]().map(r => r.id)).toEqual(["t1", "p:h2"]);
  });

  it("is also settled by the session list", () => {
    const { s, apply } = state();
    s.markOpening("d", opening);
    apply({ type: "session.list", sessions: [{ sessionId: "d", title: "Docs", status: "idle" }] });
    expect(s.isOpening("d")).toBe(false);
  });

  it("is not marked when its update came before the answer", () => {
    const { s, summary } = state();
    summary("idle");
    s.markOpening("d", opening);
    expect(s.isOpening("d")).toBe(false);
  });

  it("lets a held prompt be taken back", () => {
    const { s, summary } = state();
    const handed: string[] = [];
    s.onAppeared = (_id, prompts) => handed.push(...prompts.map(p => p.text));
    s.markOpening("d", opening);
    s.holdPrompt("d", { id: "h1", text: "never mind", photos: [] });
    expect(s.dropHeld("d", "h1")).toBe(true);
    expect(s.dropHeld("d", "h1")).toBe(false);
    expect(s.thread("d")[0]()).toEqual([]);
    summary("idle");
    expect(handed).toEqual([]);
  });

  it("leaves nothing behind when the session is hidden", () => {
    const { s, summary } = state();
    s.markOpening("d", opening);
    summary("hidden");
    expect(s.isOpening("d")).toBe(false);
  });
});

describe("a first prompt sent with a new session or a resume", () => {
  const user = (s: LiveState) => s.thread("d")[0]().filter(r => r.kind === "user").map(r => [r.id, r.kind === "user" && r.text]);

  it("shows under the rows at once, and the computer's own row of it takes its place, whichever side it says it came from", () => {
    const { s, apply } = state();
    apply({ type: "turn.start", sessionId: "d", turnId: "t1", text: "old work", from: "computer" });
    s.addStartingPrompt("d", "run the tests");
    expect(user(s)).toEqual([["t1", "old work"], ["starting:d", "run the tests"]]);
    apply({ type: "turn.start", sessionId: "d", turnId: "t2", text: "run the tests", from: "computer" });
    expect(user(s)).toEqual([["t1", "old work"], ["t2", "run the tests"]]);
  });

  it("stays under a history page that does not hold it yet, and goes when one does", () => {
    const { s, apply, summary } = state();
    s.addStartingPrompt("d", "run the tests");
    apply({ type: "history.start", sessionId: "d" });
    apply({ type: "turn.start", sessionId: "d", turnId: "t1", text: "old work", from: "computer" });
    summary("idle");
    expect(user(s)).toEqual([["t1", "old work"], ["starting:d", "run the tests"]]);
    apply({ type: "history.start", sessionId: "d" });
    apply({ type: "turn.start", sessionId: "d", turnId: "t1", text: "old work", from: "computer" });
    apply({ type: "turn.start", sessionId: "d", turnId: "t2", text: "run the tests", from: "phone" });
    summary("working");
    expect(user(s)).toEqual([["t1", "old work"], ["t2", "run the tests"]]);
  });

  it("goes when the computer would not start the session", () => {
    const { s } = state();
    s.addStartingPrompt("d", "run the tests");
    s.dropStartingPrompt("d");
    expect(s.thread("d")[0]()).toEqual([]);
  });
});

describe("images of the computer's", () => {
  it("go under their row, stay through later updates of it, and are dropped for a row not shown", () => {
    const { s, apply } = state();
    apply({ type: "turn.start", sessionId: "d", turnId: "t", text: "look", from: "computer" });
    apply({ type: "step.update", sessionId: "d", stepId: "shot", status: "running", text: "Screenshot", tool: "mcp__x__screenshot" });
    const ref = { type: "media.ref", sessionId: "d", mediaId: "img-1", mediaType: "image/png", size: 99, width: 4, height: 3 };
    apply({ ...ref, rowId: "shot" });
    apply({ ...ref, rowId: "shot" });
    apply({ ...ref, rowId: "t", mediaId: "img-2" });
    apply({ ...ref, rowId: "nowhere", mediaId: "img-3" });
    apply({ type: "step.update", sessionId: "d", stepId: "shot", status: "done", text: "Screenshot" });
    const rows = s.thread("d")[0]();
    const images = (id: string) => (rows.find(r => r.id === id) as { images?: unknown[] }).images;
    expect(images("shot")).toEqual([{ id: "img-1", type: "image/png", size: 99, width: 4, height: 3 }]);
    expect(images("t")).toEqual([{ id: "img-2", type: "image/png", size: 99, width: 4, height: 3 }]);
    expect(JSON.stringify(rows)).not.toContain("img-3");
  });
});

describe("files Claude sent the person", () => {
  it("ride on their finished row with the caption, each file by its path, name and size", () => {
    const { s, apply } = state();
    apply({ type: "turn.start", sessionId: "d", turnId: "t", text: "send it", from: "phone" });
    apply({ type: "step.update", sessionId: "d", stepId: "send", status: "running", text: "Send 2 files", tool: "SendUserFile" });
    const files = [{ path: "C:/scratch/shot.png", name: "shot.png", size: 2048 }, { path: "/home/dev/out/report.zip", name: "report.zip" }];
    apply({ type: "step.update", sessionId: "d", stepId: "send", status: "done", text: "Sent 2 files", tool: "SendUserFile",
      sent: { caption: "Here they are.", files } });
    expect(s.thread("d")[0]().find(r => r.id === "send")).toMatchObject({ kind: "step", status: "done",
      sent: { caption: "Here they are.", files } });
  });
});

describe("a session's account", () => {
  it("is the one its summary names, and the computer's default profile when it names none", () => {
    const { s, summary } = state();
    summary("idle");
    expect(s.sessions()[0]!.accountId).toBe("default");
    // Resumed under another account, the same session follows it there.
    summary("idle", { account: "personal" });
    expect(s.sessions()[0]!.accountId).toBe("personal");
  });
});

describe("a closed conversation's history page", () => {
  /** What the thread screen shows (screens/Thread.tsx): the rows, or those it held while a page arrives. */
  function shown(s: LiveState) {
    let held: unknown[] = [];
    return () => {
      held = s.history("c")[0]().isLoading ? held : s.thread("c")[0]();
      return held;
    };
  }
  const page = (apply: (m: Record<string, unknown>) => void, turns: number) => {
    apply({ type: "history.start", sessionId: "c", hasMore: true });
    for (let i = 1; i <= turns; i++) {
      apply({ type: "turn.start", sessionId: "c", turnId: "t" + i, text: "q" + i, from: "computer" });
      apply({ type: "turn.delta", sessionId: "c", rowId: "t" + i + ":0", text: "answer " + i });
    }
  };
  const end = (apply: (m: Record<string, unknown>) => void) =>
    apply({ type: "session.update", session: { sessionId: "c", title: "Old work", status: "ended" } });

  it("is held as a live session's page is, so the thread never empties or fills again under the reader", () => {
    const { s, apply } = state();
    const view = shown(s);
    view();
    page(apply, 5);
    // Opened with no rows, the thread keeps its skeleton until the page is whole: it never runs past as it fills.
    expect(view()).toHaveLength(0);
    expect(s.history("c")[0]()).toMatchObject({ hasMore: true, isLoading: true });
    end(apply);
    expect(view()).toHaveLength(10);
    // Its rows tell what happened: untimed, and no session is made of them.
    expect(s.thread("c")[0]().every(r => r.kind !== "user" || r.isPaged)).toBe(true);
    expect(s.sessions()).toEqual([]);
    const asked = s.askEarlier("c")!;
    page(apply, 8);
    // The rows read stay as they are while the longer page comes (no older page is asked meanwhile), then it swaps in.
    expect(view()).toHaveLength(10);
    expect(s.history("c")[0]()).toMatchObject({ isLoading: true });
    end(apply);
    expect(s.history("c")[0]()).toMatchObject({ isLoading: false, isEarlier: false, depth: asked.depth });
    expect(view()).toHaveLength(16);
    // The give-up of a page that came does nothing.
    s.earlierGaveUp("c", asked.ask);
    expect(s.history("c")[0]().depth).toBe(asked.depth);
  });

  it("ends as ended from a newer computer without listing the conversation as a session", () => {
    const { s, apply } = state();
    page(apply, 1);
    end(apply);
    expect(s.sessions()).toEqual([]);
    // Over: a row after it is no page's.
    apply({ type: "turn.start", sessionId: "c", turnId: "t9", text: "later", from: "computer" });
    expect(s.thread("c")[0]().at(-1)).toMatchObject({ id: "t9" });
    expect(s.thread("c")[0]().at(-1)).not.toHaveProperty("isPaged");
  });

  it("keeps a first prompt shown meanwhile under it, and is over once the resumed session runs", () => {
    const { s, apply } = state();
    s.addStartingPrompt("c", "carry on");
    page(apply, 1);
    // An older computer never ends it; the resumed session showing up in the list does.
    apply({ type: "session.list", sessions: [{ sessionId: "c", title: "Old work", status: "idle" }] });
    expect(s.thread("c")[0]().map(r => r.id)).toEqual(["t1", "t1:0", "starting:c"]);
    expect(s.history("c")[0]().isLoading).toBe(false);
    apply({ type: "turn.start", sessionId: "c", turnId: "t2", text: "next", from: "computer" });
    expect(s.sessions()[0]?.state).toBe("working");
  });
});

describe("a resumed session that was listed as ended", () => {
  it("is marked as starting, and hands on its held prompts only once it runs", () => {
    const { s, apply } = state();
    const handed: string[] = [];
    s.onAppeared = (_id, prompts) => handed.push(...prompts.map(p => p.text));
    apply({ type: "session.list", sessions: [{ sessionId: "d", title: "Docs", status: "ended" }] });
    s.markOpening("d", { name: "Docs", folder: "~/docs", at: T0 });
    expect(s.isOpening("d")).toBe(true);
    s.holdPrompt("d", { id: "h1", text: "and the tax", photos: [] });
    // Still listed as ended before its new process joins: nothing goes yet.
    apply({ type: "session.list", sessions: [{ sessionId: "d", title: "Docs", status: "ended" }] });
    expect([s.isOpening("d"), handed]).toEqual([true, []]);
    apply({ type: "session.list", sessions: [{ sessionId: "d", title: "Docs", status: "idle" }] });
    expect([s.isOpening("d"), handed]).toEqual([false, ["and the tax"]]);
  });
});

describe("a first prompt that starts with a dash", () => {
  it("is matched by its row though the computer put a space before it", () => {
    const { s, apply } = state();
    s.addStartingPrompt("d", "-v is too loud");
    apply({ type: "turn.start", sessionId: "d", turnId: "t1", text: " -v is too loud", from: "computer" });
    expect(s.thread("d")[0]().map(r => r.id)).toEqual(["t1"]);
  });
});

describe("where a session runs", () => {
  it("keeps a session with no window apart from a terminal one, and reads an unknown place as a terminal", () => {
    const { s, summary } = state();
    summary("idle", { surface: "background" });
    expect(s.sessions()[0]!.surface).toBe("background");
    summary("idle", { surface: "desktop" });
    expect(s.sessions()[0]!.surface).toBe("desktop");
    summary("idle", { surface: "tv" });
    expect(s.sessions()[0]!.surface).toBe("cli");
  });

  it("keeps a VS Code session apart, with the email of the account it runs on where the computer names one", () => {
    const { s, summary } = state();
    summary("idle", { surface: "vscode", email: "me@example.com" });
    expect([s.sessions()[0]!.surface, s.sessions()[0]!.email]).toEqual(["vscode", "me@example.com"]);
    summary("idle", { surface: "desktop" });
    expect(s.sessions()[0]!.surface).toBe("desktop");
    expect("email" in s.sessions()[0]!).toBe(false);
  });
});

describe("a permission decision", () => {
  it("keeps a lasting rule's mark on its choice and an unknown old file on a write's diff", () => {
    const { s, apply } = state();
    apply({ type: "decision.request", sessionId: "d", decisionId: "c", kind: "command", text: "npm test", choices: [
      { choiceId: "once", label: "Yes" }, { choiceId: "always", label: "Yes, and don't ask again", isLasting: true },
      { choiceId: "deny", label: "No", asksForText: true }] });
    apply({ type: "decision.request", sessionId: "d", decisionId: "w", kind: "edit", text: "/a.json", choices: [],
      diff: { file: "/a.json", added: 1, removed: 0, lines: [{ kind: "add", text: "{}", line: 1 }], unknownBefore: "too-large" } });
    apply({ type: "decision.request", sessionId: "d", decisionId: "v", kind: "edit", text: "/b.json", choices: [],
      diff: { file: "/b.json", added: 1, removed: 0, lines: [], unknownBefore: "something else" } });
    const [command, write, odd] = ["c", "w", "v"].map(id => s.waiting().find(d => d.id === id));
    expect(command && "choices" in command && command.choices).toEqual([{ id: "once", label: "Yes" },
      { id: "always", label: "Yes, and don't ask again", isLasting: true }, { id: "deny", label: "No", asksForText: true }]);
    expect(write?.kind === "edit" && [write.diff.isNew, write.diff.unknownBefore]).toEqual([false, "too-large"]);
    expect(odd?.kind === "edit" && odd.diff.unknownBefore).toBe(undefined);
  });
});
