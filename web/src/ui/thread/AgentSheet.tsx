import { Match, Show, Switch, createEffect, createSignal, onCleanup, type Accessor } from "solid-js";

import { duration, t } from "../../i18n";
import type { AgentDetail, AgentKnown, AgentSummary, AgentView, StepDetail } from "../../model/types";
import { Icon } from "../Icon";
import { Sheet } from "../Sheet";
import type { AgentStop } from "./agent-nav";
import { AgentOpener } from "./agent-opener";
import { AgentSteps } from "./AgentSteps";
import { AgentTimeline } from "./AgentTimeline";
import { hasTimeline } from "./agent-timeline";
import { AgentMark } from "./AgentsSheet";
import { Prose } from "./Prose";
import { StepDetails } from "./step-details";
import { Elapsed } from "./ThreadItems";

/** How often an open agent that still works is asked what changed. */
const REFRESH_MS = 2_500;

/** Where an opened agent's parts come from: the session's list, the computer's answers, and what opens next. */
export interface AgentSource {
  detail(agentId: string): Accessor<AgentDetail>;
  summary(agentId: string): AgentSummary | undefined;
  refresh(agentId: string, isFull?: boolean): void;
  stepDetail(agentId: string, stepId: string): Accessor<StepDetail>;
  /** A nested agent opened from one of its steps. */
  open(agentId: string, known: AgentKnown): void;
}

/**
 * The agent open now, in a tall sheet that stays up while a nested agent
 * opens in its place and back again.
 */
export function AgentSheet(props: { stop: AgentStop | undefined; source: AgentSource; onBack?: () => void; onClose: () => void }) {
  const label = () => {
    const stop = props.stop;
    return (stop && (props.source.summary(stop.id)?.description ?? stop.known?.description)) || t("agents.title");
  };
  return (
    <Sheet isOpen={props.stop !== undefined} isTall label={label()} onClose={props.onClose}>
      <div class="agent-sheet">
        <Show when={props.stop} keyed>
          {stop => <AgentDetailView agentId={stop.id} known={stop.known} source={props.source} onBack={props.onBack} />}
        </Show>
      </div>
    </Sheet>
  );
}

/**
 * One subagent, as Claude Code's own view of an agent shows it: its task, the
 * prompt it was given, each step (opened like the thread's), what it says now,
 * and its report once it ended. Fits a sheet or a side panel.
 */
export function AgentDetailView(props: { agentId: string; known?: AgentKnown; source: AgentSource; onBack?: (() => void) | undefined }) {
  // Asked once as it opens; then only what changed, while it works.
  const detail = props.source.detail(props.agentId);
  const agent = () => {
    const now = detail();
    return now.status === "ready" ? now.agent : undefined;
  };
  // What the list says, else what the row it opened from says, until the computer answers.
  const known = (): AgentKnown | undefined => props.source.summary(props.agentId) ?? props.known;
  const status = () => agent()?.status ?? known()?.status ?? "running";
  const isRunning = () => status() === "running";
  createEffect(() => {
    if (!isRunning() || detail().status !== "ready") return;
    const timer = setInterval(() => props.source.refresh(props.agentId), REFRESH_MS);
    onCleanup(() => clearInterval(timer));
  });
  const title = () => agent()?.description || known()?.description || t("agents.title");
  const refresh = (isFull?: boolean) => props.source.refresh(props.agentId, isFull);
  return (
    <div class="agent-detail">
      <div class="viewer-head">
        <Show when={props.onBack}>
          {back => (
            <button class="bar-circle agent-back" aria-label={t("thread.back")} onClick={() => back()()}>
              <Icon name="caretLeft" size={18} />
            </button>
          )}
        </Show>
        <div class="sheet-title">
          <b>{title()}</b>
          <span class="agent-facts">
            <Show when={agent()?.type ?? known()?.type}>{type => <span class="row-tag">{type()}</span>}</Show>
            <Show when={agent()?.model}>{model => <span>{model()}</span>}</Show>
            <AgentTime agent={agent()} known={known()} />
            <AgentMark status={status()} />
          </span>
        </div>
      </div>
      <Switch>
        <Match when={detail().status === "loading"}>
          <div class="thread-skel" aria-hidden="true">
            <span class="skel" />
            <span class="skel" />
            <span class="skel short" />
          </div>
        </Match>
        <Match when={detail().status === "unavailable"}>
          <p class="step-note">
            {t("thread.step.unavailable")}{" "}
            <button class="step-retry" onClick={() => refresh()}>{t("thread.step.retry")}</button>
          </p>
        </Match>
        <Match when={agent()?.status === "unknown"}>
          <p class="sheet-note">{t("agents.unknown")}</p>
        </Match>
        <Match when={agent()}>
          {view => (
            <AgentBody
              agent={view()}
              refresh={refresh}
              stepDetail={stepId => props.source.stepDetail(props.agentId, stepId)}
              onOpen={props.source.open}
            />
          )}
        </Match>
      </Switch>
    </div>
  );
}

