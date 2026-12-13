import { Show, createSignal } from "solid-js";

import { t } from "../i18n";
import { Icon } from "./Icon";
import { PairLinkForm } from "./PairLinkForm";

/**
 * On a computer, pairing this browser instead of a phone: Scan code with its
 * camera, or a pairing link pasted (PairLinkForm).
 */
export function PairThisBrowser(props: { onScan: () => void }) {
  const [isLinkOpen, setLinkOpen] = createSignal(false);

  return (
    <div class="pair-here">
      <p class="pair-here-label">{t("computer.here")}</p>
      <div class="pair-here-actions">
        <button class="pair-alt scan-button" type="button" onClick={() => props.onScan()}>
          <Icon name="scan" size={17} />
          {t("welcome.scan")}
        </button>
        <button class="pair-alt" type="button" aria-expanded={isLinkOpen()} onClick={() => setLinkOpen(open => !open)}>
          <Icon name="link" size={17} />
          {t("computer.link")}
        </button>
      </div>
      <Show when={isLinkOpen()}>
        <PairLinkForm goLabel={t("computer.linkGo")} isFocused />
      </Show>
    </div>
  );
}
