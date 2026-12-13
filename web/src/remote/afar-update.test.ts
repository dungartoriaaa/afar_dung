import { afterEach, describe, expect, it, vi } from "vitest";
import type { Message } from "@afar/protocol";

import { afarUpdateControls, UPDATE_WAIT_MS } from "./afar-update";
import type { Outgoing } from "./wire";

type Ask = Extract<Outgoing, { type: "afar.update" }>;

const RELEASE = { running: "0.1.0", latest: "0.1.1" };

function controls() {
  const sent: Ask[] = [];
  const update = afarUpdateControls(async message => {
    if (message.type === "afar.update") sent.push(message);
  });
  const listed = (release?: { running: string; latest: string }) =>
    update.receive({ v: 1, type: "session.list", sessions: [], ...(release && { update: release }) });
  const hear = (step: string, more: { reason?: string; version?: string; requestId?: string } = {}) =>
    update.receive({ v: 1, type: "afar.updating", requestId: sent.at(-1)?.requestId ?? "none", step, ...more } as Message);
  return { update, sent, listed, hear };
}

afterEach(() => vi.useRealTimers());

describe("updating Afar from a device", () => {
  it("offers what the computer's latest session list offers, and nothing once a list leaves it out", () => {
    const { update, listed } = controls();
    expect(update.offer()).toBeUndefined();
    // The list is left to the rest of the client.
    expect(listed(RELEASE)).toBe(false);
    expect(update.offer()).toEqual(RELEASE);
    listed();
    expect(update.offer()).toBeUndefined();
  });

  it("asks only a computer that offers a release, once while it runs", () => {
    const { update, sent, listed } = controls();
    update.update();
    expect(sent).toEqual([]);
    expect(update.progress()).toBeUndefined();

    listed(RELEASE);
    update.update();
    update.update();
    expect(sent).toEqual([{ type: "afar.update", requestId: expect.any(String) }]);
    expect(update.progress()).toEqual({ step: "asking" });
  });

  it("shows the install, then the new version each session picks up, past the next list without an offer", () => {
    const { update, listed, hear } = controls();
    listed(RELEASE);
    update.update();
    expect(hear("updating")).toBe(true);
    expect(update.progress()).toEqual({ step: "updating" });
    hear("reloading", { version: "0.1.1" });
    expect(update.progress()).toEqual({ step: "reloading", version: "0.1.1" });
    // The sessions come back on the new Afar, which offers nothing more: the result stays.
    listed();
    expect(update.progress()).toEqual({ step: "reloading", version: "0.1.1" });
    // A later release is offered again.
    listed({ running: "0.1.1", latest: "0.1.2" });
    expect(update.progress()).toBeUndefined();
    expect(update.offer()).toEqual({ running: "0.1.1", latest: "0.1.2" });
  });

  it("names the offered release when the computer's answer names none", () => {
    const { update, listed, hear } = controls();
    listed(RELEASE);
    update.update();
    hear("reloading");
    expect(update.progress()).toEqual({ step: "reloading", version: "0.1.1" });
    // The same offer still listed, as a session not reloaded yet may say: the result stays.
    listed(RELEASE);
    expect(update.progress()).toEqual({ step: "reloading", version: "0.1.1" });
  });

  it("reads the computer's reasons, any other as failed, and lets the person ask again", () => {
    for (const [reason, read] of [["no-claude", "no-claude"], ["not-github", "not-github"], ["busy", "busy"], ["failed", "failed"],
      ["disk-full", "failed"], [undefined, "failed"]] as const) {
      const { update, sent, listed, hear } = controls();
      listed(RELEASE);
      update.update();
      hear("failed", reason ? { reason } : {});
      expect(update.progress()).toEqual({ step: "failed", reason: read });
      update.update();
      expect(sent).toHaveLength(2);
    }
  });

  it("reads a step it does not know as a failure", () => {
    const { update, listed, hear } = controls();
    listed(RELEASE);
    update.update();
    hear("exploded");
    expect(update.progress()).toEqual({ step: "failed", reason: "failed" });
  });

  it("keeps a failure while the release is still offered, and drops it with the offer", () => {
    const { update, listed, hear } = controls();
    listed(RELEASE);
    update.update();
    hear("failed", { reason: "busy" });
    listed(RELEASE);
    expect(update.progress()).toEqual({ step: "failed", reason: "busy" });
    listed();
    expect(update.progress()).toBeUndefined();
  });

  it("says when nothing newer was found, until a release is offered again", () => {
    const { update, listed, hear } = controls();
    listed(RELEASE);
    update.update();
    hear("current");
    expect(update.progress()).toEqual({ step: "current" });
    listed();
    expect(update.progress()).toEqual({ step: "current" });
    listed(RELEASE);
    expect(update.progress()).toBeUndefined();
  });

  it("leaves another device's update alone", () => {
    const { update, listed, hear } = controls();
    listed(RELEASE);
    expect(hear("updating", { requestId: "another" })).toBe(true);
    expect(update.progress()).toBeUndefined();
    update.update();
    hear("reloading", { requestId: "another", version: "9.9.9" });
    expect(update.progress()).toEqual({ step: "asking" });
  });

  it("stops waiting after a while without an answer, each answer giving it the whole wait again, and still shows a late one", () => {
    vi.useFakeTimers();
    const { update, listed, hear } = controls();
    listed(RELEASE);
    update.update();
    vi.advanceTimersByTime(UPDATE_WAIT_MS - 1_000);
    hear("updating");
    vi.advanceTimersByTime(UPDATE_WAIT_MS - 1_000);
    expect(update.progress()).toEqual({ step: "updating" });
    vi.advanceTimersByTime(1_000);
    expect(update.progress()).toEqual({ step: "failed", reason: "timeout" });
    hear("reloading", { version: "0.1.1" });
    expect(update.progress()).toEqual({ step: "reloading", version: "0.1.1" });
  });

  it("does not time out once settled", () => {
    vi.useFakeTimers();
    const { update, listed, hear } = controls();
    listed(RELEASE);
    update.update();
    hear("reloading", { version: "0.1.1" });
    vi.advanceTimersByTime(UPDATE_WAIT_MS * 2);
    expect(update.progress()).toEqual({ step: "reloading", version: "0.1.1" });
  });
});
