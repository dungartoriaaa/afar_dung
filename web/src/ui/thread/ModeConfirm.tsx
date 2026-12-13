import { Show, createSignal, onCleanup } from "solid-js";

import { buzz } from "../../app/haptics";
import { lockMethod, unlock } from "../../app/lock";
import { t } from "../../i18n";
import { Icon } from "../Icon";
import { HoldChoice } from "./decision/Choices";
import { confirmWay } from "./mode-switch";

/**
 * The step before the phone asks for a mode that lets Claude do more without
 * asking: the phone's screen lock where the app lock has a passkey, else a
 * hold, as for an approval. `asksComputer`: the computer then asks too.
 */
export function ModeConfirm(props: { label: string; asksComputer: boolean; onConfirmed: () => void }) {
  const [isMissed, setMissed] = createSignal(false);
  const [isAsking, setAsking] = createSignal(false);
  let closed = false;
  onCleanup(() => { closed = true; });
  const label = () => t("sheet.modeSwitch", { mode: props.label });

  async function withLock() {
    setAsking(true);
    setMissed(false);
    const result = await unlock();
    if (closed) return;
    setAsking(false);
    if (result !== "unlocked") {
      setMissed(true);
      return;
    }
    buzz();
    props.onConfirmed();
  }

  return (
    <div class="mode-confirm">
      <Show
        when={confirmWay(lockMethod()) === "passkey"}
        fallback={<HoldChoice label={label()} hint={t("sheet.modeHoldHint")} onDone={() => { buzz(); props.onConfirmed(); }} />}
      >
        <button class="choice hold" disabled={isAsking()} aria-description={t("sheet.modeUnlock")} onClick={() => void withLock()}>
          <span class="choice-label">{label()}</span>
          <span class="hold-hint">
            <Icon name="lock" size={14} />
          </span>
        </button>
      </Show>
      <Show when={isMissed()}>
        <p class="sheet-note">{t("lock.missed")}</p>
      </Show>
      <Show when={props.asksComputer}>
        <p class="sheet-note">{t("sheet.modeThenComputer")}</p>
      </Show>
    </div>
  );
}
