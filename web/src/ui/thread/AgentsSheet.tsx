import { For, Match, Show, Switch, createSignal, type JSX } from "solid-js";

import { duration, t } from "../../i18n";
import type { AgentSummary, BackgroundTask } from "../../model/types";
import { workSummary } from "./work-summary";
import { WorkingMark } from "../Mark";
import { Icon } from "../Icon";
import { Sheet } from "../Sheet";
import { Elapsed } from "./ThreadItems";
import { BackgroundView } from "./BackgroundView";

/** The session's agents in a sheet. */
export function AgentsSheet(props: {
  isOpen: boolean; sessionId?: string; agents: AgentSummary[]; background?: BackgroundTask[]; onPick: (agent: AgentSummary) => void;
  onClose: () => void;
}) {
  return (
    <Sheet isOpen={props.isOpen} label={t("agents.title")} onClose={props.onClose}>
      <AgentList sessionId={props.sessionId} agents={props.agents} background={props.background} onPick={props.onPick} />
    </Sheet>
  );
}

/**
 * The session's agents: those working, with what each does now and for how long, then the latest ended; then
 * the commands it left running in the background, each opening its output under it where `sessionId` is given. Fits a
 * sheet or a side panel. Rows are kept by their object, so an update redraws only the row it changed.
 */
export function AgentList(props: {
  sessionId?: string; agents: AgentSummary[]; background?: BackgroundTask[]; onPick: (agent: AgentSummary) => void;
}) {
  /** The background command opened under its row, by id, so the list's updates keep it open. */
  const [openTask, setOpenTask] = createSignal<string>();
  const working = () => props.agents.filter(agent => agent.status === "running");
  const ended = () => props.agents.filter(agent => agent.status !== "running");
  const tasks = () => props.background ?? [];
  const summary = () => workSummary(working().length, tasks().filter(task => task.status === "running").length);
  return (
    <div class="agent-list-view">
      <header class="sheet-title">
        <b>{t("agents.title")}</b>
        <Show when={summary()}>{text => <span>{text()}</span>}</Show>
      </header>
      <Show when={props.agents.length || tasks().length} fallback={<p class="sheet-note">{t("agents.none")}</p>}>
        <ul class="agent-list">
          <For each={working()}>{agent => <AgentRow agent={agent} onPick={props.onPick} />}</For>
        </ul>
        <Show when={ended().length}>
          <p class="agent-label">{t("agents.recent")}</p>
          <ul class="agent-list">
            <For each={ended()}>{agent => <AgentRow agent={agent} onPick={props.onPick} />}</For>
          </ul>
        </Show>
        <Show when={tasks().length}>
          <p class="agent-label">{t("agents.commands")}</p>
          <ul class="agent-list">
            <For each={tasks()}>
              {task => (
                <TaskRow task={task} isOpen={openTask() === task.id} canOpen={props.sessionId !== undefined}
                  onToggle={() => setOpenTask(id => (id === task.id ? undefined : task.id))}>
                  <BackgroundView sessionId={props.sessionId!} task={task} />
                </TaskRow>
              )}
            </For>
          </ul>
        </Show>
      </Show>
    </div>
  );
}

/**
 * A command running in the background: what it does and for how long, or how long it took. A press opens its output
 * and Stop under it (`children`), as Claude Code's own list of background tasks does.
 */
function TaskRow(props: { task: BackgroundTask; isOpen: boolean; canOpen: boolean; onToggle: () => void; children: JSX.Element }) {
  const took = () => (props.task.endedAt ? Math.max(0, Math.round((props.task.endedAt - props.task.startedAt) / 1000)) : undefined);
  return (
    <li>
      <button class="agent-row is-task" classList={{ [props.task.status]: true }} type="button" disabled={!props.canOpen}
        aria-expanded={props.isOpen} onClick={() => props.onToggle()}>
        <Icon name="terminal" size={16} class="agent-icon" />
        <span class="agent-text">
          <b>
            {props.task.label}{" "}
            <Show when={props.task.kind === "monitor"}><span class="row-tag">{t("agents.monitor")}</span></Show>
          </b>
          <small>{props.task.status === "running" ? t("agents.background") : t(`agents.${props.task.status}` as "agents.done")}</small>
        </span>
        <span class="agent-edge">
          <Show when={props.task.status === "running"} fallback={<Show when={took() !== undefined}><span class="step-time tabular">{duration(took()!)}</span></Show>}>
            <Elapsed since={props.task.startedAt} />
          </Show>
          <AgentMark status={props.task.status} />
        </span>
      </button>
      <Show when={props.isOpen}>{props.children}</Show>
    </li>
  );
}

/** Its state at the edge, as a step row shows one: working, done or not. */
export function AgentMark(props: { status: string }) {
  return (
    <Switch fallback={<Icon name="check" size={14} />}>
      <Match when={props.status === "running"}>
        <span role="img" aria-label={t("agents.running")}><WorkingMark /></span>
      </Match>
      <Match when={props.status === "failed" || props.status === "stopped"}>
        <Icon name="x" size={14} label={t(props.status === "failed" ? "agents.failed" : "agents.stopped")} />
      </Match>
    </Switch>
  );
}

function AgentRow(props: { agent: AgentSummary; onPick: (agent: AgentSummary) => void }) {
  const isRunning = () => props.agent.status === "running";
  const took = () => (props.agent.endedAt ? Math.max(0, Math.round((props.agent.endedAt - props.agent.startedAt) / 1000)) : undefined);
  return (
    <li>
      <button class="agent-row" classList={{ [props.agent.status]: true }} aria-haspopup="dialog" onClick={() => props.onPick(props.agent)}>
        <Icon name="robot" size={16} class="agent-icon" />
        <span class="agent-text">
          <b>
            {props.agent.description}{" "}
            <Show when={props.agent.type}>{type => <span class="row-tag">{type()}</span>}</Show>
          </b>
          <small>
            <Show when={props.agent.isBackground}>{t("agents.background")} · </Show>
            {isRunning() ? props.agent.line ?? t("agents.starting") : props.agent.totals ?? t(`agents.${props.agent.status}` as "agents.done")}
          </small>
        </span>
        <span class="agent-edge">
          <Show when={isRunning()} fallback={<Show when={took() !== undefined}><span class="step-time tabular">{duration(took()!)}</span></Show>}>
            <Elapsed since={props.agent.startedAt} />
          </Show>
          <AgentMark status={props.agent.status} />
        </span>
      </button>
    </li>
  );
}
