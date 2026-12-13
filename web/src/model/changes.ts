import { startsTurn } from "./turns";
import type { ChangedFile, ThreadItem } from "./types";

type Card = Extract<ThreadItem, { kind: "changes" }>;

/**
 * A file's path as the person reads it: from the session's folder on where
 * the file lies inside it ("src/cart.ts"), otherwise its last three parts.
 * The folder arrives shortened ("~/code/shop-api") and the file absolute, so
 * the folder's own part after "~" is looked for inside the file's path.
 */
export function displayPath(file: string, folder: string | undefined): string {
  const path = file.replace(/\\/g, "/");
  const base = (folder ?? "").replace(/\\/g, "/").replace(/^~/, "").replace(/\/+$/, "");
  if (base) {
    const at = path.toLowerCase().lastIndexOf(base.toLowerCase() + "/");
    if (at >= 0) return path.slice(at + base.length + 1);
  }
  return path.split("/").filter(Boolean).slice(-3).join("/");
}

/**
 * The thread with a Changes card after each finished turn that edited files.
 * A turn runs from one prompt (or command, or message) to the next; the last one is finished once the
 * session is no longer working or waiting. Cards are kept in `cache` by turn
 * and reused while their content is the same, so a streaming thread never
 * redraws them.
 */
export function withChanges(items: ThreadItem[], isLastTurnOpen: boolean, folder: string | undefined, cache: Map<string, Card>): ThreadItem[] {
  const out: ThreadItem[] = [];
  let files = new Map<string, ChangedFile>();
  let turn = "start";
  let at = 0;
  const close = () => {
    if (files.size) out.push(card(`changes:${turn}`, [...files.values()], at, cache));
    files = new Map();
  };
  for (const [i, item] of items.entries()) {
    if (startsTurn(items, i)) {
      close();
      turn = item.id;
    }
    out.push(item);
    if (item.kind !== "step" || item.status === "running") continue;
    // A row's own change, then those its subagents made, each opened by its own id.
    // An agent that failed or was stopped still changed the files it edited first.
    const own = item.change && item.status === "done" ? [{ ...item.change, stepId: item.id }] : [];
    const made = [...own, ...(item.edits ?? [])];
    for (const { file, added, removed, stepId } of made) {
      const held = files.get(file);
      files.set(file, held
        ? { ...held, added: held.added + added, removed: held.removed + removed, stepIds: [...held.stepIds, stepId] }
        : { file, path: displayPath(file, folder), added, removed, stepIds: [stepId] });
      at = item.at;
    }
  }
  if (!isLastTurnOpen) close();
  return out;
}

/** The rows a folded Changes card shows before "Show more". */
export const FOLDED_ROWS = 4;

/**
 * A card's files split into the rows always shown and those behind "Show more".
 * A short card keeps the turn's order and shows every row (one row more costs no
 * more room than the button); a long one leads with its largest changes, so the
 * folded card still says the most, and the rest follow in the same order.
 */
export function foldFiles(files: ChangedFile[], rows = FOLDED_ROWS): { shown: ChangedFile[]; more: ChangedFile[] } {
  if (files.length <= rows + 1) return { shown: files, more: [] };
  const size = (f: ChangedFile) => f.added + f.removed;
  // Array sort is stable, so equal changes keep the turn's order.
  const bySize = [...files].sort((a, b) => size(b) - size(a));
  return { shown: bySize.slice(0, rows), more: bySize.slice(rows) };
}

/** The added share of a card's changed lines, 0 to 1, for its small bar; 1 when nothing was removed. */
export function addedShare(added: number, removed: number): number {
  return added + removed > 0 ? added / (added + removed) : 1;
}

function card(id: string, files: ChangedFile[], at: number, cache: Map<string, Card>): Card {
  const held = cache.get(id);
  const same = held && held.files.length === files.length && held.files.every((f, i) => {
    const next = files[i]!;
    return f.file === next.file && f.path === next.path && f.added === next.added && f.removed === next.removed &&
      f.stepIds.join("\n") === next.stepIds.join("\n");
  });
  if (held && same) return held;
  const made: Card = { kind: "changes", id, files, at };
  cache.set(id, made);
  return made;
}
