import { For, createEffect } from "solid-js";

import { PIN_LENGTH, pinDigits } from "../model/pin";
import "../styles/pin.css";

/**
 * Six cells over one numeric field, so the phone's own number pad types and
 * pastes into it. The digits show as dots; nothing offers to save them as a
 * password. Full, it hands the PIN on and clears for the next try.
 */
export function PinField(props: { label: string; isDisabled?: boolean; hasError?: boolean; autofocus?: boolean; onComplete: (pin: string) => void; value: string; onValue: (value: string) => void }) {
  let input: HTMLInputElement | undefined;
  createEffect(() => {
    if (props.autofocus && !props.isDisabled) input?.focus({ preventScroll: true });
  });

  const onInput = (event: InputEvent & { currentTarget: HTMLInputElement }) => {
    const value = pinDigits(event.currentTarget.value);
    event.currentTarget.value = value;
    props.onValue(value);
    if (value.length === PIN_LENGTH) props.onComplete(value);
  };

  return (
    <label class="pin" classList={{ "has-error": props.hasError, "is-disabled": props.isDisabled }}>
      <span class="visually-hidden">{props.label}</span>
      <input
        ref={input}
        class="pin-input"
        type="text"
        inputmode="numeric"
        pattern="[0-9]*"
        autocomplete="off"
        autocorrect="off"
        spellcheck={false}
        maxLength={PIN_LENGTH}
        value={props.value}
        disabled={props.isDisabled}
        onInput={onInput}
      />
      <span class="pin-cells" aria-hidden="true">
        <For each={Array.from({ length: PIN_LENGTH }, (_, i) => i)}>
          {i => <i classList={{ filled: i < props.value.length, next: i === props.value.length }} />}
        </For>
      </span>
    </label>
  );
}
