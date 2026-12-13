import { For, Show, createSignal } from "solid-js";

import { canShareAppHost, isComputer } from "../app/computer";
import { t } from "../i18n";
import { removalNotice } from "../remote/self-revoke";
import type { MessageKey } from "../i18n/en";
import { splitCommand } from "../ui/command-text";
import { InAppBanner } from "../ui/InAppBanner";
import { PlainHttpNotice } from "../ui/PlainHttpNotice";
import { PrivateTabNote } from "../ui/PrivateTabNote";
import { OpenOnPhone } from "../ui/OpenOnPhone";
import { PairHeader } from "../ui/PairHeader";
import { PairThisBrowser } from "../ui/PairThisBrowser";
import { ScanView } from "../ui/ScanView";
import { Icon } from "../ui/Icon";
import type { IconName } from "../ui/icons";
import { Logo } from "../ui/Mark";
import "../styles/pair.css";

/** Each step as a phone reads it, and as a computer does: there the phone is another device, not this one. */
const STEPS: { icon: IconName; text: MessageKey; onComputer: MessageKey }[] = [
  { icon: "terminal", text: "welcome.step1", onComputer: "welcome.step1Computer" },
  { icon: "qrCode", text: "welcome.step2", onComputer: "welcome.step2Computer" },
  { icon: "key", text: "welcome.step3", onComputer: "welcome.step3Computer" },
];

/** The command the first step names, set as the terminal shows it. */
const COMMAND = "/afar";

function StepText(props: { text: string }) {
  const parts = () => splitCommand(props.text, COMMAND);
  return (
    <Show when={parts()} fallback={props.text}>
      {p => (
        <>
          {p()[0]}
          <code class="welcome-cmd">{p()[1]}</code>
          {p()[2]}
        </>
      )}
    </Show>
  );
}

/**
 * No computer paired yet: the three steps and Scan code. Scanning here, not in
 * the phone's own code scanner, keeps the keys in this browser or Home Screen
 * app (iPhone's scanner opens links in a view with storage of its own). On a
 * computer, Afar points to the phone first and offers this browser second.
 */
export function Welcome() {
  const showPhoneAddress = () => isComputer() && canShareAppHost(location.hostname);
  const [isScanning, setScanning] = createSignal(false);
  return (
    <div class="screen pair">
      <PairHeader />
      {/* One card on a wide screen (pair.css); on a phone it adds no box of its own. */}
      <div class="pair-card" classList={{ "has-help": showPhoneAddress() }}>
        <main class="pair-main welcome-main">
          <div class="welcome">
            {/* Before the scanner: an app's own browser often has no camera for web pages. */}
            <InAppBanner />
            <Show when={removalNotice()}>{key => <p role="status">{t(key())}</p>}</Show>
            <PlainHttpNotice />
            {/* A private tab forgot an earlier pairing: the quickest way back in. */}
            <PrivateTabNote text="private.wayBack" />
            <span class="welcome-tile"><Logo size={40} /></span>
            <h1 class="welcome-title">{t("welcome.title")}</h1>
            <p class="pair-hint pair-hint-once">{t("welcome.once")}</p>
            <ol class="welcome-steps">
              <For each={STEPS}>
                {step => (
                  <li>
                    <span class="welcome-icon"><Icon name={step.icon} size={17} /></span>
                    <span class="welcome-text"><StepText text={t(isComputer() ? step.onComputer : step.text)} /></span>
                  </li>
                )}
              </For>
            </ol>
            <Show when={isComputer()}>
              <PairThisBrowser onScan={() => setScanning(true)} />
            </Show>
          </div>
        </main>
        <Show when={isComputer()} fallback={
          <footer class="pair-actions">
            <button class="cta" type="button" onClick={() => setScanning(true)}>
              <Icon name="scan" size={18} />
              {t("welcome.scan")}
            </button>
          </footer>
        }>
          <Show when={showPhoneAddress()}><OpenOnPhone /></Show>
        </Show>
      </div>
      <Show when={isScanning()}>
        <ScanView onClose={() => setScanning(false)} />
      </Show>
    </div>
  );
}
