import { Show, createSignal, onCleanup } from "solid-js";

import { forgetLock, lockMethod, pinWaitMs, unlock, unlockWithPin } from "../app/lock";
import { forgetAllComputers } from "../remote/forget";
import { duration, t } from "../i18n";
import type { MessageKey } from "../i18n/en";
import { Icon } from "../ui/Icon";
import { Logo } from "../ui/Mark";
import { PinField } from "../ui/PinField";
import "../styles/pair.css";

/**
 * Covers the app until the phone's own screen lock, or the app PIN, answers.
 * The screen lock waits for a tap: iPhone asks for Face ID only from one.
 * After a miss the person can also unpair from every computer, the way back
 * when the lock cannot be answered at all.
 */
export function Lock() {
  const [isAsking, setAsking] = createSignal(false);
  const [missed, setMissed] = createSignal(false);
  const [isUnpairing, setUnpairing] = createSignal(false);
  const isPin = () => lockMethod() === "pin";

  const ask = async () => {
    if (isAsking()) return;
    setAsking(true);
    const result = await unlock();
    setAsking(false);
    if (result !== "unlocked") setMissed(true);
  };

  // Every pairing goes, not only the one in view: another would open without the lock.
  const unpair = async () => {
    setUnpairing(true);
    // The lock goes only with the last pairing; if one could not be removed it stays.
    if (await forgetAllComputers()) forgetLock();
    location.replace("/");
  };

  return (
    <div class="screen pair">
      <header class="pair-brand">
        <Logo size={18} />
        <span>afar</span>
      </header>
      {/* One card on a wide screen (pair.css); on a phone it adds no box of its own. */}
      <div class="pair-card">
        <main class="pair-main" aria-live="polite">
          <div class="pair-stage">
            <span class="pair-fail"><Icon name="lock" size={36} /></span>
            <h1 class="pair-title">{t("lock.title")}</h1>
            <Show when={isPin()} fallback={<p class="pair-hint">{missed() ? t("lock.missed") : t("lock.body")}</p>}>
              <PinUnlock onMissed={() => setMissed(true)} />
            </Show>
          </div>
        </main>
        <footer class="pair-actions">
          <Show when={!isPin()}>
            <button class="cta" disabled={isAsking()} onClick={() => void ask()}>
              <Icon name="fingerprint" size={18} />
              {t("lock.unlock")}
            </button>
          </Show>
          <Show when={missed()}>
            <p class="pair-why">{t(isPin() ? "lock.lostPin" : "lock.lost")}</p>
            <button class="ghost" disabled={isUnpairing()} onClick={() => void unpair()}>
              {t("settings.unpairAction")}
            </button>
          </Show>
        </footer>
      </div>
    </div>
  );
}

/** The PIN's field and its one line: enter it, wrong, or how long until the next try. */
function PinUnlock(props: { onMissed: () => void }) {
  const [value, setValue] = createSignal("");
  const [line, setLine] = createSignal<MessageKey>("lock.bodyPin");
  const [waitMs, setWaitMs] = createSignal(pinWaitMs());
  const [isChecking, setChecking] = createSignal(false);
  const tick = setInterval(() => setWaitMs(pinWaitMs()), 1000);
  onCleanup(() => clearInterval(tick));

  const check = async (pin: string) => {
    setChecking(true);
    const answer = await unlockWithPin(pin);
    setChecking(false);
    setValue("");
    if (answer.result === "unlocked") return;
    props.onMissed();
    if (answer.result === "failed") return setLine("lock.pinUnreadable");
    setLine("lock.pinWrong");
    setWaitMs(answer.waitMs);
  };

  return (
    <>
      <p class="pair-hint" classList={{ "is-missed": line() !== "lock.bodyPin" }}>
        {waitMs() > 0 ? t("lock.pinWait", { time: duration(Math.ceil(waitMs() / 1000)) }) : t(line())}
      </p>
      <PinField
        label={t("lock.bodyPin")}
        value={value()}
        onValue={setValue}
        isDisabled={isChecking() || waitMs() > 0}
        hasError={line() === "lock.pinWrong" && value() === ""}
        autofocus
        onComplete={pin => void check(pin)}
      />
    </>
  );
}
