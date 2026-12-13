import { For, Show, createMemo, createSignal } from "solid-js";

import { t } from "../../i18n";
import { TASKS_SHOWN, shownTasks, taskProgress } from "../../model/tasks";
import type { ThreadItem } from "../../model/types";
import { Icon } from "../Icon";

type Card = Extract<ThreadItem, { kind: "tasks" }>;

/** Cards opened in full: a card drawn again as its turn grows keeps the choice. */
const openedInFull = new Set<string>();

/**
 * Claude's checklist inside its reply, as Claude Desktop draws it: every item
 * with a check when done, a spinner on the one in hand, an empty circle while
 * waiting, a square on one its interrupted turn left. Items are kept by id, so a change shows as motion on the same row:
 * the check fades in, the spinner moves, a new item slides in.
 */
export function TaskCard(props: { item: Card }) {
  const progress = createMemo(() => taskProgress(props.item.tasks));
  const [isAll, setAll] = createSignal(openedInFull.has(props.item.id));
  const byId = createMemo(() => new Map(props.item.tasks.map(task => [task.id, task])));
  const ids = createMemo(() => shownTasks(props.item.tasks, isAll()).map(task => task.id), undefined, {
    equals: (a, b) => a.length === b.length && a.every((id, i) => id === b[i]),
  });
  // Items drawn with the card come still; only those added later slide in.
  const seen = new Set(ids());
  const toggle = () => {
    const next = !isAll();
    if (next) openedInFull.add(props.item.id);
    else openedInFull.delete(props.item.id);
    setAll(next);
  };
  return (
    <section class="task-card" classList={{ finished: progress().isFinished }} aria-label={t("thread.tasks", { done: progress().done, total: progress().total })}>
      <div class="task-head">
        <Icon name="listChecks" size={14} />
        <span class="tabular">{t("thread.tasksDone", { done: progress().done, total: progress().total })}</span>
      </div>
      <ul class="task-list">
        <For each={ids()}>
          {id => {
            const isNew = !seen.has(id);
            seen.add(id);
            const task = () => byId().get(id);
            return (
              <li class={`task-item ${task()?.status ?? "pending"}${isNew ? " is-new" : ""}`}>
                <span class="task-mark" aria-hidden="true">
                  <i class="task-spin" />
                  <span class="task-done">
                    <Icon name="check" size={10} />
                  </span>
                  <i class="task-stop" />
                </span>
                <span class="task-text">
                  <Show when={task()?.status === "stopped"}>
                    <span class="visually-hidden">{t("thread.taskStopped")}: </span>
                  </Show>
                  {task()?.text}
                </span>
              </li>
            );
          }}
        </For>
      </ul>
      <Show when={progress().total > TASKS_SHOWN}>
        <button class="task-more" aria-expanded={isAll()} onClick={toggle}>
          {isAll() ? t("thread.tasksFewer") : t("thread.tasksAll", { total: progress().total })}
        </button>
      </Show>
    </section>
  );
}
