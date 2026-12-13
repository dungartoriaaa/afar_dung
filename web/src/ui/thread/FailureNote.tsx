import { Show, createSignal, onCleanup } from "solid-js";

import { t } from "../../i18n";
import type { MessageKey } from "../../i18n/en";
import { failureOf } from "../../model/turn-failure";
import type { ThreadItem } from "../../model/types";
import { Icon } from "../Icon";

type NoteItem = Extract<ThreadItem, { kind: "note" }>;

/**
 * Claude Code's red line for a turn an API error ended: "API error 529 · Overloaded", the engine's own details under
 * it as plain text, and a hint where the engine says the kind may clear on its own.
 */
export function ErrorNote(props: { item: NoteItem }) {
  const failure = () => failureOf(props.item.detail, props.item.text);
  const head = () => {
    const status = failure().status;
    return status !== undefined ? t("thread.apiErrorStatus", { status }) : t("thread.apiError");
  };
  return (
    <div class="row-failure">
      <p class="row-failure-head">
        <Icon name="warningCircle" size={15} />
        <span>
          <b>{head()}</b>
          <Show when={failure().kind}>{kind => <> · {t(`thread.error.${kind()}` as MessageKey)}</>}</Show>
        </span>
      </p>
      <Show when={props.item.text}>{text => <FailureText text={text()} />}</Show>
      <Show when={failure().mayPass}><p class="row-failure-hint">{t("thread.errorMayPass")}</p></Show>
    </div>
  );
}

/**
 * The engine's details, four lines at first. When they run longer, a button
 * opens the rest, where the engine usually says how to recover.
 */
function FailureText(props: { text: string }) {
  const [isLong, setLong] = createSignal(false);
  const [isOpen, setOpen] = createSignal(false);
  let observer: ResizeObserver | undefined;
  const measure = (el: HTMLElement) => {
    observer = new ResizeObserver(() => {
      if (!isOpen()) setLong(el.scrollHeight > el.clientHeight + 1);
    });
    observer.observe(el);
  };
  onCleanup(() => observer?.disconnect());
  return (
    <>
      <p ref={measure} class="row-failure-text" classList={{ "is-open": isOpen() }}>{props.text}</p>
      <Show when={isLong()}>
        <button type="button" class="row-failure-more" aria-expanded={isOpen()} onClick={() => setOpen(open => !open)}>
          {t(isOpen() ? "thread.errorLess" : "thread.errorMore")}
        </button>
      </Show>
    </>
  );
}

/** A turn the model refused, as Claude Code says it, with what the API said of it and its category. */
export function RefusalNote(props: { item: NoteItem }) {
  return (
    <div class="row-failure">
      <p class="row-failure-head">
        <Icon name="warningCircle" size={15} />
        <b>{t("thread.refused")}</b>
        <Show when={props.item.detail}>{category => <span class="row-tag">{category()}</span>}</Show>
      </p>
      <Show when={props.item.text}><p class="row-failure-hint">{props.item.text}</p></Show>
    </div>
  );
}
