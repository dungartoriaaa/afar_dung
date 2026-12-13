import { describe, expect, it } from "vitest";

import { foldTurns, turnUnderWay } from "./turns";
import type { ThreadItem } from "./types";

const T0 = 1_800_000_000_000;
const user = (id: string, at = T0): ThreadItem => ({ kind: "user", id, text: id, at, from: "phone" });
const claude = (id: string, at = T0, markdown = id): ThreadItem => ({ kind: "claude", id, markdown, at });
const step = (id: string, at = T0, status: "done" | "failed" = "done"): ThreadItem => ({ kind: "step", id, tool: "Bash", title: id, status, at });
const note = (id: string, kind: "interrupted" | "message" | "output" | "notice", at = T0): ThreadItem => ({ kind: "note", id, note: kind, text: id, at });
const refused = (id: string, at = T0): ThreadItem => ({ kind: "user", id: `p:${id}`, text: id, at, from: "phone", isRefused: true });
const warning = (id: string, at = T0): ThreadItem => ({ kind: "notice", id: `failed:${id}`, text: "didn't reach Claude", tone: "warn", at });
const shape = (items: ThreadItem[]) => items.map(item =>
  item.kind === "fold" ? `fold(${item.items.map(i => i.id).join(",")}|${item.steps}|${item.seconds ?? "-"})`
    : item.kind === "turnEnd" ? `end(${item.text}|${item.isTimed})` : item.id);

describe("a background task's end after Claude's last words", () => {
  const ended = (id: string, at = T0): ThreadItem => ({ kind: "note", id, note: "agent", text: id, at });

  it("starts a turn of its own: the rows after it never fold the turn's last words away", () => {
    const items = [user("u1"), step("s1"), claude("c1"), ended("a1"), step("s2"), claude("c2")];
    expect(shape(foldTurns(items, false, new Map()))).toEqual(["u1", "fold(s1|1|-)", "c1", "end(c1|false)", "a1", "fold(s2|1|-)", "c2", "end(c2|false)"]);
    // While the engine's turn runs, the turn before it stays folded.
    expect(shape(foldTurns(items, true, new Map()))).toEqual(["u1", "fold(s1|1|-)", "c1", "end(c1|false)", "a1", "s2", "c2"]);
  });

  it("does not start one in the middle of work, and a window that starts mid-turn keeps its last words too", () => {
    const busy = [user("u1"), step("s1"), ended("a1"), step("s2"), claude("c2")];
    expect(shape(foldTurns(busy, false, new Map()))).toEqual(["u1", "fold(s1,a1,s2|2|-)", "c2", "end(c2|false)"]);
    const window = [step("s1"), claude("c1"), ended("a1"), step("s2")];
    expect(shape(foldTurns(window, false, new Map()))).toEqual(["fold(s1|1|-)", "c1", "end(c1|false)", "a1", "fold(s2|1|-)"]);
  });

  it("keeps the ended turn ended when the engine's turn starts on it", () => {
    const underWay = turnUnderWay();
    const done = [user("u1"), step("s1"), claude("c1")];
    expect(underWay(done, false)).toBe(false);
    expect(underWay([...done, ended("a1")], true)).toBe(true);
    expect(shape(foldTurns([...done, ended("a1")], true, new Map())).slice(0, 4)).toEqual(["u1", "fold(s1|1|-)", "c1", "end(c1|false)"]);
  });
});

describe("a turn Claude let pass with nothing to say", () => {
  const ended = (id: string, at = T0): ThreadItem => ({ kind: "note", id, note: "agent", text: id, at });
  const none = (id: string) => claude(id, T0, "No response requested.");

  it("shows nothing, its background task's end with it, as Claude Desktop does", () => {
    const items = [user("u1"), claude("c1"), ended("a1"), none("n1"), ended("a2"), none("n2")];
    expect(shape(foldTurns(items, false, new Map()))).toEqual(["u1", "c1", "end(c1|false)"]);
    expect(shape(foldTurns(items, true, new Map()))).toEqual(["u1", "c1", "end(c1|false)"]);
  });

  it("keeps a task's end Claude has not answered yet", () => {
    const items = [user("u1"), claude("c1"), ended("a1")];
    expect(shape(foldTurns(items, false, new Map()))).toEqual(["u1", "c1", "end(c1|false)", "a1"]);
  });

  it("keeps a task's end that Claude answered, and words that only mention the phrase", () => {
    const items = [user("u1"), claude("c1"), ended("a1"), claude("c2", T0, "No response requested. Here is why: the build passed.")];
    expect(shape(foldTurns(items, false, new Map()))).toEqual(["u1", "c1", "end(c1|false)", "a1", "c2", "end(No response requested. Here is why: the build passed.|false)"]);
  });
});

