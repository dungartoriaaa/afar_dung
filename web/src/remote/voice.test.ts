import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Message } from "@afar/protocol";

import type { FileDraft } from "../model/files";
import { SETUP_WAIT_MS, TEXT_WAIT_MS, voiceControls } from "./voice";
import type { Outgoing } from "./wire";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function device() {
  const sent: Outgoing[] = [];
  const parts: FileDraft[] = [];
  const controls = voiceControls(async message => void sent.push(message), async files => void parts.push(...files));
  const list = (voice?: { isOn: boolean; download?: number }) =>
    controls.receive({ v: 1, type: "session.list", sessions: [], ...(voice && { voice }) });
  const step = (requestId: string, step: string, more: object = {}) => controls.receive({ v: 1, type: "voice.step", requestId, step, ...more } as Message);
  return { ...controls, sent, parts, list, step };
}
const idOf = (message: Outgoing | undefined) => (message as { requestId: string }).requestId;

it("offers nothing on a computer whose Afar says nothing of it", () => {
  const d = device();
  expect(d.list()).toBe(false);
  expect(d.offer()).toBeUndefined();
  d.turnOn();
  expect(d.sent).toEqual([]);
});

it("turns it on once, showing how far the computer is, then that it is on", () => {
  const d = device();
  d.list({ isOn: false, download: 911_000_000 });
  d.turnOn();
  d.turnOn();
  expect(d.sent.map(m => m.type)).toEqual(["voice.on"]);
  expect(d.setup()).toEqual({ step: "asking" });
  const id = idOf(d.sent[0]);
  d.step("another-phone", "getting", { received: 1, total: 2 });
  expect(d.setup()).toEqual({ step: "asking" });
  d.step(id, "getting", { received: 100, total: 911 });
  expect(d.setup()).toEqual({ step: "getting", received: 100, total: 911 });
  d.step(id, "unpacking");
  d.step(id, "a-step-of-a-newer-afar");
  expect(d.setup()).toEqual({ step: "unpacking" });
  d.step(id, "ready");
  expect(d.offer()).toEqual({ isOn: true });
  // A list of a session that has not looked yet takes nothing away; one that says off does.
  d.list();
  expect(d.offer()).toEqual({ isOn: true });
  d.list({ isOn: false, download: 911_000_000 });
  expect(d.offer()?.isOn).toBe(false);
  expect(d.setup()).toBeUndefined();
});

it("says why it stopped, and asks again after that", () => {
  const d = device();
  d.list({ isOn: false, download: 1 });
  d.turnOn();
  d.step(idOf(d.sent[0]), "failed", { reason: "offline" });
  expect(d.setup()).toEqual({ step: "failed", reason: "offline" });
  d.turnOn();
  vi.advanceTimersByTime(SETUP_WAIT_MS);
  expect(d.setup()).toEqual({ step: "failed", reason: "timeout" });
  // A word that comes late after all is shown.
  d.step(idOf(d.sent[1]), "getting", { received: 5, total: 9 });
  expect(d.setup()).toEqual({ step: "getting", received: 5, total: 9 });
});

it("sends a recording's files, then the ask that names them, and takes the text of that ask alone", async () => {
  const d = device();
  d.list({ isOn: true });
  const heard = d.hear([new Blob(["one"]), new Blob(["three"])]);
  await vi.advanceTimersByTimeAsync(0);
  const ask = d.sent[0] as Extract<Outgoing, { type: "voice.send" }>;
  expect(ask.files).toEqual(d.parts.map(p => ({ fileId: p.id, size: p.size })));
  expect(ask.files.map(f => f.size)).toEqual([3, 5]);
  expect(d.receive({ v: 1, type: "voice.text", requestId: "another", text: "not this" })).toBe(true);
  d.receive({ v: 1, type: "voice.text", requestId: ask.requestId, text: "Run the tests." });
  expect(await heard).toEqual({ text: "Run the tests." });
});

it("reads every other answer as a reason, and no answer as a failure", async () => {
  const d = device();
  d.list({ isOn: true });
  const answer = async (reason?: string) => {
    const heard = d.hear([new Blob(["x"])]);
    await vi.advanceTimersByTimeAsync(0);
    if (reason) d.receive({ v: 1, type: "voice.text", requestId: idOf(d.sent.at(-1)), reason });
    else await vi.advanceTimersByTimeAsync(TEXT_WAIT_MS);
    return heard;
  };
  expect(await answer("busy")).toEqual({ reason: "busy" });
  expect(await answer("missing")).toEqual({ reason: "failed" });
  expect(await answer()).toEqual({ reason: "failed" });
  // Turned off on the computer meanwhile: the next tap explains it again.
  expect(await answer("off")).toEqual({ reason: "failed" });
  expect(d.offer()?.isOn).toBe(false);
});
