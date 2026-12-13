import { Match, Switch, createContext, useContext } from "solid-js";

import { t } from "../../i18n";
import { sendState } from "../../model/send-state";
import type { ThreadItem } from "../../model/types";
import { Icon } from "../Icon";

/** The open thread's own messages: which one shows its check, and sending one again. */
export const SendStates = createContext<{ newestOwn(): string | undefined; retry(text: string): void; computer: string }>();

/**
 * Under the phone's own message, quietly: a clock while it is on its way, a
 * check once the computer has it, and "Not sent" with Retry when it did not.
 */
export function SendMark(props: { item: Extract<ThreadItem, { kind: "user" }> }) {
  const states = useContext(SendStates);
  const state = () => (states ? sendState(props.item, states.newestOwn()) : undefined);
  return (
    <Switch>
      <Match when={state() === "sending"}>
        <span class="send-mark" role="status" aria-label={t("bubble.sending")}><Icon name="clock" size={12} /></span>
      </Match>
      <Match when={state() === "delivered"}>
        <span class="send-mark is-done" aria-label={t("bubble.delivered", { computer: states?.computer ?? "" })}>
          <Icon name="check" size={12} />
        </span>
      </Match>
      <Match when={state() === "failed"}>
        <span class="send-mark is-failed">
          {t("bubble.failed")}
          <button type="button" class="send-retry" onClick={() => states?.retry(props.item.text)}>
            <Icon name="retry" size={12} />
            {t("bubble.retry")}
          </button>
        </span>
      </Match>
    </Switch>
  );
}
