import { For, Show, createEffect, createSignal, on, onCleanup } from "solid-js";

import { t } from "../../i18n";
import type { QueuedPrompt } from "../../model/types";
import { Icon } from "../Icon";
import { queuedActions, queuedState } from "./queued";

/** How long a removed message can be brought back. */
export const UNDO_MS = 5000;

/**
 * Messages sent while Claude works, at the end of the thread as the person's own
 * bubbles with a quiet "Queued" line, in the order sent. Each can stop the current
 * step and go next; while the computer still holds it, it also offers Edit (back into
 * the box) and Remove, which says "Message removed" (with a few seconds to undo) once
 * the computer took it back. Its row in the thread replaces it once Claude Code starts it.
 */
export function QueuedBubbles(props: {
  queue: QueuedPrompt[];
  /** The message the computer last took back at a Remove or Edit. */
  removed?: QueuedPrompt;
  /** False where the session's Claude Code reads waiting messages only when the turn ends. */
  canSendNow: boolean;
  canEdit: boolean;
  waitsForTurn: boolean;
  onNow: (item: QueuedPrompt) => void;
  onEdit: (item: QueuedPrompt) => void;
  onRemove: (item: QueuedPrompt) => void;
  /** Brings a removed message back, at the end of the queue. */
  onUndo: (item: QueuedPrompt) => void;
}) {
  const [removed, setRemoved] = createSignal<QueuedPrompt>();
  /** The message this Remove asked about: an Edit's taking back needs no Undo, its words are in the box. */
  let asked: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));
  const remove = (item: QueuedPrompt) => {
    asked = item.id;
    props.onRemove(item);
  };
  // Said only once the computer took it back: a message Claude Code had by then goes into the turn, and its bubble says so.
  createEffect(on(() => props.removed, item => {
    if (!item || item.id !== asked) return;
    asked = undefined;
    clearTimeout(timer);
    setRemoved(item);
    timer = setTimeout(() => setRemoved(undefined), UNDO_MS);
  }, { defer: true }));
  const undo = () => {
    const item = removed();
    clearTimeout(timer);
    setRemoved(undefined);
    if (item) props.onUndo(item);
  };

  return (
    <>
      <Show when={props.queue.length > 0}>
        <ol class="queued-list" aria-label={t("composer.queued", { count: props.queue.length })}>
          <For each={props.queue}>
            {item => {
              const can = () => queuedActions(item, props.canSendNow);
              return (
                <li class="row-user queued-row" data-prompt-id={item.id} classList={{ "is-taken": !can().remove }}>
                  <Show when={item.photos?.length || item.imageIds?.length}>
                    <div class="bubble-photos">
                      <Show
                        when={item.photos?.length}
                        fallback={<span class="sent-photo is-plain" role="img" aria-label={t("thread.photo")}><Icon name="image" size={18} /></span>}
                      >
                        <For each={item.photos}>{photo => <img class="sent-photo" src={photo.url} alt={t("thread.photo")} />}</For>
                      </Show>
                    </div>
                  </Show>
                  <Show when={item.text}>
                    <div class="bubble is-queued">{item.text}</div>
                  </Show>
                  <div class="queued-meta">
                    <span class="queued-state" classList={{ warn: item.waitsFor === "dialog" }}>
                      <Icon name="timer" size={12} />
                      {t(queuedState(item, props.waitsForTurn))}
                    </span>
                    <Show when={can().now}>
                      <button type="button" class="queued-act is-now" title={t("composer.sendNowHint")} onClick={() => props.onNow(item)}>
                        <Icon name="arrowUp" size={12} />
                        {t("composer.sendNow")}
                      </button>
                    </Show>
                    <Show when={can().edit}>
                      <button type="button" class="queued-act" disabled={!props.canEdit} aria-label={t("composer.edit")} title={t("composer.edit")} onClick={() => props.onEdit(item)}>
                        <Icon name="pencil" size={13} />
                      </button>
                    </Show>
                    <Show when={can().remove}>
                      <button type="button" class="queued-act" aria-label={t("composer.remove")} title={t("composer.remove")} onClick={() => remove(item)}>
                        <Icon name="x" size={13} />
                      </button>
                    </Show>
                  </div>
                </li>
              );
            }}
          </For>
        </ol>
      </Show>
      <Show when={removed()}>
        <p class="queued-undo" role="status">
          <span>{t("composer.removed")}</span>
          <button type="button" onClick={undo}>{t("composer.undo")}</button>
        </p>
      </Show>
    </>
  );
}
