import { Show, createSignal } from "solid-js";

import { turnPinOn } from "../app/lock";
import { t } from "../i18n";
import type { MessageKey } from "../i18n/en";
import { Icon } from "./Icon";
import { PinField } from "./PinField";
import { Sheet } from "./Sheet";

/**
 * Sets the app PIN: six digits, then the same six again. The hash takes a
 * moment on purpose (PBKDF2), so the sheet says it is saving.
 */
export function PinSheet(props: { isOpen: boolean; onClose: () => void; onDone: () => void }) {
  const [first, setFirst] = createSignal<string>();
  const [value, setValue] = createSignal("");
  const [error, setError] = createSignal<MessageKey>();
  const [isSaving, setSaving] = createSignal(false);

  const reset = () => {
    setFirst(undefined);
    setValue("");
    setError(undefined);
    setSaving(false);
  };
  const close = () => {
    reset();
    props.onClose();
  };

  const onComplete = async (pin: string) => {
    setError(undefined);
    const typed = first();
    if (typed === undefined) {
      setFirst(pin);
      setValue("");
      return;
    }
    if (typed !== pin) {
      setFirst(undefined);
      setValue("");
      setError("pin.mismatch");
      return;
    }
    setSaving(true);
    const isSaved = await turnPinOn(pin);
    if (!isSaved) {
      reset();
      setError("pin.notSaved");
      return;
    }
    reset();
    props.onDone();
  };

  return (
    <Sheet isOpen={props.isOpen} label={t("pin.setTitle")} onClose={close}>
      <div class="pin-sheet">
        <h2>{t(first() === undefined ? "pin.setTitle" : "pin.confirmTitle")}</h2>
        <PinField
          label={t(first() === undefined ? "pin.setTitle" : "pin.confirmTitle")}
          value={value()}
          onValue={setValue}
          isDisabled={isSaving()}
          hasError={error() !== undefined}
          autofocus={props.isOpen}
          onComplete={pin => void onComplete(pin)}
        />
        <p class="pin-error" aria-live="polite">{isSaving() ? t("pin.saving") : error() ? t(error()!) : ""}</p>
        <p>{t("pin.setHint")}</p>
        <div class="pin-sheet-actions">
          <Show when={first() !== undefined && !isSaving()}>
            <button class="ghost" type="button" onClick={reset}>
              <Icon name="retry" size={16} />
              {t("pin.startOver")}
            </button>
          </Show>
          <button class="ghost" type="button" onClick={close}>
            <Icon name="x" size={16} />
            {t("common.cancel")}
          </button>
        </div>
      </div>
    </Sheet>
  );
}
