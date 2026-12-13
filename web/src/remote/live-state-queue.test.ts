import type { Message } from "@afar/protocol";
import { describe, expect, it } from "vitest";

import type { PhotoDraft } from "../model/photos";
import { LiveState } from "./live-state";

const T0 = 1_800_000_000_000;

function working() {
  const s = new LiveState(undefined, () => {});
  const apply = (m: Record<string, unknown>) => s.apply({ v: 1, ...m } as Message, T0);
  apply({ type: "session.update", session: { sessionId: "d", title: "Docs", status: "working" } });
  const queue = () => s.queue("d")[0]();
  return { s, apply, queue };
}

describe("a message sent while Claude works", () => {
  it("waits as a queued bubble with its photos, and the computer's receipts say where it is", () => {
    const { s, apply, queue } = working();
    const photo = { id: "img-1", url: "blob:one" } as PhotoDraft;
    expect(s.addOwnPrompt("d", "a", "first", ["img-1"], undefined, [photo])).toBe(true);
    expect(s.addOwnPrompt("d", "b", "second")).toBe(true);
    expect(queue().map(p => [p.id, p.text, p.photos?.length ?? 0])).toEqual([["a", "first", 1], ["b", "second", 0]]);
    apply({ type: "prompt.queued", sessionId: "d", promptId: "a", position: 0, reason: "held" });
    apply({ type: "prompt.queued", sessionId: "d", promptId: "b", position: 1, reason: "dialog" });
    expect(queue().map(p => [p.isTaken ?? false, p.waitsFor ?? "", p.isHeld ?? false])).toEqual([[false, "", true], [false, "dialog", true]]);
    // The question closed and Claude Code took it: no longer waiting, and no longer editable.
    apply({ type: "prompt.queued", sessionId: "d", promptId: "b", position: 0 });
    expect(queue()[1]).toMatchObject({ isTaken: true });
    expect(queue()[1]?.waitsFor).toBeUndefined();
    s.markNow("d", "a");
    expect(queue()[0]).toMatchObject({ isNow: true });
  });

  it("is gone only once the computer says it took it back, and goes into the turn when Claude Code had it already", () => {
    const { s, apply, queue } = working();
    s.addOwnPrompt("d", "a", "never mind");
    s.addOwnPrompt("d", "b", "too late");
    apply({ type: "prompt.queued", sessionId: "d", promptId: "a", position: 0, reason: "held" });
    apply({ type: "prompt.queued", sessionId: "d", promptId: "b", position: 1, reason: "held" });
    s.markRemoving("d", "a");
    s.markRemoving("d", "b");
    // Asked, not done: both still show, neither can be pressed again.
    expect(queue().map(p => [p.id, p.isRemoving ?? false])).toEqual([["a", true], ["b", true]]);
    expect(s.removed("d")[0]()).toBeUndefined();
    apply({ type: "prompt.queued", sessionId: "d", promptId: "a", position: 0, reason: "cancelled" });
    expect(queue().map(p => p.id)).toEqual(["b"]);
    expect(s.removed("d")[0]()).toEqual({ id: "a", text: "never mind" });
    // The turn had ended and Claude Code took b first: it stays, said to be Claude Code's, until its row comes.
    apply({ type: "prompt.queued", sessionId: "d", promptId: "b", position: 0 });
    expect(queue()[0]).toMatchObject({ id: "b", isTaken: true });
    expect(queue()[0]?.isRemoving).toBeUndefined();
    expect(s.removed("d")[0]()?.id).toBe("a");
  });

  it("drops a bubble whose Remove a computer never answered once the turn is over", () => {
    const { s, apply, queue } = working();
    s.addOwnPrompt("d", "a", "never mind");
    apply({ type: "prompt.queued", sessionId: "d", promptId: "a", position: 0, reason: "held" });
    s.markRemoving("d", "a");
    apply({ type: "session.update", session: { sessionId: "d", title: "Docs", status: "idle" } });
    expect(queue()).toEqual([]);
    expect(s.removed("d")[0]()).toBeUndefined();
  });

  it("after Send now, says at once that Claude reads it after this step, then gives way to its row", () => {
    const { s, apply, queue } = working();
    s.addOwnPrompt("d", "a", "skip the docs folder");
    apply({ type: "prompt.queued", sessionId: "d", promptId: "a", position: 0, reason: "held" });
    s.markNow("d", "a");
    // The computer handed it to Claude Code for the running turn: no longer on its way, not editable.
    apply({ type: "prompt.queued", sessionId: "d", promptId: "a", position: 0, reason: "step" });
    expect(queue()[0]).toMatchObject({ isNow: true, isTaken: true, waitsFor: "step" });
    // Claude read it: the receipt that follows, then its row, which takes the bubble's place.
    apply({ type: "prompt.queued", sessionId: "d", promptId: "a", position: 0 });
    expect(queue()[0]?.waitsFor).toBeUndefined();
    apply({ type: "turn.start", sessionId: "d", turnId: "u-step", text: "skip the docs folder", from: "phone" });
    expect(queue()).toEqual([]);
  });

  it("turns into its row in place when the computer starts it, with no copy left behind", () => {
    const { s, apply, queue } = working();
    s.addOwnPrompt("d", "a", "look at the logs");
    apply({ type: "turn.start", sessionId: "d", turnId: "t1:prompt:1", text: "look at the logs", from: "phone" });
    expect(queue()).toEqual([]);
    expect(s.thread("d")[0]().filter(r => r.kind === "user").map(r => r.id)).toEqual(["t1:prompt:1"]);
  });

  it("gives way to its row once Claude Code took it, whichever side the computer says sent it", () => {
    const { s, apply, queue } = working();
    s.addOwnPrompt("d", "a", "also check the logs");
    s.addOwnPrompt("d", "b", "and the docs");
    s.markNow("d", "a");
    apply({ type: "prompt.queued", sessionId: "d", promptId: "a", position: 0 });
    apply({ type: "prompt.queued", sessionId: "d", promptId: "b", position: 0, reason: "held" });
    // Absorbed mid-turn: the row may come as the computer's (a page read where the sender is not known).
    apply({ type: "turn.start", sessionId: "d", turnId: "u-now", text: "also check the logs", from: "computer" });
    // The same words typed at the computer leave a message the computer still holds alone.
    apply({ type: "turn.start", sessionId: "d", turnId: "u-typed", text: "and the docs", from: "computer" });
    expect(queue().map(p => p.id)).toEqual(["b"]);
  });

  it("never keeps a taken bubble past the turn it went into, while a held one waits for its own turn", () => {
    const { s, apply, queue } = working();
    s.addOwnPrompt("d", "a", "absorbed without a row");
    s.addOwnPrompt("d", "b", "still held");
    apply({ type: "prompt.queued", sessionId: "d", promptId: "a", position: 0 });
    apply({ type: "prompt.queued", sessionId: "d", promptId: "b", position: 0, reason: "held" });
    apply({ type: "session.update", session: { sessionId: "d", title: "Docs", status: "working" } });
    expect(queue().map(p => p.id)).toEqual(["a", "b"]);
    apply({ type: "session.update", session: { sessionId: "d", title: "Docs", status: "idle" } });
    expect(queue().map(p => p.id)).toEqual(["b"]);
  });

  it("goes straight into the thread when Claude is idle", () => {
    const { s, apply, queue } = working();
    apply({ type: "session.update", session: { sessionId: "d", title: "Docs", status: "idle" } });
    expect(s.addOwnPrompt("d", "a", "hello")).toBe(false);
    expect(queue()).toEqual([]);
  });
});

describe("a background task's notice", () => {
  it("is a quiet line with its result, never the person's bubble", () => {
    const { s, apply } = working();
    apply({ type: "turn.note", sessionId: "d", rowId: "t1:task:0", kind: "task", text: "Background command \"Build\" completed (exit code 0)",
      status: "done", detail: "output" });
    expect(s.thread("d")[0]()).toEqual([expect.objectContaining({ kind: "note", note: "task", detail: "output", status: "done" })]);
  });
});
