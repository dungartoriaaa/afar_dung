import { createEffect, createSignal, on, onCleanup } from "solid-js";

import { canRecord, record, type Recording } from "../../app/recorder";
import { keepAwakeWhile } from "../../app/wake-lock";
import type { MessageKey } from "../../i18n/en";
import { recordingFiles } from "../../model/recording";
import { insertSpoken } from "../../model/voice";
import type { RemoteClient } from "../../remote/client";
import { stopReading } from "./read-aloud";

// Voice typing in a message box: the microphone beside Send, the recording in the box's place, and the text put in
// where the caret was, for the person to read and send. Shared by the thread's composer and the one that starts a
// session. A recording is never kept past its text: it goes once the box does, or the person drops it.

export type VoiceClient = Pick<RemoteClient, "connection" | "computer" | "voice" | "voiceSetup" | "turnOnVoice" | "hearRecording">;

/** The message box the text goes into. */
export interface SpokenBox {
  field(): HTMLTextAreaElement | undefined;
  draft(): string;
  setDraft(text: string): void;
  /** The field's height, once its text changed. */
  fit(): void;
}

/** Nothing under way, the browser asking for the microphone, recording, or waiting for the computer's text. */
type Step = "idle" | "opening" | "recording" | "hearing";
export type VoiceNote = { text: MessageKey; canRetry?: boolean };

/** Bars of the level meter, the newest last. */
export const METER_BARS = 28;
const METER_MS = 90;

export type VoiceTyping = ReturnType<typeof createVoiceTyping>;

export function createVoiceTyping(client: VoiceClient, box: SpokenBox) {
  const [step, setStep] = createSignal<Step>("idle");
  const [note, setNote] = createSignal<VoiceNote>();
  const [isSheetOpen, setSheetOpen] = createSignal(false);
  const [elapsed, setElapsed] = createSignal(0);
  const [levels, setLevels] = createSignal<readonly number[]>([]);
  let recording: Recording | undefined;
  let meter: ReturnType<typeof setInterval> | undefined;
  /** The recording's files, held until its text is in the box, so Try again needs no second recording. */
  let files: Blob[] = [];
  /** Counts recordings: an answer to one dropped since is not put in. */
  let turn = 0;

  const isShown = () => canRecord() && (client.voice() !== undefined || step() !== "idle");
  const isLive = () => client.connection() === "live";

  /** The microphone's tap. The first one explains what turning it on does; recording starts inside the tap, as iOS asks. */
  function tap() {
    setNote(undefined);
    if (!client.voice()?.isOn) return setSheetOpen(true);
    void start();
  }

  async function start() {
    const mine = ++turn;
    // An answer being read aloud would be recorded too.
    stopReading();
    setStep("opening");
    let opened: Recording;
    try {
      opened = await record();
    } catch (error) {
      if (mine === turn) end(refusal(error));
      return;
    }
    if (mine !== turn) return opened.cancel();
    recording = opened;
    setStep("recording");
    watch(opened);
    // Samples that cannot be read back (a recording the browser spoiled) are a failure, not silence.
    const samples = await opened.samples.catch(() => null);
    clearInterval(meter);
    recording = undefined;
    if (mine !== turn || samples === undefined) return;
    if (samples === null) return end({ text: "voice.failed" });
    files = recordingFiles(samples);
    if (!files.length) return end({ text: "voice.nothing" });
    await hear();
  }

  function watch(opened: Recording) {
    const from = Date.now();
    setElapsed(0);
    setLevels(Array<number>(METER_BARS).fill(0));
    meter = setInterval(() => {
      setElapsed(Date.now() - from);
      setLevels(all => [...all.slice(1), opened.level()]);
    }, METER_MS);
  }

  /** The held recording to the computer; what comes back goes into the box. */
  async function hear() {
    const mine = ++turn;
    setNote(undefined);
    setStep("hearing");
    const heard = await client.hearRecording(files).catch(() => ({ reason: "failed" as const }));
    if (mine !== turn) return;
    if ("reason" in heard) {
      setStep("idle");
      return setNote({ text: heard.reason === "busy" ? "voice.busy" : "voice.failed", canRetry: true });
    }
    end(heard.text ? undefined : { text: "voice.nothing" });
    if (heard.text) insert(heard.text);
  }

  function insert(spoken: string) {
    const field = box.field();
    const draft = box.draft();
    const next = insertSpoken(draft, field?.selectionStart ?? draft.length, field?.selectionEnd ?? draft.length, spoken);
    const hadFocus = field !== undefined && document.activeElement === field;
    box.setDraft(next.draft);
    queueMicrotask(() => {
      box.fit();
      // On a touch screen a field focused here would raise the keyboard over the text to read.
      if (!field || !(hadFocus || matchMedia("(pointer: fine)").matches)) return;
      field.focus();
      field.setSelectionRange(next.caret, next.caret);
    });
  }

  function end(said?: VoiceNote) {
    files = [];
    setStep("idle");
    setNote(said);
  }

  /** Drops the recording, or stops waiting for its text; the draft stays as it is. */
  function cancel() {
    turn++;
    clearInterval(meter);
    recording?.cancel();
    recording = undefined;
    end();
  }

  // A note goes once the person types on; one that offers another try stays until the message is sent or emptied.
  createEffect(on(box.draft, draft => {
    if (note() && (!note()!.canRetry || !draft)) end();
  }, { defer: true }));
  // Nobody touches the screen while speaking: a phone that locked itself would end the recording.
  keepAwakeWhile(() => step() === "recording");
  // A page that goes out of sight stops recording at once; what was said so far still becomes text.
  const onHide = () => document.visibilityState === "hidden" && recording?.finish();
  document.addEventListener("visibilitychange", onHide);
  onCleanup(() => {
    document.removeEventListener("visibilitychange", onHide);
    cancel();
  });

  return {
    client, step, note, elapsed, levels, isShown, isLive, isSheetOpen,
    tap, cancel,
    done: () => recording?.finish(),
    retry: () => void hear(),
    closeSheet: () => setSheetOpen(false),
  };
}

/** What the browser said when the microphone did not open, for the person. */
function refusal(error: unknown): VoiceNote {
  const name = error instanceof Error || error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return { text: "voice.refused" };
  return { text: name === "NotFoundError" ? "voice.noMicrophone" : "voice.failed" };
}
