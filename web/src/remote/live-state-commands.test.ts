import type { Message } from "@afar/protocol";
import { describe, expect, it } from "vitest";

import { emptyThread } from "../model/empty-thread";
import { foldTurns } from "../model/turns";
import { LiveState } from "./live-state";

// A session made of slash commands alone, as the computer pages it (plugin/src/views/history.ts):
// each command as the person's row marked as a command, its output as a note under it.

const T0 = 1_800_000_000_000;
const LONG = Array.from({ length: 8 }, (_, i) => `Line ${i + 1} of the report.`).join("\n");

function state(status = "idle") {
  const s = new LiveState(undefined, () => {});
  const apply = (m: Record<string, unknown>, at = T0) => s.apply({ v: 1, sessionId: "d", ...m } as Message, at);
  apply({ type: "session.update", session: { sessionId: "d", title: "Example", status } });
  return { s, apply, rows: () => s.thread("d")[0]() };
}

describe("a thread of slash commands", () => {
  it("reads each command as the person's command row with its output under it, from a history page", () => {
    const { s, apply, rows } = state();
    apply({ type: "history.start" });
    apply({ type: "turn.start", turnId: "c1", text: "/example run", from: "computer", isCommand: true });
    apply({ type: "turn.note", rowId: "c1:1:note", kind: "output", text: "Done." });
    apply({ type: "turn.start", turnId: "c2", text: "/reload-plugins", from: "computer", isCommand: true });
    apply({ type: "turn.note", rowId: "c2:3:note", kind: "output", text: LONG });
    apply({ type: "session.update", session: { sessionId: "d", title: "Example", status: "idle" } });
    expect(rows().map(r => r.kind === "user" ? ["user", r.text, r.isCommand, r.from] : r.kind === "note" ? [r.note, r.text] : [r.kind])).toEqual([
      ["user", "/example run", true, "computer"], ["output", "Done."], ["user", "/reload-plugins", true, "computer"], ["output", LONG],
    ]);
    // Each command a turn of its own whose output stays in view, and the session as idle as it was.
    expect(foldTurns(rows(), false, new Map()).map(r => r.id)).toEqual(["c1", "c1:1:note", "c2", "c2:3:note"]);
    expect(s.sessions().find(x => x.id === "d")?.state).toBe("idle");
    expect(s.history("d")[0]().isRead).toBe(true);
  });

  it("reads a command typed at the computer while the phone watches the same way", () => {
    const { apply, rows } = state();
    apply({ type: "turn.note", rowId: "c1", kind: "command", text: "/example run" });
    apply({ type: "turn.note", rowId: "c1:1", kind: "output", text: "Done." });
    expect(rows().map(r => r.kind === "note" ? [r.id, r.note, r.text] : [r.kind])).toEqual([
      ["c1", "command", "/example run"], ["c1:1", "output", "Done."],
    ]);
    expect(foldTurns(rows(), false, new Map()).map(r => r.id)).toEqual(["c1", "c1:1"]);
  });

  it("with nothing in it says so once its page is read, instead of a blank screen", () => {
    const { s, apply, rows } = state();
    const shown = () => emptyThread({ hasRows: rows().length > 0, isOpening: false, isWaiting: false, openedEmpty: true,
      isRead: s.history("d")[0]().isRead });
    expect(shown()).toBe("slow");
    apply({ type: "history.start" });
    apply({ type: "session.update", session: { sessionId: "d", title: "Example", status: "idle" } });
    expect(rows()).toEqual([]);
    expect(shown()).toBe("empty");
  });
});
