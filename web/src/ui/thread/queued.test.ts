import { describe, expect, it } from "vitest";

import { en } from "../../i18n/en";
import { lastEditable, queuedActions, queuedState } from "./queued";

const held = { id: "a", text: "first", isHeld: true };
const onItsWay = { id: "o", text: "first" };

describe("a queued message's bubble", () => {
  it("identifies the interrupt before pressing it and while the message waits to go next", () => {
    expect(en["composer.sendNow"]).toBe("Send now");
    expect(en["composer.sendNowHint"]).toBe("Stops the current step and sends this message next");
    expect(en[queuedState({ ...held, isNow: true }, false)]).toBe("Sending now");
    expect(en["composer.stop"]).toBe("Stop current turn");
  });

  it("offers Send now, Edit and Remove while the computer holds it, Send now only where Claude Code can take it mid-turn", () => {
    expect(queuedActions(held, true)).toEqual({ now: true, edit: true, remove: true });
    expect(queuedActions(held, false)).toEqual({ now: false, edit: true, remove: true });
    expect(queuedActions({ ...held, isTaken: true }, true)).toEqual({ now: false, edit: false, remove: false });
    expect(queuedActions({ ...held, isNow: true }, true)).toEqual({ now: false, edit: false, remove: false });
  });

  it("offers no Edit or Remove before the computer says it holds it, since Claude Code takes a message mid-turn at once", () => {
    expect(queuedActions(onItsWay, true)).toEqual({ now: true, edit: false, remove: false });
    expect(lastEditable([onItsWay])).toBeUndefined();
    // Remove pressed: nothing more until the computer answers, and the bubble says it is being removed.
    const removing = { ...held, isRemoving: true };
    expect(queuedActions(removing, true)).toEqual({ now: false, edit: false, remove: false });
    expect(queuedState(removing, false)).toBe("composer.removing");
    expect(en["composer.removing"]).toBe("Removing");
  });

  it("keeps a queued item intact when the composer cannot recover every attachment", () => {
    for (const item of [{ ...held, files: ["notes.txt"] }, { ...held, imageIds: ["not-on-this-device"] }]) {
      expect(queuedActions(item, true)).toEqual({ now: true, edit: false, remove: true });
      expect(lastEditable([item])).toBeUndefined();
    }
  });

  it("says why it waits", () => {
    expect(queuedState(held, false)).toBe("composer.queuedTag");
    expect(queuedState(held, true)).toBe("composer.queueHintTurn");
    expect(queuedState({ ...held, waitsFor: "dialog" }, false)).toBe("composer.waitingDialog");
    expect(queuedState({ ...held, isNow: true }, false)).toBe("composer.sendingNow");
    expect(queuedState({ ...held, isTaken: true }, false)).toBe("composer.taken");
    // Claude Code has it for the running turn's next step: it says so and offers Send now alone, as Claude Code's queue does.
    const step = { ...held, isTaken: true, waitsFor: "step" as const };
    expect(queuedState(step, false)).toBe("composer.afterStep");
    expect(queuedActions(step, true)).toEqual({ now: true, edit: false, remove: false });
    expect(queuedActions(step, false)).toEqual({ now: false, edit: false, remove: false });
    // Send now pressed: the turn ends for it, and it reads as sending until its row comes.
    expect(queuedState({ ...step, isNow: true }, false)).toBe("composer.sendingNow");
    expect(queuedActions({ ...step, isNow: true }, true)).toEqual({ now: false, edit: false, remove: false });
  });

  it("Up on an empty box edits the newest one still held", () => {
    const queue = [held, { id: "b", text: "second", isHeld: true }, { id: "c", text: "third", isTaken: true }];
    expect(lastEditable(queue)?.id).toBe("b");
    expect(lastEditable([{ ...held, isNow: true }])).toBeUndefined();
  });
});
