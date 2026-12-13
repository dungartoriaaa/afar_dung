import { For } from "solid-js";

import type { InstallWay } from "../app/install";
import { t } from "../i18n";
import type { MessageKey } from "../i18n/en";
import { Icon } from "./Icon";
import type { IconName } from "./icons";
import { Sheet } from "./Sheet";
import "../styles/native.css";

/** The taps in each browser's own menu, as it names them. */
const STEPS: Partial<Record<InstallWay, { icon: IconName; text: MessageKey }[]>> = {
  ios: [
    { icon: "arrowUp", text: "install.ios1" },
    { icon: "plus", text: "install.ios2" },
    { icon: "check", text: "install.ios3" },
    { icon: "qrCode", text: "install.ios4" },
  ],
  android: [
    { icon: "dotsThree", text: "install.android1" },
    { icon: "plus", text: "install.android2" },
    { icon: "deviceMobile", text: "install.androidOpen" },
  ],
  samsung: [
    { icon: "dotsThree", text: "install.samsung1" },
    { icon: "plus", text: "install.samsung2" },
    { icon: "deviceMobile", text: "install.androidOpen" },
  ],
};

/** Adding Afar to the Home Screen by hand, where the browser has no prompt (iPhone always). */
export function InstallSheet(props: { way: InstallWay; isOpen: boolean; onClose: () => void }) {
  return (
    <Sheet isOpen={props.isOpen} label={t("install.title")} onClose={props.onClose}>
      <div class="install-sheet">
        <h2>{t("install.title")}</h2>
        <ol class="install-steps">
          <For each={STEPS[props.way] ?? []}>
            {(step, i) => (
              <li>
                <span class="install-n tabular" aria-hidden="true">{i() + 1}</span>
                <span class="install-icon" aria-hidden="true"><Icon name={step.icon} size={16} /></span>
                <span>{t(step.text)}</span>
              </li>
            )}
          </For>
        </ol>
        <button class="cta" type="button" onClick={props.onClose}>
          <Icon name="check" size={17} />
          {t("install.done")}
        </button>
      </div>
    </Sheet>
  );
}
