import { Show } from "solid-js";

import { isPrivateTab } from "../app/private-tab";
import { t } from "../i18n";
import type { MessageKey } from "../i18n/en";
import { Icon } from "./Icon";
import "../styles/native.css";

/** A private tab forgets Afar when it closes (app/private-tab.ts): one calm line saying so, and what to do. */
export function PrivateTabNote(props: { text: MessageKey }) {
  return (
    <Show when={isPrivateTab()}>
      <aside class="inapp calm private-note" role="note" aria-labelledby="private-title">
        <span class="inapp-icon"><Icon name="eyeSlash" size={18} /></span>
        <div class="inapp-text">
          <b id="private-title">{t("private.title")}</b>
          <p>{t(props.text)}</p>
        </div>
      </aside>
    </Show>
  );
}
