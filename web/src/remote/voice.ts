import { createSignal, type Accessor } from "solid-js";
import type { Message } from "@afar/protocol";

import type { FileDraft } from "../model/files";
import { newId } from "../model/ids";
import { newPhotoId } from "../model/photos";
import { isSettingUp, voiceFailure, type Heard, type VoiceOffer, type VoiceSetup } from "../model/voice";
import type { Outgoing } from "./wire";

// Voice typing (docs/phone-app.md): this device records, its computer turns the recording into text. The computer's
// session list says whether it can (`voice`), an older one says nothing and the message box shows no microphone.
// Turned on here once (`voice.on`), it says how that goes (`voice.step`); a recording goes in the parts files travel
// in, then the ask that names them (`voice.send`), answered by its id with the text (`voice.text`).

/** How long turning it on waits for the computer's next word: one comes every few seconds, the first once it reads its mail. */
export const SETUP_WAIT_MS = 90_000;
/** How long a recording waits for its text once it went: the slowest computer, behind another phone's recording. */
export const TEXT_WAIT_MS = 300_000;

type SendParts = (files: readonly FileDraft[]) => Promise<void>;

export function voiceControls(send: (message: Outgoing) => Promise<unknown>, sendParts: SendParts) {
  const [offer, setOffer] = createSignal<VoiceOffer>();
  const [setup, setSetup] = createSignal<VoiceSetup>();
  let asked: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const recordings = new Map<string, (heard: Heard) => void>();

  const show = (next: VoiceSetup) => {
    clearTimeout(timer);
    setSetup(next);
    if (isSettingUp(next)) timer = setTimeout(() => setSetup({ step: "failed", reason: "timeout" }), SETUP_WAIT_MS);
  };

  /** Asks the computer to get voice typing ready; again after a failure, it goes on from where it stopped. */
  function turnOn(): void {
    if (!offer() || isSettingUp(setup())) return;
    asked = newId();
    show({ step: "asking" });
    void send({ type: "voice.on", requestId: asked });
  }

  function stepped(message: Extract<Message, { type: "voice.step" }>) {
    if (message.step === "getting") return show({ step: "getting", received: message.received ?? 0, total: message.total || 1 });
    if (message.step === "unpacking") return show({ step: "unpacking" });
    if (message.step === "failed") return show({ step: "failed", reason: voiceFailure(message.reason) });
    if (message.step !== "ready") return;
    show({ step: "ready" });
    setOffer({ isOn: true });
  }

  /** A recording's files to the computer, and what it heard in them. The files go nowhere else. */
  async function hear(files: readonly Blob[]): Promise<Heard> {
    const drafts = files.map((file): FileDraft => ({ id: newPhotoId(), name: "recording.wav", size: file.size, file }));
    await sendParts(drafts);
    const requestId = newId();
    const answer = new Promise<Heard>(resolve => {
      const late = setTimeout(() => settle({ reason: "failed" }), TEXT_WAIT_MS);
      const settle = (heard: Heard) => {
        clearTimeout(late);
        recordings.delete(requestId);
        resolve(heard);
      };
      recordings.set(requestId, settle);
    });
    await send({ type: "voice.send", requestId, files: drafts.map(d => ({ fileId: d.id, size: d.size })) });
    return answer;
  }

  /** Takes the answers to this device's asks; false for any other message. A session list is read and left to the rest. */
  function receive(message: Message): boolean {
    if (message.type === "session.list") {
      // A list without it comes first from a session that has not looked yet: the box keeps its microphone meanwhile.
      if (message.voice) setOffer(message.voice);
      // Turned off on the computer since: a later tap explains it again.
      if (message.voice?.isOn === false && setup()?.step === "ready") setSetup(undefined);
      return false;
    }
    if (message.type === "voice.step") {
      if (message.requestId === asked) stepped(message);
      return true;
    }
    if (message.type !== "voice.text") return false;
    if (message.reason === "off") setOffer(known => (known ? { ...known, isOn: false } : known));
    recordings.get(message.requestId)?.(message.text !== undefined ? { text: message.text } : { reason: message.reason === "busy" ? "busy" : "failed" });
    return true;
  }

  return { offer: offer as Accessor<VoiceOffer | undefined>, setup: setup as Accessor<VoiceSetup | undefined>, turnOn, hear, receive };
}
