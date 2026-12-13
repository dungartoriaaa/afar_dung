import { Show, createSignal, onCleanup } from "solid-js";

import { t } from "../../i18n";
import { Icon } from "../Icon";
import { stoppedLimitText } from "../plan-limit-text";

const TICK_MS = 15_000;

/**
 * A session whose last turn stopped on a full plan window (ux.md Flow 4): when
 * it resets, and from then on Continue, which sends "continue" as a prompt.
 * Nothing resumes without that tap.
 */
export function LimitNotice(props: { kind: string; resetsAt: number; onContinue: () => void }) {
  const [now, setNow] = createSignal(Date.now());
  const timer = setInterval(() => setNow(Date.now()), TICK_MS);
  onCleanup(() => clearInterval(timer));
  const isReset = () => now() >= props.resetsAt;
  return (
    <div class="limit-notice" role="status">
      <Icon name="timer" size={15} />
      <span class="limit-text">
        {stoppedLimitText(props.kind, props.resetsAt, now())}
      </span>
      <Show when={isReset()}>
        <button class="limit-continue" onClick={() => props.onContinue()}>
          <Icon name="retry" size={13} />
          {t("limit.continue")}
        </button>
      </Show>
    </div>
  );
}
