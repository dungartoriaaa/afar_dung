import { Show, createSignal, onCleanup } from "solid-js";

import { chromeIntent, platform, systemBrowser } from "../app/platform";
import { t } from "../i18n";
import { Icon } from "./Icon";
import { copyText } from "./thread/copy-text";
import "../styles/native.css";

const COPIED_MS = 1_800;

/**
 * Shown inside an app's built-in browser, where the camera, Face ID and
 * notifications often do not work for web pages: open Afar in the phone's own
 * browser, with the link to copy.
 */
export function InAppBanner() {
  const [isCopied, setCopied] = createSignal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));
  const browser = systemBrowser(platform.os);
  const isAndroid = platform.os === "android";

  const copy = async () => {
    if (!(await copyText(location.href))) return;
    setCopied(true);
    clearTimeout(timer);
    timer = setTimeout(() => setCopied(false), COPIED_MS);
  };

  return (
    <Show when={platform.inApp}>
      <aside class="inapp" role="note" aria-labelledby="inapp-title">
        <span class="inapp-icon"><Icon name="globe" size={18} /></span>
        <div class="inapp-text">
          <b id="inapp-title">{t("inApp.title", { browser })}</b>
          <p>{t(isAndroid ? "inApp.bodyAndroid" : "inApp.bodyIos")}</p>
          <p>{t(isAndroid ? "inApp.stepsAndroid" : "inApp.stepsIos")}</p>
        </div>
        <div class="inapp-actions">
          <Show when={isAndroid}>
            <a class="inapp-open" href={chromeIntent(location.href)}>
              <Icon name="chrome" size={16} />
              {t("inApp.openChrome")}
            </a>
          </Show>
          <button class="inapp-copy" type="button" onClick={() => void copy()}>
            <Icon name={isCopied() ? "check" : "copy"} size={16} />
            {t(isCopied() ? "inApp.copied" : "inApp.copy")}
          </button>
        </div>
      </aside>
    </Show>
  );
}
