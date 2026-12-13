import type { ThreadItem } from "./types";

type Step = Extract<ThreadItem, { kind: "step" }>;
type Steps = Extract<ThreadItem, { kind: "steps" }>;

/** A run's id, from its first step: the run keeps it, and its place, however many steps join it. */
export const stepsId = (firstStepId: string) => `steps:${firstStepId}`;

/** Tools that run a subagent: their row opens the agent's own work. */
export const AGENT_TOOLS = new Set(["Agent", "Task"]);

/**
 * A tool row a run takes in. Files Claude sent the person are a card for them, and a subagent's row is work the
 * person follows and opens: neither is folded away.
 */
const isGrouped = (item: ThreadItem): item is Step => item.kind === "step" && item.sent === undefined && !AGENT_TOOLS.has(item.tool);
/** Rows that stay in view inside a run without ending it: Claude's thoughts and its subagents. */
const isBeside = (item: ThreadItem) => item.kind === "thinking" || (item.kind === "step" && AGENT_TOOLS.has(item.tool));

/**
 * The rows as Claude Desktop reads a busy turn: Claude's thoughts and words in view, and the tool rows between
 * two of Claude's words in one "12 steps" line, at the place of the run's first step, that opens to them. Thoughts
 * and subagents stay in view where they came and do not end a run; words, prompts, notes and cards do. A run of
 * one step is still a run, drawn as that step, so its row keeps its id when the next step joins it. Runs are kept
 * in `cache` by id and reused while unchanged, so a streaming thread never redraws them.
 */
export function groupSteps(items: readonly ThreadItem[], cache: Map<string, ThreadItem>): ThreadItem[] {
  const out: ThreadItem[] = [];
  const runs: { place: number; steps: Step[] }[] = [];
  let run: { place: number; steps: Step[] } | undefined;
  for (const item of items) {
    if (isGrouped(item)) {
      if (run) run.steps.push(item);
      else {
        run = { place: out.length, steps: [item] };
        runs.push(run);
        out.push(item);
      }
      continue;
    }
    if (!isBeside(item)) run = undefined;
    out.push(item);
  }
  for (const { place, steps } of runs) out[place] = made(steps, cache);
  return out;
}

function made(steps: Step[], cache: Map<string, ThreadItem>): Steps {
  const id = stepsId(steps[0]!.id);
  const held = cache.get(id);
  if (held?.kind === "steps" && held.items.length === steps.length && held.items.every((step, i) => step === steps[i])) return held;
  const group: Steps = { kind: "steps", id, items: steps, at: steps[0]!.at };
  cache.set(id, group);
  return group;
}
