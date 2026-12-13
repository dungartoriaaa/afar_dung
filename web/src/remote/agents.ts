import { createSignal, type Accessor, type Setter } from "solid-js";
import type { Message } from "@afar/protocol";

import type { AgentBlock, AgentDetail, AgentStatus, AgentSummary, AgentView, BackgroundTask, StepStatus } from "../model/types";
import { askPatiently } from "./patience";
import type { Outgoing } from "./wire";

// The session's subagents as the phone holds them: the list the computer sends
// whole at each change, and the agents opened here, asked for while their sheet
// is open. Only what changed since the last answer comes back (`since`).

type Listed = Extract<Message, { type: "agents.update" }>;
type Answer = Extract<Message, { type: "agent.detail" }>;

/** Steps kept per opened agent, as the computer keeps them. */
export const AGENT_STEPS = 200;
/** Blocks kept per opened agent (what it said, thought and was sent), the newest, as the computer keeps them. */
export const AGENT_BLOCKS = 120;
const BLOCK_KINDS = new Set(["text", "thinking", "message"]);

export function agentStatus(status: string): AgentStatus {
  return status === "done" || status === "failed" || status === "stopped" ? status : "running";
}

function stepStatus(status: string): StepStatus {
  return status === "running" || status === "failed" ? status : "done";
}

export function summariesOf(m: Listed): AgentSummary[] {
  return m.agents.map(a => ({
    id: a.agentId,
    stepId: a.stepId,
    description: a.description,
    status: agentStatus(a.status),
    uses: a.uses,
    startedAt: a.startedAt,
    isBackground: a.isBackground === true,
    ...(a.subagentType && { type: a.subagentType }),
    ...(a.line && { line: a.line }),
    ...(a.endedAt !== undefined && { endedAt: a.endedAt }),
    ...(a.totals && { totals: a.totals }),
  }));
}

/** The commands the session left running in the background, sent with the agents; none when the computer sent none. */
export function backgroundOf(m: Listed): BackgroundTask[] {
  return (m.background ?? []).map(b => ({
    id: b.taskId,
    label: b.label,
    kind: b.kind === "monitor" ? "monitor" : "command",
    status: agentStatus(b.status),
    startedAt: b.startedAt,
    ...(b.endedAt !== undefined && { endedAt: b.endedAt }),
  }));
}

/**
 * The list as it came, keeping the object of each agent that did not change (and the whole list when none did),
 * so a screen redraws only the rows that changed.
 */
export function keepUnchanged<T extends { id: string }>(held: T[], next: T[]): T[] {
  const byId = new Map(held.map(agent => [agent.id, agent]));
  const kept = next.map(agent => {
    const old = byId.get(agent.id);
    return old && isSame(old, agent) ? old : agent;
  });
  return kept.length === held.length && kept.every((agent, i) => agent === held[i]) ? held : kept;
}

function isSame<T extends object>(a: T, b: T) {
  const keys = Object.keys(a) as (keyof T)[];
  return keys.length === Object.keys(b).length && keys.every(key => a[key] === b[key]);
}

/**
 * Folds an answer into what the phone holds: steps by id in the order they
 * started (the newest AGENT_STEPS), and each text replaced only when the
 * answer carries it. A step that changed keeps its place.
 */