describe("a finished turn", () => {
  it("folds its work into one line, keeps its last words and a row to copy them", () => {
    const items = [user("u1"), step("s1", T0 + 2_000), claude("c1", T0 + 3_000), step("s2", T0 + 4_000),
      claude("c2", T0 + 226_000), claude("c3", T0 + 227_000)];
    expect(shape(foldTurns(items, false, new Map()))).toEqual(["u1", "fold(s1,c1,s2|2|226)", "c2", "c3", "end(c2\n\nc3|true)"]);
  });

  it("kept open, as one that ended while its work was read, keeps its rows as they came and gains its copy row", () => {
    const items = [user("u1"), step("s1"), claude("c1"), step("s2"), claude("c2"), user("u2"), step("s3"), claude("c3")];
    const asked: string[] = [];
    const kept = foldTurns(items, false, new Map(), (head, work) => (asked.push(`${head}:${work.map(i => i.id)}`), head === "u1"));
    expect(shape(kept)).toEqual(["u1", "s1", "c1", "s2", "c2", "end(c2|false)", "u2", "fold(s3|1|-)", "c3", "end(c3|false)"]);
    expect(asked).toEqual(["u1:s1,c1,s2", "u2:s3"]);
  });

  it("read from history all at once says how many steps, and no time", () => {
    const items = [user("u1"), step("s1"), step("s2"), claude("c1")];
    expect(shape(foldTurns(items, false, new Map()))).toEqual(["u1", "fold(s1,s2|2|-)", "c1", "end(c1|false)"]);
  });

  it("read from a history page stays untimed when a row comes later", () => {
    const head: ThreadItem = { kind: "user", id: "u1", text: "u1", at: T0, from: "computer", isPaged: true };
    const items = [head, step("s1"), claude("c1"), note("mod", "notice", T0 + 600_000)];
    expect(shape(foldTurns(items, false, new Map()))).toEqual(["u1", "fold(s1|1|-)", "c1", "end(c1|false)", "mod"]);
  });

  it("with words alone needs no fold; one stopped mid-work keeps its Interrupted line", () => {
    const items = [user("u1"), claude("c1"), user("u2"), step("s1"), note("stop", "interrupted")];
    expect(shape(foldTurns(items, false, new Map()))).toEqual(["u1", "c1", "end(c1|false)", "u2", "fold(s1|1|-)", "stop"]);
  });

  it("hides the words Claude Code records for a turn with nothing to say, as Claude Desktop does", () => {
    const items = [user("u1"), claude("nr", T0, "No response requested.")];
    expect(shape(foldTurns(items, false, new Map()))).toEqual(["u1"]);
  });

  it("that ended on a failed step keeps the step and the words just before it in view", () => {
    const items = [user("u1"), step("s0"), claude("c0"), step("s1", T0, "failed")];
    expect(shape(foldTurns(items, false, new Map()))).toEqual(["u1", "fold(s0|1|-)", "c0", "end(c0|false)", "s1"]);
    const stopped = [user("u1"), claude("c0"), step("s1", T0, "failed"), note("stop", "interrupted")];
    expect(shape(foldTurns(stopped, false, new Map()))).toEqual(["u1", "c0", "end(c0|false)", "s1", "stop"]);
  });

  it("keeps a refused prompt and its warning out of the fold, and the prompt starts no turn", () => {
    const items = [user("u1"), step("s1", T0 + 1_000), refused("x", T0 + 2_000), warning("x", T0 + 2_000),
      step("s2", T0 + 3_000), claude("c1", T0 + 4_000)];
    expect(shape(foldTurns(items, false, new Map()))).toEqual(["u1", "fold(s1,s2|2|4)", "p:x", "failed:x", "c1", "end(c1|true)"]);
    // Refused at once while idle: after the last turn's words, which stay its last words.
    const idle = [user("u1"), step("s1"), claude("c1"), refused("y"), warning("y")];
    expect(shape(foldTurns(idle, false, new Map()))).toEqual(["u1", "fold(s1|1|-)", "c1", "end(c1|false)", "p:y", "failed:y"]);
  });

  it("keeps files Claude sent the person out of the fold, after it and before the last words", () => {
    const sent: ThreadItem = { kind: "step", id: "send", tool: "SendUserFile", title: "Sent 2 files", status: "done", at: T0,
      sent: { files: [{ path: "/home/dev/scratch/a.png", name: "a.png" }] } };
    const items = [user("u1"), step("s1"), sent, step("s2"), claude("c1")];
    expect(shape(foldTurns(items, false, new Map()))).toEqual(["u1", "fold(s1,s2|2|-)", "send", "c1", "end(c1|false)"]);
    // Sent after Claude's last words: those stay in view, and the card after them.
    expect(shape(foldTurns([user("u1"), step("s1"), claude("c1"), sent], false, new Map())))
      .toEqual(["u1", "fold(s1|1|-)", "c1", "end(c1|false)", "send"]);
  });

  it("starts at another session's message too", () => {
    const items = [user("u1"), step("s1"), claude("c1"), note("m1", "message"), claude("c2")];
    expect(shape(foldTurns(items, false, new Map()))).toEqual(["u1", "fold(s1|1|-)", "c1", "end(c1|false)", "m1", "c2", "end(c2|false)"]);
  });

  it("is drawn from the same objects while it stays the same", () => {
    const cache = new Map<string, ThreadItem>();
    const items = [user("u1"), step("s1"), claude("c1")];
    const first = foldTurns(items, false, cache);
    const again = foldTurns([...items], false, cache);
    expect(again[1]).toBe(first[1]);
    expect(again[3]).toBe(first[3]);
  });
});

