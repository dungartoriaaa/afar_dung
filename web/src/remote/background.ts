import { createSignal, type Accessor, type Signal } from "solid-js";
import type { Message } from "@afar/protocol";

import type { BackgroundOutput, BackgroundStop } from "../model/types";
import { ANSWER_WAIT_MS, askPatiently } from "./patience";
import type { Outgoing } from "./wire";

// A command the session left running in the background, opened here: the end of its output as the computer reads it
// when asked (`background.get`, a read sent again while unanswered), and a Stop (`background.stop`), sent once since
// it acts on the computer, answered with `background.stopped`. The list's own row says when it ended, for every phone.

type Output = Extract<Message, { type: "background.output" }>;
type Stopped = Extract<Message, { type: "background.stopped" }>;

const REASONS = new Set(["no-file", "unreadable", "unknown"]);

/** The computer's answer as the output view shows it; a reason this phone does not know reads as unreadable. */
export function outputOf(m: Output): BackgroundOutput {
  if (m.reason !== undefined && m.text === "") {
    return { status: "none", reason: REASONS.has(m.reason) ? m.reason as "no-file" | "unreadable" | "unknown" : "unreadable" };
  }
  return { status: "ready", text: m.text, isCut: m.isCut === true };
}

/** A Stop's answer: `ended` means it had already stopped, as the person wanted. */
export function stopOf(m: Stopped): BackgroundStop {
  if (m.result === "stopped" || m.result === "ended") return { step: "stopped" };
  if (m.result === "refused") return { step: "refused", ...(m.reason && { reason: m.reason }) };
  return { step: "failed" };
}

export function backgroundControls(send: (message: Outgoing) => Promise<unknown>) {
  const outputs = new Map<string, Signal<BackgroundOutput>>();
  const stops = new Map<string, Signal<BackgroundStop>>();
  /** Outputs asked for and not answered yet. */
  const waiting = new Set<string>();
  const key = (sessionId: string, taskId: string) => JSON.stringify([sessionId, taskId]);

  /** The output as held, asked for again now; the text held stays shown until the answer replaces it. */
  function output(sessionId: string, taskId: string): Accessor<BackgroundOutput> {
    const id = key(sessionId, taskId);
    let entry = outputs.get(id);
    if (!entry) outputs.set(id, entry = createSignal<BackgroundOutput>({ status: "loading" }));
    const [held, set] = entry;
    waiting.add(id);
    askPatiently(() => void send({ type: "background.get", sessionId, taskId }), () => waiting.has(id), () => {
      waiting.delete(id);
      if (held().status === "loading") set({ status: "none", reason: "unavailable" });
    });
    return held;
  }

  function stop(sessionId: string, taskId: string): Accessor<BackgroundStop> {
    const id = key(sessionId, taskId);
    const entry = createSignal<BackgroundStop>({ step: "asking" });
    stops.set(id, entry);
    void send({ type: "background.stop", sessionId, taskId });
    setTimeout(() => { if (entry[0]().step === "asking") entry[1]({ step: "failed" }); }, ANSWER_WAIT_MS);
    return entry[0];
  }

  /** Takes the computer's answers about background commands; false for any other message. */
  function receive(message: Message): boolean {
    if (message.type === "background.output") {
      const id = key(message.sessionId, message.taskId);
      waiting.delete(id);
      outputs.get(id)?.[1](outputOf(message));
      return true;
    }
    if (message.type !== "background.stopped") return false;
    const entry = stops.get(key(message.sessionId, message.taskId));
    // A local timeout can precede the computer's answer. Once stopped, this task is finished.
    if (entry && entry[0]().step !== "stopped") entry[1](stopOf(message));
    return true;
  }

  return { output, stop, receive };
}
