import { Show, createSignal, onCleanup } from "solid-js";

import { t } from "../i18n";
import { Icon } from "./Icon";
import { QrCode } from "./QrCode";
import { copyText } from "./thread/copy-text";

/** How long the copy button shows its tick. */
const COPIED_MS = 1_800;

/**
 * On a computer's first screen: Afar is made for the phone, so this page's own
 * address as a QR, to open it there in one scan, and as text to copy or type.
 */
export function OpenOnPhone() {
  const address = location.origin;
  const [isCopied, setCopied] = createSignal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));

  const copy = async () => {
    // Where even the older copy is refused, the address stays on screen to select.
    if (!(await copyText(address))) return;
    setCopied(true);
    clearTimeout(timer);
    timer = setTimeout(() => setCopied(false), COPIED_MS);
  };

  // AirDrop on a Mac, Nearby Share or Phone Link on Windows: the computer's own way to a phone.
  const canShare = typeof navigator.share === "function";
  const share = () => void navigator.share({ title: "Afar", url: address }).catch(() => undefined);

  return (
    <aside class="phone-help" aria-labelledby="phone-help-title">
      <span class="phone-help-icon"><Icon name="deviceMobile" size={19} /></span>
      <h2 id="phone-help-title" class="phone-help-title">{t("computer.title")}</h2>
      <p class="phone-help-body">{t("computer.body")}</p>
      <QrCode text={address} label={t("computer.qr")} />
      <div class="phone-address">
        <span class="mono" translate="no">{location.host}</span>
        <button class="ib" type="button" aria-label={t("computer.copy")} data-tip={t(isCopied() ? "computer.copied" : "computer.copy")} onClick={() => void copy()}>
          <Icon name={isCopied() ? "check" : "copy"} size={16} />
        </button>
        <Show when={canShare}>
          <button class="ib" type="button" aria-label={t("computer.share")} data-tip={t("computer.share")} onClick={share}>
            <Icon name="arrowUp" size={16} />
          </button>
        </Show>
      </div>
      <p class="visually-hidden" aria-live="polite">{isCopied() ? t("computer.copied") : ""}</p>
    </aside>
  );
}
