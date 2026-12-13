import { Show, createSignal } from "solid-js";

import { openPairing, pairingFragment } from "../app/scan";
import { t } from "../i18n";
import { Icon } from "./Icon";
import "../styles/new-session.css";

/**
 * A pairing link pasted in. It goes the scanner's way exactly (app/scan.ts):
 * only this app's pairing links are taken, and the code still has to be typed
 * on the computer.
 */
export function PairLinkForm(props: { goLabel: string; isFocused?: boolean }) {
  const [link, setLink] = createSignal("");
  const [isWrong, setWrong] = createSignal(false);

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    const fragment = pairingFragment(link(), location.origin);
    if (fragment) openPairing(fragment);
    else setWrong(true);
  };

  return (
    <>
      <form class="pair-link" onSubmit={submit}>
        <input
          ref={el => props.isFocused && queueMicrotask(() => el.focus())}
          class="np-input"
          type="url"
          inputmode="url"
          autocomplete="off"
          spellcheck={false}
          placeholder={t("computer.linkField")}
          aria-label={t("computer.linkField")}
          aria-invalid={isWrong()}
          value={link()}
          onInput={event => {
            setLink(event.currentTarget.value);
            setWrong(false);
          }}
        />
        <button class="np-go" type="submit" aria-label={props.goLabel} disabled={!link().trim()}>
          <Icon name="arrowRight" size={18} />
        </button>
      </form>
      <Show when={isWrong()}>
        <p class="np-note warn" role="alert">{t("computer.linkWrong")}</p>
      </Show>
    </>
  );
}
