import { Show, createSignal, onCleanup } from "solid-js";

import { t } from "../../i18n";
import type { OpeningSession } from "../../model/types";
import { OPENING_LATE_MS } from "../starting-text";

export { OPENING_LATE_MS };

/** Stands in for a thread whose session the computer is still starting. */
export function OpeningNotice(props: { opening: OpeningSession }) {
  const [isLate, setLate] = createSignal(Date.now() - props.opening.at >= OPENING_LATE_MS);
  const timer = setTimeout(() => setLate(true), Math.max(0, props.opening.at + OPENING_LATE_MS - Date.now()));
  onCleanup(() => clearTimeout(timer));

  return (
    <div class="opening" role="status">
      <Show when={isLate()} fallback={<><b>{t("thread.opening", { name: props.opening.name })}</b><span class="mono muted">{props.opening.folder}</span></>}>
        <b>{t("thread.openingLate")}</b>
        <span class="mono muted">{props.opening.folder}</span>
      </Show>
    </div>
  );
}
