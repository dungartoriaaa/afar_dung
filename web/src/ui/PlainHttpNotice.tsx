import { Show, createSignal } from "solid-js";

import { t } from "../i18n";
import { isNoticeDue, noticeSeen } from "../model/plain-http";
import { Icon } from "./Icon";
import "../styles/native.css";

/**
 * Once per device, on a page served over plain http on a private network
 * (model/plain-http.ts): what stays safe, what does not, and what to use day
 * to day. Settings keeps a small marker after it is closed.
 */
export function PlainHttpNotice() {
  const [isShown, setShown] = createSignal(isNoticeDue());
  const close = () => {
    noticeSeen();
    setShown(false);
  };
  return (
    <Show when={isShown()}>
      <aside class="inapp calm" role="note" aria-labelledby="plain-http-title">
        <span class="inapp-icon"><Icon name="info" size={18} /></span>
        <div class="inapp-text">
          <b id="plain-http-title">{t("plainHttp.title")}</b>
          <p>{t("plainHttp.body")}</p>
        </div>
        <div class="inapp-actions">
          <button class="inapp-copy" type="button" onClick={close}>
            <Icon name="check" size={16} />
            {t("plainHttp.ok")}
          </button>
        </div>
      </aside>
    </Show>
  );
}
