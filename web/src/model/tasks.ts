import { startsTurn } from "./turns";
import type { TaskEntry, ThreadItem } from "./types";

type Card = Extract<ThreadItem, { kind: "tasks" }>;

/**
 * The thread with the task list the computer just sent as the last turn's card.
 * A turn has one card, changed in place, so a list replaced mid-turn morphs
 * rather than stacking a second one; a turn without one gets it at its end.
 * An earlier turn's card keeps the list as that turn left it. An empty list
 * takes the last turn's card away.
 */
export function placeTaskCard(items: readonly ThreadItem[], tasks: TaskEntry[], at: number): ThreadItem[] {
  let start = items.length - 1;
  while (start >= 0 && !startsTurn(items, start)) start--;
  const index = items.findIndex((item, i) => i > start && item.kind === "tasks");
  if (index >= 0) {
    if (!tasks.length) return items.filter((_, i) => i !== index);
    return items.map((item, i) => (i === index ? { ...(item as Card), tasks } : item));
  }
  if (!tasks.length) return [...items];
  return [...items, { kind: "tasks", id: `tasks:${items[start]?.id ?? "start"}`, tasks, at }];
}

/** A turn's card stays below its latest words and steps, before the Changes card drawn after it. */
export function cardLast(body: ThreadItem[]): ThreadItem[] {
  const card = body.find(item => item.kind === "tasks");
  if (!card) return body;
  const rest = body.filter(item => item !== card);
  const at = rest.at(-1)?.kind === "changes" ? rest.length - 1 : rest.length;
  return [...rest.slice(0, at), card, ...rest.slice(at)];
}

/** The newest row that is not a task card: a card's time is when its list first came, not when the work ended. */
export function lastBesideCard(items: readonly ThreadItem[]): ThreadItem | undefined {
  for (let i = items.length - 1; i >= 0; i--) if (items[i]!.kind !== "tasks") return items[i];
  return undefined;
}

/** How far a list is: done and total, and whether every item is done. */
export function taskProgress(tasks: readonly TaskEntry[]): { done: number; total: number; isFinished: boolean } {
  const done = tasks.filter(task => task.status === "completed").length;
  return { done, total: tasks.length, isFinished: tasks.length > 0 && done === tasks.length };
}

/** A list longer than this shows a window of this many items around the one in hand, and "Show all". */
export const TASKS_SHOWN = 8;

/** The items a card shows: all, or a window that keeps two done items above the one in hand. */
export function shownTasks(tasks: readonly TaskEntry[], isAll: boolean): readonly TaskEntry[] {
  if (isAll || tasks.length <= TASKS_SHOWN) return tasks;
  const now = tasks.findIndex(task => task.status !== "completed");
  const from = now < 0 ? tasks.length - TASKS_SHOWN : Math.min(Math.max(0, now - 2), tasks.length - TASKS_SHOWN);
  return tasks.slice(from, from + TASKS_SHOWN);
}
