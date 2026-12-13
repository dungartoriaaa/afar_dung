import { Show, createSignal } from "solid-js";

import { isLockOn, lockMethod, turnLockOff, turnLockOn } from "../app/lock";
import { IN_APP_NAMES, platform, systemBrowser } from "../app/platform";
import { t } from "../i18n";
import { failureLine, type LockFailure } from "../model/passkey";
import { Icon } from "./Icon";
import { PinSheet } from "./PinSheet";
import { Switch } from "./Switch";

/** The words a lock line fills in: the app whose browser this is, and the browser to open instead. */
export function lockLineVars() {
  const app = platform.inApp && platform.inApp !== "webview" ? IN_APP_NAMES[platform.inApp] : "";
  return { app, browser: systemBrowser(platform.os) };
}

/**
 * Settings, Security: the app lock. The phone's screen lock (a passkey) where
 * it can be made, else a 6-digit PIN, which always works. Before any tap the
 * row says which one this phone will use and why; after a refusal, the reason
 * and its fix in one line.
 */
export function LockSettings(props: { computer: string; problem: LockFailure | undefined; isChecking: boolean }) {
  const [failure, setFailure] = createSignal<LockFailure>();
  const [isBusy, setBusy] = createSignal(false);
  const [isPinOpen, setPinOpen] = createSignal(false);

  /** Before a tap: a PIN where the phone's screen lock cannot be used. */
  const willUsePin = () => props.problem !== undefined;

  const toggle = async (isOn: boolean) => {
    setFailure(undefined);
    if (!isOn) return turnLockOff();
    if (willUsePin()) return setPinOpen(true);
    setBusy(true);
    const result = await turnLockOn(props.computer);
    setBusy(false);
    if (!result.ok) setFailure(result.failure);
  };

  const hint = () => {
    if (lockMethod() === "pin") return t("settings.lockHintPin");
    if (lockMethod() === "passkey") return t("settings.lockHint");
    return t(willUsePin() ? "settings.lockHintPin" : "settings.lockHint");
  };
  /** The line under the card: what went wrong, or why this phone uses a PIN. */
  const line = () => {
    const shown = failure() ?? (!isLockOn() ? props.problem : undefined);
    return shown && t(failureLine(shown, platform), lockLineVars());
  };

  return (
    <>
      <div class="set-card">
        <div class="set-row">
          <span class="set-icon" classList={{ on: isLockOn() }}><Icon name="lock" size={17} /></span>
          <span class="set-text">
            {t("settings.lock")}
            <small>{hint()}</small>
          </span>
          <Switch
            isOn={isLockOn()}
            isDisabled={isBusy() || (!isLockOn() && props.isChecking)}
            label={t("settings.lock")}
            onChange={isOn => void toggle(isOn)}
          />
        </div>
        <Show when={!isLockOn() && !willUsePin()}>
          <button class="set-row sub" type="button" onClick={() => setPinOpen(true)}>
            <span class="set-icon"><Icon name="key" size={16} /></span>
            <span class="set-text">{t("settings.lockPin")}</span>
          </button>
        </Show>
        <Show when={lockMethod() === "pin"}>
          <button class="set-row sub" type="button" onClick={() => setPinOpen(true)}>
            <span class="set-icon"><Icon name="key" size={16} /></span>
            <span class="set-text">{t("settings.lockPinChange")}</span>
          </button>
        </Show>
      </div>
      <Show when={line()}>{text => <p class="set-hint" classList={{ "is-warn": failure() !== undefined }} role="status">{text()}</p>}</Show>
      <PinSheet isOpen={isPinOpen()} onClose={() => setPinOpen(false)} onDone={() => { setFailure(undefined); setPinOpen(false); }} />
    </>
  );
}