/** How long it has worked, or worked. */
function AgentTime(props: { agent?: AgentView | undefined; known?: AgentKnown | undefined }) {
  const startedAt = () => props.agent?.startedAt ?? props.known?.startedAt;
  const endedAt = () => props.agent?.endedAt ?? props.known?.endedAt;
  const isRunning = () => (props.agent?.status ?? props.known?.status ?? "running") === "running";
  return (
    <Show when={startedAt()}>
      {since => (
        <Show when={isRunning()} fallback={<Show when={endedAt()}>{end => <span class="tabular">{duration(Math.max(0, Math.round((end() - since()) / 1000)))}</span>}</Show>}>
          <Elapsed since={since()} />
        </Show>
      )}
    </Show>
  );
}

function AgentBody(props: {
  agent: AgentView;
  refresh: (isFull?: boolean) => void;
  stepDetail: (stepId: string) => Accessor<StepDetail>;
  onOpen: (agentId: string, known: AgentKnown) => void;
}) {
  const [isPromptOpen, setPromptOpen] = createSignal(false);
  const isCut = (name: string) => props.agent.cut.includes(name);
  const hasMore = () => props.agent.cut.length > 0;
  const isTimeline = () => hasTimeline(props.agent);
  return (
    <>
      <Show when={props.agent.prompt}>
        {prompt => (
          <div class="agent-block row-message" classList={{ open: isPromptOpen() }}>
            <button type="button" class="row-message-head" aria-expanded={isPromptOpen()} onClick={() => setPromptOpen(v => !v)}>
              <Icon name="chatDots" size={14} />
              <span>{t("agents.prompt")}</span>
              <Icon name="caretRight" size={12} class="row-caret" />
            </button>
            <Show when={isPromptOpen()}>
              <p class="row-message-body">{prompt()}{isCut("prompt") ? "…" : ""}</p>
            </Show>
          </div>
        )}
      </Show>

      <StepDetails.Provider value={props.stepDetail}>
        <AgentOpener.Provider value={{ open: (agentId, known) => props.onOpen(agentId, known ?? {}), idFor: () => undefined, status: () => undefined }}>
          {/* A computer that sends what it said between its steps: one conversation. An older one: its steps, then its words. */}
          <Show when={!isTimeline()} fallback={<AgentTimeline agent={props.agent} stepDetail={props.stepDetail} />}>
            <p class="agent-label">{t("agents.steps")}</p>
            <Show when={props.agent.steps.length} fallback={<p class="step-note">{t("agents.noSteps")}</p>}>
              <AgentSteps steps={props.agent.steps} skipped={props.agent.skipped} />
            </Show>
          </Show>
        </AgentOpener.Provider>
      </StepDetails.Provider>

      <Show when={!isTimeline() && (props.agent.status === "running" || !props.agent.report) && props.agent.text}>
        {text => (
          <>
            <p class="agent-label">{t("agents.text")}</p>
            <p class="agent-words">{isCut("text") ? "…" : ""}{text()}</p>
          </>
        )}
      </Show>

      <Show when={props.agent.report}>
        {report => (
          <>
            <p class="agent-label">{t("agents.report")}</p>
            <div class="agent-report">
              <Prose markdown={report() + (isCut("report") ? "…" : "")} />
            </div>
          </>
        )}
      </Show>
      <Show when={props.agent.totals}>{totals => <p class="agent-totals tabular">{totals()}</p>}</Show>

      <Show when={hasMore()}>
        <Show when={!props.agent.isFull} fallback={<p class="step-note">{t("agents.restOnComputer")}</p>}>
          <button class="agent-more" onClick={() => props.refresh(true)}>{t("agents.more")}</button>
        </Show>
      </Show>
    </>
  );
}