describe("the turn under way", () => {
  it("shows every row as it comes", () => {
    const items = [user("u1"), step("s1"), claude("c1"), user("u2"), step("s2"), claude("c2")];
    expect(shape(foldTurns(items, true, new Map()))).toEqual(["u1", "fold(s1|1|-)", "c1", "end(c1|false)", "u2", "s2", "c2"]);
  });
});

describe("the turn under way", () => {
  it("stays ended when the session works again before the next prompt's row comes, so its fold and end row stay", () => {
    const underWay = turnUnderWay();
    const done = [user("u1"), step("s1"), claude("c1")];
    expect(underWay(done, false)).toBe(false);
    // The next prompt's status first: the ended turn is not opened again.
    expect(underWay(done, true)).toBe(false);
    const folds = new Map<string, ThreadItem>();
    const before = foldTurns(done, false, folds);
    expect(foldTurns(done, underWay(done, true), folds)).toEqual(before);
    // Its row: the new turn is under way, and the ended one is drawn as the same rows.
    const next = [...done, user("u2")];
    expect(underWay(next, true)).toBe(true);
    const after = foldTurns(next, true, folds);
    expect(after.slice(0, before.length).every((row, i) => row === before[i])).toBe(true);
  });

  it("opens again for a row that comes with no prompt of its own, and is under way from the start when it never ended", () => {
    const underWay = turnUnderWay();
    const done = [user("u1"), claude("c1")];
    expect(underWay(done, false)).toBe(false);
    expect(underWay([...done, step("s2")], true)).toBe(true);
    expect(turnUnderWay()(done, true)).toBe(true);
  });

  it("stays ended when older rows come in front before the next prompt's row", () => {
    const underWay = turnUnderWay();
    const done = [user("u1"), step("s1"), claude("c1")];
    expect(underWay(done, false)).toBe(false);
    expect(underWay([user("u0"), claude("c0"), ...done], true)).toBe(false);
    expect(underWay([user("u0"), claude("c0"), ...done, user("u2")], true)).toBe(true);
  });
});
