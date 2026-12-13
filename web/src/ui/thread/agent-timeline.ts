import type { AgentBlock, AgentView, ThreadItem } from "../../model/types";

// An opened agent read as a short conversation, as Claude Desktop shows a subagent: what it
// thought and said and what it was sent, in order with its steps. A long run of steps folds
// into one "12 steps" line so its words stay in view; while it works, its newest steps stay out.

type Step = Extract<ThreadItem, { kind: "step" }>;

export type Entry = { kind: "step"; step: Step } | { kind: "block"; block: AgentBlock };

/** Entries drawn as they are, or a run of steps (and the thinking between them) folded into one line. */
export type Segment = { kind: "entries"; entries: Entry[] } | { kind: "fold"; id: string; entries: Entry[]; steps: number };

/** A run with more steps than this folds. */
export const FOLD_OVER = 3;
/** The newest steps left out of the fold while the agent works. */
export const LATEST = 3;

const isStep = (entry: Entry): entry is Extract<Entry, { kind: "step" }> => entry.kind === "step";
/** Steps and thinking make a run; its words and the messages it was sent stand between runs. */
const isRunPart = (entry: Entry) => entry.kind === "step" || entry.block.kind === "thinking";
const seqOf = (entry: Entry) => (entry.kind === "step" ? entry.step.seq ?? Number.MAX_SAFE_INTEGER : entry.block.seq);
const entryId = (entry: Entry) => (entry.kind === "step" ? entry.step.id : entry.block.id);

/** Whether the computer sent the agent as a conversation; an older one sends its steps alone. */
export function hasTimeline(agent: AgentView): boolean {
  return agent.blocks !== undefined || agent.steps.some(step => step.seq !== undefined);
}

/** Its last words when they are its report, which shows under the timeline on its own. */
function isReport(block: AgentBlock | undefined, report: string | undefined): boolean {
  if (block?.kind !== "text" || !report) return false;
  const said = block.text.trim(), told = report.trim();
  return said.length > 0 && (told.startsWith(said.slice(0, 200)) || said.startsWith(told.slice(0, 200)));
}

/** Steps and blocks in their order; a step from before the computer counted places keeps its own order, last. */
export function entriesOf(agent: AgentView): Entry[] {
  const blocks = agent.blocks ?? [];
  const last = blocks.at(-1);
  const shown = isReport(last, agent.report) && agent.status !== "running" ? blocks.slice(0, -1) : blocks;
  const entries: Entry[] = [...agent.steps.map(step => ({ kind: "step" as const, step })), ...shown.map(block => ({ kind: "block" as const, block }))];
  // A stable sort: steps keep their order where their places tie.
  return entries.map((entry, index) => ({ entry, index }))
    .sort((a, b) => seqOf(a.entry) - seqOf(b.entry) || a.index - b.index)
    .map(({ entry }) => entry);
}

/** The timeline in segments: short runs as they are, long ones folded, the newest steps of the last run out while it works. */
export function segmentsOf(entries: Entry[], isRunning: boolean): Segment[] {
  const segments: Segment[] = [];
  const flat = (part: Entry[]) => {
    if (!part.length) return;
    const previous = segments.at(-1);
    if (previous?.kind === "entries") previous.entries.push(...part);
    else segments.push({ kind: "entries", entries: [...part] });
  };
  let start = 0;
  while (start < entries.length) {
    if (!isRunPart(entries[start]!)) {
      flat([entries[start]!]);
      start++;
      continue;
    }
    let end = start;
    while (end < entries.length && isRunPart(entries[end]!)) end++;
    const run = entries.slice(start, end);
    const steps = run.filter(isStep).length;
    if (steps <= FOLD_OVER) flat(run);
    else {
      // The newest steps while it works (words it writes after them too): they, and what came after the first of them, stay out.
      const isLive = isRunning && !entries.slice(end).some(isStep);
      const stepPlaces = run.flatMap((entry, i) => (isStep(entry) ? [i] : []));
      const cut = isLive ? stepPlaces[stepPlaces.length - LATEST]! : run.length;
      const folded = run.slice(0, cut);
      segments.push({ kind: "fold", id: entryId(folded[0]!), entries: folded, steps: folded.filter(isStep).length });
      flat(run.slice(cut));
    }
    start = end;
  }
  return segments;
}
