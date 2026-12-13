import type { Message } from "@afar/protocol";
import { t } from "../i18n";
import { describe, expect, it } from "vitest";

import { LiveState } from "./live-state";

const T0 = 1_800_000_000_000;

function state() {
  const s = new LiveState(undefined, () => {});
  const apply = (m: Record<string, unknown>, at = T0) => s.apply({ v: 1, sessionId: "d", ...m } as Message, at);
  apply({ type: "session.update", session: { sessionId: "d", title: "Docs", status: "idle" } });
  return { s, apply, rows: () => s.thread("d")[0]() };
}

describe("lines Claude Code shows beside prompts and replies", () => {
  it("come in as note rows, a kind this phone does not know as nothing", () => {
    const { apply, rows } = state();
    apply({ type: "turn.note", rowId: "n1", kind: "interrupted", text: "" });
    apply({ type: "turn.note", rowId: "n2", kind: "message", text: "Done here.", from: "Docs pass" });
    apply({ type: "turn.note", rowId: "n3", kind: "someday", text: "?" });
    apply({ type: "turn.note", rowId: "n2", kind: "message", text: "Done here, pushed.", from: "Docs pass" });
    expect(rows()).toEqual([
      { kind: "note", id: "n1", note: "interrupted", text: "", at: T0 },
      { kind: "note", id: "n2", note: "message", text: "Done here, pushed.", from: "Docs pass", at: T0 },
    ]);
  });

  it("show a turn an API error ended, its details filled in when they come late, and a refusal", () => {
    const { apply, rows } = state();
    apply({ type: "turn.note", rowId: "t1:error", kind: "error", text: "" });
    apply({ type: "turn.note", rowId: "t1:error", kind: "error", text: "529 Overloaded", detail: "overloaded" });
    apply({ type: "turn.note", rowId: "t2:refusal", kind: "refusal", text: "May cause harm.", detail: "cyber" });
    expect(rows()).toEqual([
      { kind: "note", id: "t1:error", note: "error", text: "529 Overloaded", detail: "overloaded", at: T0 },
      { kind: "note", id: "t2:refusal", note: "refusal", text: "May cause harm.", detail: "cyber", at: T0 },
    ]);
  });

  it("end a thought as Claude's next row does", () => {
    const { apply, rows } = state();
    apply({ type: "turn.delta", rowId: "t:0", text: "Hmm", kind: "thinking" });
    apply({ type: "turn.note", rowId: "t:interrupted", kind: "interrupted", text: "" }, T0 + 3000);
    expect(rows()[0]).toMatchObject({ kind: "thinking", took: 3 });
  });
});

describe("slash commands", () => {
  it("settles the optimistic row named by the command reply, even when identical commands are pending", () => {
    const { s, apply, rows } = state();
    s.addOwnPrompt("d", "p1", "/rename Plans");
    s.addOwnPrompt("d", "p2", "/rename Plans");
    apply({ type: "turn.start", turnId: "cmd:p1", text: "/rename Plans", from: "phone" });
    expect(s.queue("d")[0]().map(p => p.id)).toEqual(["p2"]);
    apply({ type: "turn.start", turnId: "cmd:p2", text: "/rename  Plans", from: "phone" });
    expect(s.queue("d")[0]()).toEqual([]);
    expect(rows().map(r => r.id)).toEqual(["cmd:p1", "cmd:p2"]);
  });

  it("read as typed, whether the computer marks them or the phone ran them", () => {
    const { s, apply, rows } = state();
    apply({ type: "turn.start", turnId: "t1", text: "/review src", from: "computer", isCommand: true });
    s.addOwnPrompt("d", "p1", "/compact");
    apply({ type: "turn.start", turnId: "cmd:p1", text: "/compact", from: "phone" });
    apply({ type: "turn.delta", rowId: "cmd:p1:out", text: "Compacted." });
    apply({ type: "turn.start", turnId: "t2", text: "/not a command", from: "computer" });
    expect(rows().map(r => [r.id, r.kind, r.kind === "user" ? r.isCommand : r.kind === "note" ? r.note : undefined])).toEqual([
      ["t1", "user", true], ["cmd:p1", "user", true], ["cmd:p1:out", "note", "output"], ["t2", "user", undefined],
    ]);
  });

  it("uses one settled command and one output when a history page and live replay both carry them", () => {
    const { s, apply, rows } = state();
    const start = { type: "turn.start", turnId: "cmd:p1", text: "/rename Plans", from: "phone", isCommand: true };
    const output = { type: "turn.note", rowId: "cmd:p1:out", kind: "output", text: "Session renamed to: Plans" };
    s.addOwnPrompt("d", "p1", "/rename Plans");
    apply({ type: "history.start", hasMore: true });
    apply(start);
    apply(output);
    apply(start);
    apply(output);
    apply({ type: "session.update", session: { sessionId: "d", title: "Plans", status: "idle" } });
    expect(rows().map(r => [r.id, r.kind === "user" || r.kind === "note" ? r.text : undefined])).toEqual([
      ["cmd:p1", "/rename Plans"], ["cmd:p1:out", "Session renamed to: Plans"],
    ]);
  });
});

