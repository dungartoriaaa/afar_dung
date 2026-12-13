import type { Message } from "@afar/protocol";
import { createRoot } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { backgroundControls, outputOf, stopOf } from "./background";
import type { Outgoing } from "./wire";

type Output = Extract<Message, { type: "background.output" }>;
const output = (more: Partial<Output>): Output => ({ v: 1, type: "background.output", sessionId: "s", taskId: "b1", text: "", ...more });

afterEach(() => vi.useRealTimers());

describe("background commands", () => {
  it("reads the computer's output, its cut, and why there is none, any new reason as unreadable", () => {
    expect(outputOf(output({ text: "PASS cart", isCut: true }))).toEqual({ status: "ready", text: "PASS cart", isCut: true });
    expect(outputOf(output({}))).toEqual({ status: "ready", text: "", isCut: false });
    expect(outputOf(output({ reason: "no-file" }))).toEqual({ status: "none", reason: "no-file" });
    expect(outputOf(output({ reason: "later" }))).toEqual({ status: "none", reason: "unreadable" });
    const stopped = { v: 1, type: "background.stopped", sessionId: "s", taskId: "b1" } as const;
    expect([stopOf({ ...stopped, result: "stopped" }), stopOf({ ...stopped, result: "ended" })]).toEqual([{ step: "stopped" }, { step: "stopped" }]);
    expect(stopOf({ ...stopped, result: "refused", reason: "Denied" })).toEqual({ step: "refused", reason: "Denied" });
    expect(stopOf({ ...stopped, result: "odd" })).toEqual({ step: "failed" });
  });

  it("asks for the output when opened and again on refresh, keeping the text shown until the new answer", () => {
    vi.useFakeTimers();
    createRoot(dispose => {
      const sent: Outgoing[] = [];
      const controls = backgroundControls(async m => { sent.push(m); });
      const shown = controls.output("s", "b1");
      expect(shown()).toEqual({ status: "loading" });
      expect(controls.receive(output({ text: "one" }))).toBe(true);
      expect(shown()).toEqual({ status: "ready", text: "one", isCut: false });
      // Answered: not sent again.
      vi.advanceTimersByTime(30_000);
      expect(sent.length).toBe(1);
      expect(controls.output("s", "b1")).toBe(shown);
      expect(shown()).toEqual({ status: "ready", text: "one", isCut: false });
      controls.receive(output({ text: "one\ntwo" }));
      expect(shown()).toMatchObject({ text: "one\ntwo" });
      expect(sent).toEqual([{ type: "background.get", sessionId: "s", taskId: "b1" }, { type: "background.get", sessionId: "s", taskId: "b1" }]);
      // One never answered is asked again, then reads as unanswered.
      const lost = controls.output("s", "b2");
      vi.advanceTimersByTime(20_000);
      expect(sent.filter(m => m.type === "background.get" && m.taskId === "b2").length).toBe(3);
      expect(lost()).toEqual({ status: "none", reason: "unavailable" });
      dispose();
    });
  });

  it("sends a stop once and shows the computer's answer, or a failure when none comes", () => {
    vi.useFakeTimers();
    createRoot(dispose => {
      const sent: Outgoing[] = [];
      const controls = backgroundControls(async m => { sent.push(m); });
      const stop = controls.stop("s", "b1");
      expect(stop()).toEqual({ step: "asking" });
      controls.receive({ v: 1, type: "background.stopped", sessionId: "s", taskId: "b1", result: "refused", reason: "Denied by a rule" });
      expect(stop()).toEqual({ step: "refused", reason: "Denied by a rule" });
      const lost = controls.stop("s", "b2");
      vi.advanceTimersByTime(20_000);
      expect(lost()).toEqual({ step: "failed" });
      controls.receive({ v: 1, type: "background.stopped", sessionId: "s", taskId: "b2", result: "stopped" });
      expect(lost()).toEqual({ step: "stopped" });
      expect(sent.filter(m => m.type === "background.stop").length).toBe(2);
      expect(controls.receive({ v: 1, type: "ping" })).toBe(false);
      dispose();
    });
  });
});
