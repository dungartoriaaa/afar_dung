import { For, Show, type JSX } from "solid-js";

import { remote } from "../../app/remote";
import { t } from "../../i18n";
import { sessionWhere } from "../../model/environment";
import { baseName } from "../../model/files";
import type { AgentSummary, BackgroundTask, ChangedFile, Session, SessionSettings, TaskEntry } from "../../model/types";
import { Icon } from "../Icon";
import { Meters } from "../thread/SessionSheet";
import { Elapsed } from "../thread/ThreadItems";

/** Files Claude changed that the section lists before "Show all". */
const OUTPUT_FIRST = 6;

/**
 * The desktop side panel's Environment tab, as Claude Desktop's: where the
 * session runs, its context and plan limits, its checklist, the files it
 * changed (each opening its diff), the agents and commands at work in the
 * background, then the session's own rows. Only what Afar knows is shown.
 */
export function EnvironmentPanel(props: {
  computer: string;
  session: Session | undefined;
  settings: SessionSettings;
  changed: string[];
  agents: AgentSummary[];
  background: BackgroundTask[];
  /** The files the session's finished turns changed, with their diffs. */
  edits: ChangedFile[];
  onEdit: (file: ChangedFile) => void;
  checklist: TaskEntry[];
  onFiles: () => void;
  onAgents: () => void;
  children: JSX.Element;
}) {
  const running = () => props.agents.filter(agent => agent.status === "running");
  const commands = () => props.background.filter(task => task.status === "running");
  const finished = () => props.agents.length - running().length + props.background.length - commands().length;
  const done = () => props.checklist.filter(task => task.status === "completed").length;
  const where = () => (props.session ? sessionWhere(props.session, remote.accounts()) : "");
  return (
    <div class="env">
      <section class="env-section">
        <h3>{t("desk.envComputer")}</h3>
        <div class="env-row">
          <Icon name="laptop" size={15} />
          <span class="env-text">
            <b>{props.computer}</b>
            <small class="mono">{props.session?.folder}</small>
            <Show when={where()}><small>{where()}</small></Show>
          </span>
        </div>
      </section>
      <Show when={props.settings.usage}>
        {usage => (
          <section class="env-section">
            <h3>{t("desk.envUsage")}</h3>
            <Meters usage={usage()} />
          </section>
        )}
      </Show>
      <Show when={props.checklist.length}>
        <section class="env-section">
          <h3>{t("desk.envChecklist")} <span class="env-count tabular">{done()}/{props.checklist.length}</span></h3>
          <ul class="env-tasks">
            <For each={props.checklist}>
              {task => (
                <li class="env-task" classList={{ [task.status]: true }}>
                  <Show when={task.status === "in_progress"} fallback={task.status === "completed" ? <Icon name="checkCircleFill" size={15} /> : <i class="env-task-open" aria-hidden="true" />}>
                    <i class="hspin" aria-hidden="true" />
                  </Show>
                  <span>{task.text}</span>
                </li>
              )}
            </For>
          </ul>
        </section>
      </Show>
      <Show when={props.edits.length}>
        <section class="env-section">
          <h3>{t("desk.changes")} <span class="env-count tabular">{props.edits.length}</span></h3>
          <For each={props.edits.slice(0, OUTPUT_FIRST * 2)}>
            {file => (
              <button class="env-row env-button" title={file.path} onClick={() => props.onEdit(file)}>
                <Icon name="gitDiff" size={15} />
                <span class="env-text">
                  <b>{baseName(file.path)}</b>
                  <Show when={file.path.includes("/")}><small class="mono">{file.path.slice(0, file.path.lastIndexOf("/"))}</small></Show>
                </span>
                <span class="env-diff tabular"><span class="plus">+{file.added}</span> <span class="minus">−{file.removed}</span></span>
              </button>
            )}
          </For>
        </section>
      </Show>
      <Show when={props.changed.length && !props.edits.length}>
        <section class="env-section">
          <h3>{t("desk.envOutput")} <span class="env-count tabular">{props.changed.length}</span></h3>
          <For each={props.changed.slice(0, OUTPUT_FIRST)}>
            {path => (
              <button class="env-row env-button" title={path} onClick={props.onFiles}>
                <Icon name="fileText" size={15} />
                <span class="env-text">
                  <b>{baseName(path)}</b>
                  <Show when={path.includes("/") || path.includes("\\")}><small class="mono">{path.replace(/[\\/][^\\/]*$/, "")}</small></Show>
                </span>
              </button>
            )}
          </For>
          <Show when={props.changed.length > OUTPUT_FIRST}>
            <button class="env-more" onClick={props.onFiles}>{t("desk.envMore", { count: props.changed.length })}</button>
          </Show>
        </section>
      </Show>
      <Show when={props.agents.length || props.background.length}>
        <section class="env-section">
          <h3>{t("desk.envBackground")}</h3>
          <For each={running()}>
            {agent => (
              <button class="env-row env-button" onClick={props.onAgents}>
                <Icon name="robot" size={15} />
                <span class="env-text"><b>{agent.description}</b></span>
                <span class="env-time tabular"><Elapsed since={agent.startedAt} /></span>
              </button>
            )}
          </For>
          <For each={commands()}>
            {task => (
              <button class="env-row env-button" onClick={props.onAgents}>
                <Icon name="terminal" size={15} />
                <span class="env-text"><b>{task.label}</b></span>
                <span class="env-time tabular"><Elapsed since={task.startedAt} /></span>
              </button>
            )}
          </For>
          <Show when={finished()}>
            <button class="env-more" onClick={props.onAgents}>{t("desk.envFinished", { count: finished() })}</button>
          </Show>
        </section>
      </Show>
      <section class="env-section">
        <h3>{t("desk.session")}</h3>
        {props.children}
      </section>
    </div>
  );
}
