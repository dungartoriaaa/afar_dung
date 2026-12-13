import { describe, expect, it } from "vitest";

import { cardLast, placeTaskCard, shownTasks, taskProgress } from "./tasks";
import { foldTurns } from "./turns";
import type { TaskEntry, ThreadItem } from "./types";

const task = (id: string, status: TaskEntry["status"]): TaskEntry => ({ id, text: "Step " + id, status });
const user = (id: string, at = 0): ThreadItem => ({ kind: "user", id, text: id, at, from: "computer" });
const step = (id: string, at = 0): ThreadItem => ({ kind: "step", id, tool: "Read", title: id, status: "done", at });
const said = (id: string, at = 0): ThreadItem => ({ kind: "claude", id, markdown: id, at });
const cards = (items: readonly ThreadItem[]) =>
  items.flatMap(item => (item.kind === "tasks" ? [`${item.id}=${item.tasks.map(t => t.status[0]).join("")}`] : []));

describe("the task card in Claude's reply", () => {
  it("is one card per turn that morphs in place, keeps an earlier turn's card as it was, and goes with an empty list", () => {
    let items: ThreadItem[] = [user("u1"), step("s1")];
    items = placeTaskCard(items, [task("1", "in_progress"), task("2", "pending")], 1);
    items = [...items, step("s2")];
    items = placeTaskCard(items, [task("1", "completed"), task("2", "in_progress")], 2);
    expect(items.map(i => i.id)).toEqual(["u1", "s1", "tasks:u1", "s2"]);
    items = placeTaskCard(items, [task("1", "completed"), task("2", "completed")], 3);
    // The next turn starts a card of its own; the finished one stays with its turn.
    items = placeTaskCard([...items, user("u2"), step("s3")], [task("1", "in_progress")], 4);
    expect(cards(items)).toEqual(["tasks:u1=cc", "tasks:u2=i"]);
    expect(cards(placeTaskCard(items, [], 5))).toEqual(["tasks:u1=cc"]);
    // A list sent before any turn shows on the thread's opening rows.
    expect(cards(placeTaskCard([step("s0")], [task("1", "pending")], 0))).toEqual(["tasks:start=p"]);
  });

  it("sits below the turn's latest words and steps, before its Changes card", () => {
    const card: ThreadItem = { kind: "tasks", id: "tasks:u1", tasks: [task("1", "pending")], at: 1 };
    const changes: ThreadItem = { kind: "changes", id: "changes:u1", files: [], at: 3 };
    expect(cardLast([step("s1"), card, said("c1"), changes]).map(i => i.id)).toEqual(["s1", "c1", "tasks:u1", "changes:u1"]);
  });

  it("shows only while its turn runs, its card last, and goes once the turn is over, as Claude Desktop's does", () => {
    // A list Claude left half ticked: once the turn is over it must not read as work still to do.
    const card: ThreadItem = { kind: "tasks", id: "tasks:u1", tasks: [task("1", "completed"), task("2", "pending")], at: 2_000 };
    const items = [user("u1", 0), step("s1", 1_000), card, step("s2", 4_000), said("c1", 5_000), user("u2", 9_000)];
    const drawn = foldTurns(items, true, new Map());
    expect(drawn.map(i => i.kind)).toEqual(["user", "fold", "claude", "turnEnd", "user"]);
    // The last turn, over too: no card either.
    expect(foldTurns(items.slice(0, 5), false, new Map()).map(i => i.kind)).toEqual(["user", "fold", "claude", "turnEnd"]);
    expect(drawn[1]).toMatchObject({ kind: "fold", steps: 2, seconds: 5 });
    // The turn under way shows every row, its card last.
    expect(foldTurns(items.slice(0, 5), true, new Map()).map(i => i.id)).toEqual(["u1", "s1", "s2", "c1", "tasks:u1"]);
  });

  it("counts what is done and shows a window of a long list around the item in hand", () => {
    expect(taskProgress([task("1", "completed"), task("2", "in_progress")])).toEqual({ done: 1, total: 2, isFinished: false });
    expect(taskProgress([task("1", "completed")]).isFinished).toBe(true);
    const long = Array.from({ length: 12 }, (_, i) => task(String(i + 1), i < 6 ? "completed" : i === 6 ? "in_progress" : "pending"));
    expect(shownTasks(long, false).map(t => t.id)).toEqual(["5", "6", "7", "8", "9", "10", "11", "12"]);
    expect(shownTasks(long, true)).toHaveLength(12);
    expect(shownTasks(long.map(t => ({ ...t, status: "completed" as const })), false)[0]!.id).toBe("5");
    expect(shownTasks(long.slice(0, 8), false)).toHaveLength(8);
  });
});