describe("rows of a history page", () => {
  it("are marked as read from it, the turns they start and their notes, and live rows are not", () => {
    const { apply, rows } = state();
    apply({ type: "history.start" });
    apply({ type: "turn.start", turnId: "t1", text: "Tidy the docs.", from: "computer" });
    apply({ type: "turn.note", rowId: "m1", kind: "message", text: "Done.", from: "Docs pass" });
    apply({ type: "session.update", session: { sessionId: "d", title: "Docs", status: "idle" } });
    apply({ type: "turn.start", turnId: "t2", text: "And the README.", from: "computer" }, T0 + 60_000);
    apply({ type: "turn.note", rowId: "n2", kind: "notice", text: "Index rebuilt.", from: "notes" }, T0 + 60_000);
    expect(rows().map(r => [r.id, (r.kind === "user" || r.kind === "note") && r.isPaged === true])).toEqual([
      ["t1", true], ["m1", true], ["t2", false], ["n2", false],
    ]);
  });
});

describe("a prompt the computer refused", () => {
  it("stays in view marked refused, sent at once or queued, with its warning after it", () => {
    const { s, apply, rows } = state();
    s.addOwnPrompt("d", "p1", "Fix the totals.");
    apply({ type: "prompt.failed", promptId: "p1", reason: "refused" });
    apply({ type: "session.update", session: { sessionId: "d", title: "Docs", status: "working" } });
    s.addOwnPrompt("d", "p2", "Also the docs.");
    apply({ type: "prompt.failed", promptId: "p2", reason: "refused" });
    expect(rows().map(r => [r.id, r.kind, r.kind === "user" && r.isRefused === true])).toEqual([
      ["p:p1", "user", true], ["failed:p1", "notice", false], ["p:p2", "user", true], ["failed:p2", "notice", false],
    ]);
  });

  it("says why a file kept it from going, as the computer names it", () => {
    const { s, apply, rows } = state();
    const said = (promptId: string) => { const row = rows().find(r => r.id === `failed:${promptId}`); return row && "text" in row ? row.text : undefined; };
    for (const [n, reason] of ["file-denied", "file-asks", "uploads-full", "file-name", "file-not-saved", "file-missing", "refused"].entries()) {
      s.addOwnPrompt("d", `p${n}`, "Read this.");
      apply({ type: "prompt.failed", promptId: `p${n}`, reason });
    }
    expect([0, 1, 2, 3, 4, 5, 6].map(n => said(`p${n}`))).toEqual([
      t("thread.fileDenied"), t("thread.fileDenied"), t("thread.uploadsFull"), t("thread.fileName"),
      t("thread.fileNotSaved"), t("thread.fileMissing"), t("thread.promptRefused"),
    ]);
  });
});
