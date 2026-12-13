import { cardLast, lastBesideCard } from "./tasks";
import type { ThreadItem } from "./types";

type Fold = Extract<ThreadItem, { kind: "fold" }>;
type TurnEnd = Extract<ThreadItem, { kind: "turnEnd" }>;

/** Rows read from history arrive together; a turn watched live spans at least this long. */
const TIMED_MS = 1000;

/** A background agent's or task's end, the line Claude Code's `<task-notification>` leaves. */
const isTaskEnd = (item: ThreadItem) => item.kind === "note" && (item.note === "agent" || item.note === "task");
/** The words Claude Code records for a turn that had nothing to say; Claude Desktop does not show them. */
const NO_REPLY = "No response requested.";
const isNoReply = (item: ThreadItem) => item.kind === "claude" && item.markdown.trim() === NO_REPLY;

/**
 * Whether row `i` starts a turn: the person's prompt or command, another session's message, a compaction. A refused
 * prompt starts none. A background agent's or task's end right after Claude's last words starts one too: the turn
 * had ended there, and the engine starts its own on the notice. Counted in the turn before it, the rows that follow
 * folded that turn's last words away, and opened it whole while they came.
 */
export function startsTurn(items: readonly ThreadItem[], i: number): boolean {
  const item = items[i]!;
  if ((item.kind === "user" && !item.isRefused) ||
    (item.kind === "note" && (item.note === "command" || item.note === "message" || item.note === "compacted"))) return true;
  if (!isTaskEnd(item)) return false;
  // Past quiet rows to the last row of work or words: the turn ended on Claude's words.
  let before = i - 1;
  while (before >= 0 && isQuiet(items[before]!)) before--;
  return items[before]?.kind === "claude";
}

/** A row that is no work nor words: a note that starts nothing, a card, a warning. */
const isQuiet = (item: ThreadItem) =>
  (item.kind === "note" && !isTaskEnd(item)) || item.kind === "changes" || item.kind === "tasks" || isLoose(item);

/**
 * A row no fold hides: a prompt this phone sent that never reached Claude, a warning such as why, and files
 * Claude sent the person, which are for them rather than part of the work.
 */
const isLoose = (item: ThreadItem) =>
  item.kind === "notice" || (item.kind === "user" && item.isRefused === true) || (item.kind === "step" && item.sent !== undefined);
/** A row a finished turn keeps in view after its work: its last words, its output and notes, its changes. */
const isTail = (item: ThreadItem) =>
  item.kind === "claude" || item.kind === "note" || item.kind === "changes" || item.kind === "tasks" || isLoose(item);
const isWork = (item: ThreadItem) => item.kind === "step" || item.kind === "thinking";
const isFailed = (item: ThreadItem | undefined) => item?.kind === "step" && item.status === "failed";

/** The first row of the last turn: its prompt, or what else started it. */
export function lastTurnHead(items: readonly ThreadItem[]): string | undefined {
  for (let i = items.length - 1; i >= 0; i--) if (startsTurn(items, i)) return items[i]!.id;
  return undefined;
}

/**
 * Whether the last turn is under way, told the rows and whether the session works (or waits) each time either
 * changes. A turn seen ended stays ended when the session works again before anything new comes: the next prompt's
 * status can come before its row, and that turn opened again would lose its fold, end row and card for a moment,
 * drawn anew after. A row that comes with no prompt of its own (a turn the engine starts) opens it as before.
 * What came is told by the newest row, not the count: an older page put in front meanwhile is no new work,
 * and counted, it opened the ended turn whole above the rows read.
 */
export function turnUnderWay(): (items: readonly ThreadItem[], isWorking: boolean) => boolean {
  let ended: { head: string | undefined; newest: string | undefined } | undefined;
  return (items, isWorking) => {
    const head = lastTurnHead(items);
    const newest = items.at(-1)?.id;
    if (!isWorking) {
      ended = { head, newest };
      return false;
    }
    return !ended || ended.head !== head || ended.newest !== newest;
  };
}

/**
 * The thread as Codex reads a finished turn: the prompt, one "Worked for 3m 46s" line
 * holding the steps, thoughts and words on the way, then the last words with a quiet
 * row to copy them. A turn that ended on a failed step keeps that step, and what
 * Claude said just before it, in view. The turn under way (the last, while the session
 * works or waits) shows every row as it comes. A finished turn `isKept` says to keep
 * open (one that ended as the person read its work) keeps its rows as they came, with
 * its last words' row added. Folds and end rows are kept in `cache` by id and reused
 * while unchanged, so a streaming thread never redraws them.
 */
