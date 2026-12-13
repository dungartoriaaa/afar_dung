import { For, Match, Show, Switch, createMemo, createSignal, type Accessor } from "solid-js";

import { clockTime, t } from "../../i18n";
import type { AgentBlock, AgentView, StepDetail } from "../../model/types";
import { Icon } from "../Icon";
import { entriesOf, segmentsOf, type Entry } from "./agent-timeline";
import { Prose } from "./Prose";
import { ThinkingRow, ThreadRow } from "./ThreadItems";
import "../../styles/agent-timeline.css";

/**
 * An opened agent as a short conversation: its thinking and words between its steps, the messages
 * the main session sent it with their time, and long runs of steps folded so the words stay in view.
 */
export function AgentTimeline(props: { agent: AgentView; stepDetail: (stepId: string) => Accessor<StepDetail> }) {
  const segments = createMemo(() => segmentsOf(entriesOf(props.agent), props.agent.status === "running"));
  return (
    <Show when={segments().length} fallback={<p class="step-note">{t("agents.noSteps")}</p>}>
      <div class="agent-steps agent-timeline">
        <For each={segments()}>
          {segment => (
            <Switch>
              <Match when={segment.kind === "fold" && segment}>
                {fold => <StepFold steps={fold().steps} entries={fold().entries} stepDetail={props.stepDetail} />}
              </Match>
              <Match when={segment.kind === "entries" && segment}>
                {flat => <Entries entries={flat().entries} stepDetail={props.stepDetail} />}
              </Match>
            </Switch>
          )}
        </For>
      </div>
    </Show>
  );
}

function Entries(props: { entries: Entry[]; stepDetail: (stepId: string) => Accessor<StepDetail> }) {
  return (
    <For each={props.entries}>
      {entry => (
        <Switch>
          <Match when={entry.kind === "step" && entry.step}>{step => <ThreadRow item={step()} computer="" />}</Match>
          <Match when={entry.kind === "block" && entry.block}>{block => <BlockRow block={block()} stepDetail={props.stepDetail} />}</Match>
        </Switch>
      )}
    </For>
  );
}

/** "12 steps", opened in place, as the thread folds a finished turn's work. */
function StepFold(props: { steps: number; entries: Entry[]; stepDetail: (stepId: string) => Accessor<StepDetail> }) {
  const [open, setOpen] = createSignal(false);
  return (
    <div class="fold agent-fold" classList={{ open: open() }}>
      <button type="button" class="fold-head" aria-expanded={open()} onClick={() => setOpen(v => !v)}>
        <span>{t("thread.workSteps", { count: props.steps })}</span>
        <Icon name="caretRight" size={12} class="row-caret" />
      </button>
      <Show when={open()}>
        <div class="fold-body">
          <Entries entries={props.entries} stepDetail={props.stepDetail} />
        </div>
      </Show>
    </div>
  );
}

function BlockRow(props: { block: AgentBlock; stepDetail: (stepId: string) => Accessor<StepDetail> }) {
  // A block the computer cut opens whole on a tap, asked for once, as a step's output is.
  const [whole, setWhole] = createSignal<Accessor<StepDetail>>();
  const askWhole = () => {
    if (props.block.isCut && !whole()) setWhole(() => props.stepDetail(props.block.id));
  };
  const text = () => {
    const got = whole()?.();
    return got?.status === "ready" && got.text ? got.text : props.block.text + (props.block.isCut ? "…" : "");
  };
  const isLoading = () => whole()?.().status === "loading";
  const canAsk = () => props.block.isCut === true && !whole();
  return (
    <Switch>
      <Match when={props.block.kind === "thinking"}>
        <AgentThinking text={text()} onOpen={askWhole} isLoading={isLoading()} />
      </Match>
      <Match when={props.block.kind === "message"}>
        <div class="agent-msg">
          <span class="agent-msg-from">
            {props.block.from === "peer" ? t("agents.fromPeer") : t("agents.fromMain")}
            <Show when={props.block.at}>{at => <span class="tabular"> · {clockTime(at())}</span>}</Show>
          </span>
          <div class="bubble agent-msg-body">{text()}</div>
          <Show when={canAsk()}>
            <button class="agent-more agent-msg-more" onClick={askWhole}>{t("agents.more")}</button>
          </Show>
        </div>
      </Match>
      <Match when={props.block.kind === "text"}>
        <div class="agent-prose">
          <Prose markdown={text()} />
          <Show when={canAsk()}>
            <button class="agent-more" onClick={askWhole}>{t("agents.more")}</button>
          </Show>
        </div>
      </Match>
    </Switch>
  );
}

/** Its thinking, as the thread lists it among the steps: the first line, opened to the whole, asked for if cut. */
function AgentThinking(props: { text: string; isLoading: boolean; onOpen: () => void }) {
  const [open, setOpen] = createSignal(false);
  const toggle = () => {
    if (!open()) props.onOpen();
    setOpen(v => !v);
  };
  return (
    <ThinkingRow class="agent-think" text={props.text} isOpen={open()} onToggle={toggle}>
      <Show when={open() && props.isLoading}>
        <p class="step-note">{t("thread.step.loading")}</p>
      </Show>
    </ThinkingRow>
  );
}
