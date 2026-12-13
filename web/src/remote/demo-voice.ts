import type { Message } from "@afar/protocol";

import type { Outgoing } from "./wire";
import { voiceControls } from "./voice";

// The demo computer's side of voice typing, answered as a computer with this Afar would, through the same controls the
// live client uses: the real sheet, progress and recording, with a sentence made up here in place of what was said.
// On from the start; with `&voice=off` in the address the first tap turns it on, and `&voice=offline` (or `no-space`,
// `busy`, any reason of `voice.step` or `voice.text`) answers that way instead.

export const DEMO_DOWNLOAD = 911_000_000;
export const DEMO_WORDS = "Run the tests again and tell me what still fails.";
/** Between two words of the demo computer. */
export const DEMO_VOICE_MS = 500;

export function demoVoice(answer: string | undefined, paceMs = DEMO_VOICE_MS) {
  const controls = voiceControls(async message => reply(message), async () => {});
  const deliver = (message: Message) => controls.receive(message);
  deliver({ v: 1, type: "session.list", sessions: [], voice: answer === undefined || answer === "busy" ? { isOn: true } : { isOn: false, download: DEMO_DOWNLOAD } });

  function reply(message: Outgoing) {
    if (message.type === "voice.on") {
      const say = (step: string, more: { received?: number; total?: number; reason?: string } = {}) =>
        deliver({ v: 1, type: "voice.step", requestId: message.requestId, step, ...more });
      const steps = [
        ...[0.08, 0.31, 0.57, 0.84, 1].map(part => () => say("getting", { received: part * DEMO_DOWNLOAD, total: DEMO_DOWNLOAD })),
        () => say("unpacking"),
        () => (answer === "off" || answer === undefined ? say("ready") : say("failed", { reason: answer })),
      ];
      // Unpacking takes the longest after the download, as it does on a computer.
      steps.forEach((step, i) => setTimeout(step, (i === steps.length - 1 ? i + 3 : i + 1) * paceMs));
    } else if (message.type === "voice.send") {
      const { requestId } = message;
      setTimeout(() => deliver({ v: 1, type: "voice.text", requestId, ...(answer === "busy" ? { reason: "busy" } : { text: DEMO_WORDS }) }), 2 * paceMs);
    }
  }

  return controls;
}