export function foldTurns(items: readonly ThreadItem[], isLastTurnOpen: boolean, cache: Map<string, ThreadItem>,
  isKept?: (headId: string, work: readonly ThreadItem[]) => boolean): ThreadItem[] {
  const out: ThreadItem[] = [];
  let from = 0;
  while (from < items.length) {
    let to = from + 1;
    while (to < items.length && !startsTurn(items, to)) to++;
    const whole = items.slice(from, to);
    const head = startsTurn(items, from) ? whole[0] : undefined;
    // A background agent's or task's end that Claude let pass with nothing to say shows nothing, as in Claude Desktop;
    // one still waiting for Claude, or answered, shows.
    if (head && isTaskEnd(head) && whole.some(isNoReply) && whole.every(item => isTaskEnd(item) || isNoReply(item))) {
      from = to;
      continue;
    }
    const turn = whole.filter(item => !isNoReply(item));
    if (head) out.push(head);
    const body = cardLast(head ? turn.slice(1) : turn);
    if (isLastTurnOpen && to === items.length) out.push(...body);
    // A turn over shows no checklist, as Claude Desktop shows one only while its turn runs.
    else out.push(...finished(head, body.filter(item => item.kind !== "tasks"), cache, isKept));
    from = to;
  }
  return out;
}

function finished(head: ThreadItem | undefined, body: ThreadItem[], cache: Map<string, ThreadItem>,
  isKept?: (headId: string, work: readonly ThreadItem[]) => boolean): ThreadItem[] {
  let tail = body.length;
  while (tail > 0 && isTail(body[tail - 1]!)) tail--;
  // Ended on a failure: the failed step stays in view, with the words Claude wrote just before it.
  if (isFailed(body[tail - 1])) {
    tail--;
    while (tail > 0 && body[tail - 1]!.kind === "claude") tail--;
  }
  const work = body.slice(0, tail).filter(item => !isLoose(item));
  const isOpen = head !== undefined && work.some(isWork) && isKept?.(head.id, work) === true;
  const rest = isOpen ? body.slice(tail) : [...body.slice(0, tail).filter(isLoose), ...body.slice(tail)];
  const lastRow = lastBesideCard(body) ?? head;
  // A turn read from a history page has no times of its own: it says how many steps instead.
  const timed = (end: ThreadItem | undefined) => head !== undefined && !head.isPaged &&
    end !== undefined && !end.isPaged && end.at - head.at >= TIMED_MS;
  const out: ThreadItem[] = [];
  if (isOpen) out.push(...body.slice(0, tail));
  else if (work.some(isWork)) {
    const steps = work.filter(item => item.kind === "step").length;
    const end = body.slice(tail).find(item => item.kind !== "tasks") ?? lastRow;
    const seconds = head && end && timed(end) ? Math.round((end.at - head.at) / 1000) : undefined;
    out.push(fold(`fold:${head?.id ?? work[0]!.id}`, work, steps, seconds, cache));
  } else out.push(...work);
  // The last words: the run of Claude's rows the tail ends its text with.
  let last = rest.length - 1;
  while (last >= 0 && rest[last]!.kind !== "claude") last--;
  let first = last;
  while (first > 0 && rest[first - 1]!.kind === "claude") first--;
  for (const [i, item] of rest.entries()) {
    out.push(item);
    if (i !== last || item.kind !== "claude") continue;
    const text = rest.slice(first, last + 1).map(row => (row.kind === "claude" ? row.markdown : "")).join("\n\n");
    out.push(turnEnd(`end:${item.id}`, text, item.at, timed(item), cache));
  }
  return out;
}

function fold(id: string, items: ThreadItem[], steps: number, seconds: number | undefined, cache: Map<string, ThreadItem>): Fold {
  const held = cache.get(id);
  if (held?.kind === "fold" && held.seconds === seconds && held.items.length === items.length && held.items.every((item, i) => item === items[i])) {
    return held;
  }
  const made: Fold = { kind: "fold", id, items, steps, ...(seconds !== undefined && { seconds }), at: items[0]!.at };
  cache.set(id, made);
  return made;
}

function turnEnd(id: string, text: string, at: number, isTimed: boolean, cache: Map<string, ThreadItem>): TurnEnd {
  const held = cache.get(id);
  if (held?.kind === "turnEnd" && held.text === text && held.at === at && held.isTimed === isTimed) return held;
  const made: TurnEnd = { kind: "turnEnd", id, text, at, isTimed };
  cache.set(id, made);
  return made;
}
