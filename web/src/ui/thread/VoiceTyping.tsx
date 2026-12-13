import { Index, Match, Show, Switch } from "solid-js";

import { t } from "../../i18n";
import type { MessageKey } from "../../i18n/en";
import { isSettingUp, type VoiceFailure } from "../../model/voice";
import { Icon } from "../Icon";
import { WorkingMark } from "../Mark";
import { Sheet } from "../Sheet";
import type { VoiceTyping } from "./voice-typing";
import "../../styles/voice.css";

// What voice typing draws (its state in voice-typing.ts): the microphone, the recording in the box's place, one quiet
// line above the box, and the sheet that turns it on.

/** The microphone beside Send, where this browser records and the computer turns speech into text. */
export function VoiceButton(props: { voice: VoiceTyping }) {
  return (
    <Show when={props.voice.isShown()}>
      <button
        type="button"
        class="voice-mic"
        aria-label={t("voice.start")}
        title={t("voice.start")}
        disabled={!props.voice.isLive() || props.voice.step() !== "idle"}
        onClick={props.voice.tap}
      >
        <Show when={props.voice.step() === "idle"} fallback={<WorkingMark size={16} />}>
          <Icon name="microphone" size={20} />
        </Show>
      </button>
    </Show>
  );
}

const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

/** The recording under way, in the message box's place: drop it, how long and how loud it is, and done. */
export function VoiceBar(props: { voice: VoiceTyping }) {
  return (
    <Show when={props.voice.step() === "recording"}>
      <div class="voice-bar" role="group" aria-label={t("voice.recording")}>
        <button type="button" class="voice-drop" aria-label={t("voice.cancel")} title={t("voice.cancel")} onClick={props.voice.cancel}>
          <Icon name="x" size={18} />
        </button>
        <span class="voice-time tabular" role="timer">{clock(props.voice.elapsed())}</span>
        <span class="voice-meter" aria-hidden="true">
          <Index each={props.voice.levels()}>{level => <i style={{ "--level": level().toFixed(2) }} />}</Index>
        </span>
        <button
          // Enter or Space ends what a key or a tap on the microphone began.
          ref={el => queueMicrotask(() => el.focus({ preventScroll: true }))}
          type="button"
          class="voice-done"
          aria-label={t("voice.done")}
          title={t("voice.done")}
          onClick={props.voice.done}
        >
          <Icon name="check" size={18} />
        </button>
      </div>
    </Show>
  );
}

/** Above the box: the recording on its way to being text, or in one line why it is not. */
export function VoiceLine(props: { voice: VoiceTyping }) {
  return (
    <Switch>
      <Match when={props.voice.step() === "hearing"}>
        <div class="voice-line" role="status">
          <WorkingMark size={14} />
          <span>{t("voice.hearing")}</span>
          <button type="button" class="voice-act" onClick={props.voice.cancel}>{t("common.cancel")}</button>
        </div>
      </Match>
      <Match when={props.voice.note()}>
        {note => (
          <div class="voice-line is-warn" role="status">
            <span>{t(note().text)}</span>
            <Show when={note().canRetry}>
              <button type="button" class="voice-act" onClick={props.voice.retry}>{t("bubble.retry")}</button>
            </Show>
          </div>
        )}
      </Match>
    </Switch>
  );
}

const FAILED: Record<VoiceFailure, MessageKey> = {
  unsupported: "voice.error.unsupported",
  "no-unpacker": "voice.error.no-unpacker",
  "no-space": "voice.error.no-space",
  offline: "voice.error.offline",
  failed: "voice.error.failed",
  timeout: "voice.error.timeout",
};

const megabytes = (bytes: number) => String(Math.round(bytes / 1_000_000));

/** The first tap: what turning voice typing on does, how it goes on the computer, and that it is on. */
export function VoiceSheet(props: { voice: VoiceTyping }) {
  const { client } = props.voice;
  const computer = () => client.computer()?.name ?? "";
  const setup = client.voiceSetup;
  const getting = () => {
    const now = setup();
    return now?.step === "getting" ? now : undefined;
  };
  const failure = () => {
    const now = setup();
    return now?.step === "failed" ? FAILED[now.reason] : undefined;
  };
  const isOn = () => client.voice()?.isOn === true;
  const progress = () => {
    const now = getting();
    if (now) return t("voice.on.getting", { received: megabytes(now.received), total: megabytes(now.total) });
    return t(setup()?.step === "unpacking" ? "voice.on.unpacking" : "voice.on.asking", { computer: computer() });
  };
  const percent = () => Math.min(100, Math.floor(((getting()?.received ?? 0) / (getting()?.total ?? 1)) * 100));
  return (
    <Sheet isOpen={props.voice.isSheetOpen()} label={t("voice.start")} onClose={props.voice.closeSheet}>
      <header class="sheet-title"><b>{t("voice.start")}</b></header>
      <div class="voice-sheet">
        <Switch>
          <Match when={isOn()}>
            <p role="status">{t("voice.on.ready")}</p>
            <button type="button" class="cta" onClick={props.voice.closeSheet}>
              <Icon name="check" size={17} />
              {t("install.done")}
            </button>
          </Match>
          <Match when={isSettingUp(setup())}>
            <p>{t("voice.on.leave")}</p>
            <div class="voice-progress" role="progressbar" aria-label={t("voice.start")} aria-valuemin={0} aria-valuemax={100}
              aria-valuenow={getting() ? percent() : undefined} classList={{ "is-open": !getting() }} style={{ "--done": `${percent()}%` }}><i /></div>
            <small class="tabular" role="status">
              {progress()}
            </small>
          </Match>
          <Match when={true}>
            <p>{t("voice.on.what", { computer: computer() })}</p>
            <p>{t("voice.on.download", { computer: computer(), size: megabytes(client.voice()?.download ?? 0) })}</p>
            <Show when={failure()}>{why => <p class="is-warn" role="alert">{t(why())}</p>}</Show>
            <button type="button" class="cta" disabled={!props.voice.isLive()} onClick={client.turnOnVoice}>
              <Icon name="downloadSimple" size={17} />
              {t(failure() ? "bubble.retry" : "voice.on.action")}
            </button>
          </Match>
        </Switch>
      </div>
    </Sheet>
  );
}
