import { createContext } from "solid-js";

import type { AgentKnown, AgentStatus, StepStatus } from "../../model/types";

/**
 * Opens a subagent's detail from its Agent row or its quiet line, with what that row already says of it
 * (`known`), so its sheet names it before the computer answers. `idFor` finds the agent of a row the
 * computer sent without one (its list names the row), so a row drawn before the list still opens.
 * `status` is the agent's own, from that list: a background agent's call is answered at once, and its
 * row shows it working until the agent ends.
 */
export const AgentOpener = createContext<{
  open(agentId: string, known?: AgentKnown): void;
  idFor(stepId: string): string | undefined;
  status(agentId: string): AgentStatus | undefined;
}>();

/** The tool names Claude Code's Agent row starts with when no type was asked for. */
const UNTYPED = new Set(["Agent", "Task"]);

/** What an Agent row says of its agent: "Explore: Look in the order module" names its type and task. */
export function knownFromRow(title: string, status: StepStatus, at: number): AgentKnown {
  const split = /^([^:\s][^:]*):\s+(.+)$/.exec(title);
  const type = split?.[1];
  return {
    description: split ? split[2]! : title,
    ...(type && !UNTYPED.has(type) && { type }),
    status,
    startedAt: at,
  };
}
