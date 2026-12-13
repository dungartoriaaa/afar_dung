import type { Message } from "@afar/protocol";

import { afarUpdateControls } from "./afar-update";
import type { Outgoing } from "./wire";

// The demo computer's side of updating Afar, answered as a computer with this Afar would: through the same controls
// the live client uses, so the demo shows the real offer, progress and result. Only with `&update` in the address
// (`?demo&update`): the demo is otherwise up to date, as the screenshots of Settings expect. `&update=busy` (or
// `no-claude`, `not-github`, `failed`, `current`) answers that way instead.

/** The Afar the demo computer runs, and the newer one it offers. */
export const DEMO_UPDATE = { running: "0.1.0", latest: "0.1.1" };
/** How long the demo computer takes to start the update, and then to install it. */
const START_MS = 300;
export const DEMO_INSTALL_MS = 1_500;

/** `answer`: the address's `update` value; undefined for a demo computer that is up to date. */
export function demoAfarUpdate(answer: string | undefined, startMs = START_MS, installMs = DEMO_INSTALL_MS) {
  const controls = afarUpdateControls(async message => reply(message));
  const deliver = (message: Message) => controls.receive(message);
  const list = (isOffered: boolean) =>
    deliver({ v: 1, type: "session.list", sessions: [], ...(isOffered && { update: DEMO_UPDATE }) });
  if (answer !== undefined) list(true);

  function reply(message: Outgoing) {
    if (message.type !== "afar.update") return;
    const { requestId } = message;
    const say = (step: string, more: { reason?: string; version?: string } = {}) =>
      deliver({ v: 1, type: "afar.updating", requestId, step, ...more });
    setTimeout(() => {
      if (answer === "current") return say("current");
      if (answer) return say("failed", { reason: answer });
      say("updating");
      setTimeout(() => {
        say("reloading", { version: DEMO_UPDATE.latest });
        // The sessions come back on the new Afar, whose list offers nothing more.
        setTimeout(() => list(false), installMs);
      }, installMs);
    }, startMs);
  }

  return controls;
}
