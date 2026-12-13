import { For, Show, createSignal, onCleanup } from "solid-js";

import { buzz } from "../../../app/haptics";
import { t } from "../../../i18n";
import type { Choice, DecisionAnswer } from "../../../model/types";
import { Icon } from "../../Icon";

/** Keep in step with `--hold` on `.choice.hold` in thread.css (a style attribute would break the CSP). */
const HOLD_MS = 650;

/**
 * Focus a field the moment it appears. `autofocus` works only while a page
 * loads; without this, typing would land in the composer and send a prompt.
 * A microtask runs once Solid has inserted the field and before the tap's
 * task ends, which iOS needs to open the keyboard.
 */
export function focusWhenShown(el: HTMLElement) {
  queueMicrotask(() => el.focus());
}

/**
 * The sentence that goes back with a "No": the keyboard opens on it at once. With `isOptional`, sending it empty is a
 * plain "No", as on the computer, where the sentence is optional too.
 */
export function TellForm(props: { onSend: (text: string) => void; isOptional?: boolean }) {
  const [text, setText] = createSignal("");
  return (
    <form
      class="tell"
      onSubmit={e => {
        e.preventDefault();
        if (text().trim() || props.isOptional) props.onSend(text().trim());
      }}
    >
      <input
        ref={focusWhenShown}
        value={text()}
        onInput={e => setText(e.currentTarget.value)}
        placeholder={t("decision.tellClaude")}
        aria-label={t("decision.tellClaude")}
      />
      <button class="send" aria-label={t("composer.send")} disabled={!props.isOptional && !text().trim()}>
        <Icon name="arrowUp" size={16} />
      </button>
    </form>
  );
}

/**
 * Claude Code's own choices, verbatim and numbered as in the terminal, each a tap as there. A choice that writes a
 * lasting rule into Claude Code's settings is a short hold, so a stray tap in a pocket never grants more than one call.
 */
export function Choices(props: { decisionId: string; choices: Choice[]; onAnswer: (a: DecisionAnswer) => void }) {
  const [asking, setAsking] = createSignal<string>();

  const choose = (choice: Choice) => {
    if (choice.asksForText) {
      setAsking(choice.id);
      return;
    }
    // Felt on Android: the answer went (iOS has no vibration for web pages).
    buzz();
    props.onAnswer({ decisionId: props.decisionId, choiceIds: [choice.id] });
  };

  return (
    <ol class="choices">
      <For each={props.choices}>
        {(choice, i) => (
          <li>
            <Show
              when={choice.isLasting}
              fallback={
                <button class="choice" classList={{ deny: Boolean(choice.asksForText) }} aria-expanded={choice.asksForText ? asking() === choice.id : undefined} onClick={() => choose(choice)}>
                  <span class="choice-n tabular">{i() + 1}</span>
                  <span class="choice-label">{choice.label}</span>
                </button>
              }
            >
              <HoldChoice n={i() + 1} label={choice.label} isQuiet onDone={() => choose(choice)} />
            </Show>
            <Show when={asking() === choice.id}>
              <TellForm isOptional onSend={text => {
                buzz();
                props.onAnswer({ decisionId: props.decisionId, choiceIds: [choice.id], ...(text && { text }) });
              }} />
            </Show>
          </li>
        )}
      </For>
    </ol>
  );
}

/**
 * A choice that runs only after a short hold; `hint` says what holding does, for a screen reader. `isQuiet`: one row
 * among others, drawn like them, not as the primary.
 */
export function HoldChoice(props: { label: string; onDone: () => void; n?: number; hint?: string; isQuiet?: boolean }) {
  const [holding, setHolding] = createSignal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  // A keyboard hold belongs to that key, a pointer hold to that pointer.
  let source: string | number | undefined;
  const release = () => {
    clearTimeout(timer);
    source = undefined;
    setHolding(false);
    window.removeEventListener("blur", release);
  };
  const press = (input: string | number) => {
    if (source !== undefined) return;
    source = input;
    setHolding(true);
    window.addEventListener("blur", release);
    timer = setTimeout(() => {
      release();
      props.onDone();
    }, HOLD_MS);
  };
  const releasePointer = (event: PointerEvent) => {
    if (source === event.pointerId) release();
  };
  onCleanup(release);
  return (
    <button
      class="choice hold"
      classList={{ holding: holding(), quiet: props.isQuiet === true }}
      onPointerDown={e => { if (e.isPrimary && e.button === 0) press(e.pointerId); }}
      onPointerUp={releasePointer}
      onPointerLeave={releasePointer}
      onPointerCancel={releasePointer}
      onBlur={release}
      onKeyDown={e => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        if (!e.repeat) press(e.key);
      }}
      onKeyUp={e => { if (source === e.key) release(); }}
      aria-description={props.hint ?? t("decision.holdHint")}
    >
      <span class="hold-fill" aria-hidden="true" />
      <Show when={props.n !== undefined}>
        <span class="choice-n tabular">{props.n}</span>
      </Show>
      <span class="choice-label">{props.label}</span>
      <span class="hold-hint">
        <Icon name="fingerprint" size={14} />
        {t("decision.hold")}
      </span>
    </button>
  );
}