export function mergeAgent(held: AgentView | undefined, m: Answer, isFull: boolean, at = Date.now()): AgentView {
  const steps = new Map((held?.steps ?? []).map(step => [step.id, step]));
  for (const s of m.steps) {
    const old = steps.get(s.stepId);
    steps.set(s.stepId, {
      kind: "step", id: s.stepId, tool: s.tool ?? old?.tool ?? "", title: s.text, status: stepStatus(s.status),
      ...(s.detail !== undefined && { detail: s.detail }),
      ...(s.change && { change: { file: s.change.file, added: s.change.added, removed: s.change.removed } }),
      ...((s.agentId ?? old?.agentId) && { agentId: s.agentId ?? old?.agentId }),
      ...((s.seq ?? old?.seq) !== undefined && { seq: s.seq ?? old?.seq }),
      ...(s.command !== undefined && { command: s.command }),
      at: old?.at ?? at,
    });
  }
  const blocks = mergeBlocks(held?.blocks, m.blocks);
  const sent = (["prompt", "text", "report"] as const).filter(name => m[name] !== undefined);
  const cut = [...(held?.cut ?? []).filter(name => !sent.includes(name as (typeof sent)[number])), ...(m.cut ?? []).filter(name => sent.includes(name as (typeof sent)[number]))];
  const pick = <K extends keyof AgentView>(key: K, value: AgentView[K] | undefined) => {
    const kept = value ?? held?.[key];
    return kept === undefined ? {} : { [key]: kept };
  };
  const all = [...steps.values()];
  const over = Math.max(0, all.length - AGENT_STEPS);
  return {
    id: m.agentId,
    status: m.status === "unknown" ? "unknown" : agentStatus(m.status),
    ...pick("description", m.description),
    ...pick("type", m.subagentType),
    ...pick("model", m.model),
    ...pick("prompt", m.prompt),
    ...pick("text", m.text),
    ...pick("report", m.report),
    ...pick("startedAt", m.startedAt),
    // Ended, or running again: the answer says which.
    ...(m.endedAt !== undefined && { endedAt: m.endedAt }),
    ...(m.totals !== undefined && { totals: m.totals }),
    steps: over ? all.slice(over) : all,
    cut,
    rev: m.rev,
    isFull: isFull || held?.isFull === true,
    skipped: (held?.skipped ?? 0) + over,
    ...(blocks && { blocks }),
  };
}

/** Blocks by id in their order (`seq`), each replaced when the answer carries it; a kind this phone does not know is left out. */
function mergeBlocks(held: AgentBlock[] | undefined, sent: Answer["blocks"]): AgentBlock[] | undefined {
  if (!sent?.length) return held;
  const byId = new Map((held ?? []).map(block => [block.id, block]));
  for (const b of sent) {
    if (!BLOCK_KINDS.has(b.kind)) continue;
    byId.set(b.blockId, {
      id: b.blockId, kind: b.kind as AgentBlock["kind"], text: b.text, seq: b.seq,
      ...(b.at !== undefined && { at: b.at }),
      ...(b.from !== undefined && { from: b.from === "peer" ? "peer" : "main" }),
      ...(b.isCut && { isCut: true }),
    });
  }
  return [...byId.values()].sort((a, b) => a.seq - b.seq).slice(-AGENT_BLOCKS);
}

export function agentDetails(send: (message: Outgoing) => Promise<unknown>) {
  const opened = new Map<string, [Accessor<AgentDetail>, Setter<AgentDetail>]>();
  /** Agents whose whole texts were asked for. */
  const whole = new Set<string>();
  const key = (sessionId: string, agentId: string) => JSON.stringify([sessionId, agentId]);

  /** Asks for what changed since the answer held; `isFull` for the whole texts, kept for later asks. */
  function refresh(sessionId: string, agentId: string, isFull = false): void {
    const id = key(sessionId, agentId);
    const held = opened.get(id)?.[0]();
    const agent = held?.status === "ready" ? held.agent : undefined;
    if (isFull) whole.add(id);
    void send({ type: "agent.get", sessionId, agentId, ...(agent && !isFull && { since: agent.rev }), ...(whole.has(id) && { isFull: true }) });
  }

  /** The agent as held, asked for the first time it opens and again after an ask that went unanswered. */
  function open(sessionId: string, agentId: string): Accessor<AgentDetail> {
    const id = key(sessionId, agentId);
    const held = opened.get(id);
    if (held && held[0]().status !== "unavailable") return held[0];
    const entry = held ?? createSignal<AgentDetail>({ status: "loading" });
    entry[1]({ status: "loading" });
    opened.set(id, entry);
    askPatiently(() => void send({ type: "agent.get", sessionId, agentId }), () => entry[0]().status === "loading",
      () => entry[1]({ status: "unavailable" }));
    return entry[0];
  }

  /** Takes the computer's answers about agents; false for any other message. */
  function receive(message: Message): boolean {
    if (message.type !== "agent.detail") return false;
    const id = key(message.sessionId, message.agentId);
    const entry = opened.get(id);
    if (!entry) return true;
    const held = entry[0]();
    const agent = held.status === "ready" ? held.agent : undefined;
    // An answer older than the one held changes nothing.
    if (agent && message.rev < agent.rev && message.status !== "unknown") return true;
    entry[1]({ status: "ready", agent: mergeAgent(agent, message, whole.has(id)) });
    return true;
  }

  return { open, refresh, receive };
}
