import { For, Match, Show, Switch, createMemo, createSignal, onCleanup, onMount, useContext, type Accessor, type JSX } from "solid-js";

import { previewOf } from "../../app/photos";
import { clockTime, duration, t } from "../../i18n";
import { baseName } from "../../model/files";
import type { ImageRef, ImageState, StepDetail, ThreadItem } from "../../model/types";
import { WorkingMark } from "../Mark";
import { Icon } from "../Icon";
import { SendMark } from "./SendMark";
import { copyText } from "./copy-text";
import { canReadAloud, readAloud, reading, stopReading, voiceless } from "./read-aloud";
import { ChangesCard } from "./ChangesCard";
import { SentFilesCard } from "./SentFilesCard";
import { TaskCard } from "./TaskCard";
import { ErrorNote, RefusalNote } from "./FailureNote";
import { DiffView } from "./decision/DiffView";
import { Prose } from "./Prose";
import { StepDetails } from "./step-details";
import { AgentOpener, knownFromRow } from "./agent-opener";
import { secondClock } from "../clock";
import { photoKey, refKey, ThreadImages } from "./thread-images";
import { isLongOutput } from "./long-output";
import { FileOpener } from "./file-opener";
import { toolIcon } from "./tool-icons";
import { createOpen } from "./open-rows";
import { stepLabel } from "./tool-names";
import { AGENT_TOOLS, groupSteps, stepsId } from "../../model/step-groups";

/** Tools whose output is cut from the start, so the end (results, errors) stays. */
const TAIL_TOOLS = new Set(["Bash", "PowerShell"]);

/** A command's output opens at its end, as the terminal leaves it. */
function endAt(el: HTMLElement) {
  requestAnimationFrame(() => (el.scrollTop = el.scrollHeight));
}

/** One row of the thread, drawn the way Claude Code's transcript reads. */
export function ThreadRow(props: { item: ThreadItem; computer: string; isLive?: boolean }) {
  // Drawn by id: another row given this place starts over (a fetched output too) instead of
  // carrying this one's state; what the person opened is kept by id (open-rows.ts).
  return (
    <Show when={props.item.id} keyed>
      {(_id: string) => <ThreadRowBody item={props.item} computer={props.computer} isLive={props.isLive} />}
    </Show>
  );
}

function ThreadRowBody(props: { item: ThreadItem; computer: string; isLive?: boolean }) {
  return (
    <Switch>
      <Match when={props.item.kind === "user" && props.item}>
        {item => (
          <div class="row-user">
            <Show when={item().imageIds?.length || item().images?.length}>
              <div class="bubble-photos">
                <For each={item().imageIds}>{id => <SentPhoto id={id} />}</For>
                <For each={item().images}>{ref => <ComputerImage rowId={item().id} image={ref} />}</For>
              </div>
            </Show>
            <Show when={item().files?.length}>
              <ul class="bubble-files" aria-label={t("files.attached")}>
                <For each={item().files}>{path => <li><FileChip path={path} /></li>}</For>
              </ul>
            </Show>
            <Show when={item().text}>
              <div class="bubble" classList={{ command: item().isCommand }}>{item().text}</div>
            </Show>
            <SendMark item={item()} />
            {/* A command reads the same wherever it was typed. */}
            <Show when={item().from === "computer" && !item().isCommand}>
              <span class="row-from">{t("thread.fromComputer", { computer: props.computer })}</span>
            </Show>
          </div>
        )}
      </Match>
      <Match when={props.item.kind === "claude" && props.item}>
        {item => <Prose markdown={item().markdown} isLive={props.isLive} />}
      </Match>
      <Match when={props.item.kind === "thinking" && props.item}>{item => <Thinking id={item().id} text={item().text} />}</Match>
      {/* Files Claude sent the person: a card, not a tool row. */}
      <Match when={props.item.kind === "step" && props.item.sent}>{sent => <SentFilesCard sent={sent()} />}</Match>
      <Match when={props.item.kind === "step" && props.item}>
        {item => (
          <>
            <Step id={item().id} tool={item().tool} title={item().title} status={item().status} detail={item().detail} at={item().at}
              agentId={item().agentId} command={item().command} />
            <Show when={item().images?.length}>
              <div class="step-images">
                <For each={item().images}>{ref => <ComputerImage rowId={item().id} image={ref} />}</For>
              </div>
            </Show>
          </>
        )}
      </Match>
      <Match when={props.item.kind === "changes" && props.item}>{item => <ChangesCard item={item()} />}</Match>
      <Match when={props.item.kind === "tasks" && props.item}>{item => <TaskCard item={item()} />}</Match>
      <Match when={props.item.kind === "notice" && props.item}>
        {item => <p class="row-notice" classList={{ warn: item().tone === "warn" }}>{item().text}</p>}
      </Match>
      <Match when={props.item.kind === "note" && props.item}>{item => <Note item={item()} />}</Match>
      <Match when={props.item.kind === "fold" && props.item}>{item => <Fold item={item()} computer={props.computer} />}</Match>
      <Match when={props.item.kind === "steps" && props.item}>{item => <Steps item={item()} computer={props.computer} />}</Match>
      <Match when={props.item.kind === "turnEnd" && props.item}>{item => <TurnEnd item={item()} />}</Match>
    </Switch>
  );
}

/** A file a message carried: opened to preview and download where the computer can send it back. */
function FileChip(props: { path: string }) {
  const files = useContext(FileOpener);
  const content = () => (
    <>
      <Icon name="file" size={14} />
      <span>{baseName(props.path)}</span>
    </>
  );
  return (
    <Show when={files?.canOpen(props.path)} fallback={<span class="file-chip">{content()}</span>}>
      <button type="button" class="file-chip is-open" title={baseName(props.path)} onClick={() => files?.open(props.path)}>
        {content()}
        <Icon name="downloadSimple" size={13} class="file-chip-go" />
      </button>
    </Show>
  );
}

/**
 * A photo the phone sent: its thumbnail while this app still holds it (sent
 * from here since it opened), else a plain tile. Tapping opens the thread's viewer there.
 */
function SentPhoto(props: { id: string }) {
  const url = previewOf(props.id);
  const images = useContext(ThreadImages);
  return (
    <Show when={url} fallback={<span class="sent-photo is-plain" role="img" aria-label={t("thread.photo")}><Icon name="image" size={18} /></span>}>
      {src => (
        <button type="button" class="sent-photo" aria-label={t("thread.photo")} onClick={() => images?.open(photoKey(props.id))}>
          <img src={src()} alt="" loading="lazy" decoding="async" />
        </button>
      )}
    </Show>
  );
}

/** Thumbnails keep the image's shape between these widths, at one height. */
const THUMB_HEIGHT = 120;
const thumbWidth = (image: ImageRef) =>
  image.width && image.height ? Math.round(Math.min(220, Math.max(72, (THUMB_HEIGHT * image.width) / image.height))) : THUMB_HEIGHT;

/**
 * An image of the computer's: asked for once it scrolls near, or when tapped;
 * tapped once shown, it opens the thread's viewer there. A failed one asks again on tap.
 */
function ComputerImage(props: { rowId: string; image: ImageRef }) {
  const images = useContext(ThreadImages);
  const [state, setState] = createSignal<Accessor<ImageState>>();
  const load = () => images && setState(() => images.image(props.image));
  let tile: HTMLButtonElement | undefined;
  onMount(() => {
    if (!tile || typeof IntersectionObserver === "undefined") return load();
    const seen = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      seen.disconnect();
      load();
    }, { rootMargin: "200px" });
    seen.observe(tile);
    onCleanup(() => seen.disconnect());
  });
  const status = () => state()?.().status ?? "loading";
  const url = () => {
    const now = state()?.();
    return now?.status === "ready" ? now.url : undefined;
  };
  const tap = () => {
    if (status() === "failed" || !state()) load();
    else images?.open(refKey(props.rowId, props.image));
  };
  const label = () =>
    status() === "failed" ? t("thread.imageFailed") : status() === "too-large" ? t("thread.imageTooLarge") : t("thread.image");
  return (
    <button
      type="button"
      class="shot"
      classList={{ "is-waiting": !url() }}
      ref={tile}
      style={{ width: `${thumbWidth(props.image)}px` }}
      aria-label={label()}
      aria-busy={status() === "loading"}
      onClick={tap}
    >
      <Switch>
        <Match when={url()}>{src => <img src={src()} alt="" decoding="async" />}</Match>
        <Match when={status() === "failed"}>
          <Icon name="retry" size={16} />
          <span class="shot-note">{t("thread.imageRetry")}</span>
        </Match>
        <Match when={status() === "too-large"}>
          <Icon name="image" size={16} />
          <span class="shot-note">{t("thread.imageTooLargeShort")}</span>
        </Match>
        <Match when={true}>
          <WorkingMark />
        </Match>
      </Switch>
    </button>
  );
}

/**
 * Claude's thinking as Claude Desktop lists it among the steps: its words are the row's label, the first line
 * until opened. One with no words yet shows nothing: the thread's live line below already says Thinking.
 */
function Thinking(props: { id: string; text: string }) {
  const [open, setOpen] = createOpen(() => props.id);
  return (
    <Show when={props.text.trim()}>
      <ThinkingRow text={props.text} isOpen={open()} onToggle={() => setOpen(!open())} />
    </Show>
  );
}

/** A thinking row: its words wrapped across the thread, a long thought's first lines until opened, the whole once opened. */
export function ThinkingRow(props: { text: string; isOpen: boolean; onToggle: () => void; class?: string; children?: JSX.Element }) {
  return (
    <div class={["think", props.class, props.isOpen && "open"].filter(Boolean).join(" ")}>
      <button type="button" class="think-head" aria-expanded={props.isOpen} onClick={() => props.onToggle()}>
        <span class="think-text">{props.text.trim()}</span>
        <Icon name="caretRight" size={12} class="row-caret" />
      </button>
      {props.children}
    </div>
  );
}

/** "12s", "3m 05s": how long a running row has been at it, as Claude Code counts a running command. */
export function Elapsed(props: { since: number }) {
  // The screen's one clock: no timer per row, however many run.
  const now = secondClock();
  const text = () => {
    const seconds = Math.max(0, Math.floor((now() - props.since) / 1000));
    return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s`;
  };
  // Silent for screen readers: a count that changes every second is noise there.
  return <span class="step-time tabular" aria-hidden="true">{text()}</span>;
}

function Step(props: {
  id: string; tool: string; title: string; status: "running" | "done" | "failed"; detail?: string; at: number; agentId?: string;
  /** A command read by its description (a subagent's): its own line shows when the row opens. */
  command?: string;
}) {
  const fetchDetail = useContext(StepDetails);
  const agents = useContext(AgentOpener);
  // An Agent row opens its agent, from the id the row carries or the session's list of agents.
  const agentId = createMemo(() => (agents && AGENT_TOOLS.has(props.tool) ? props.agentId ?? agents.idFor(props.id) : undefined));
  // A background agent's call answered at once; the row works while its agent does.
  const status = createMemo(() => {
    const agent = agentId();
    return agent && agents?.status(agent) === "running" ? "running" : props.status;
  });
  const [open, setOpen] = createOpen(() => props.id);
  // Asked the first time the row opens, and again after an answer that never came.
  const [full, setFull] = createSignal<Accessor<StepDetail>>();
  const isFinished = () => props.status !== "running";
  const canOpen = () => Boolean(agentId()) || Boolean(props.detail) || Boolean(props.command) || (isFinished() && fetchDetail !== undefined);
  const ask = () => {
    if (fetchDetail) setFull(() => fetchDetail(props.id));
  };
  // Drawn again open (folded at turn end, read again): its detail is asked again.
  if (open() && isFinished()) ask();
  const toggle = () => {
    const agent = agentId();
    if (agent) return agents?.open(agent, knownFromRow(props.title, status(), props.at));
    const next = !open();
    setOpen(next);
    // Asked again after no answer, or an empty one (the computer may not have had it yet).
    const held = full()?.();
    const isEmpty = held?.status === "ready" && !held.text && !held.diff;
    if (next && isFinished() && (!held || held.status === "unavailable" || isEmpty)) ask();
  };
  const shown = () => (open() ? full()?.() : undefined);
  const label = () => stepLabel(props.title, props.tool);
  const ready = () => {
    const detail = shown();
    return detail?.status === "ready" && (detail.text || detail.diff) ? detail : undefined;
  };
  const note = () => {
    const detail = shown();
    if (detail?.status === "loading") return t("thread.step.loading");
    if (detail?.status === "ready" && !ready() && !props.detail && !props.command) return t("thread.step.nothing");
    if (ready()?.text && ready()?.truncated) return t(TAIL_TOOLS.has(props.tool) ? "thread.step.cutEnd" : "thread.step.cutStart");
    return undefined;
  };
  return (
    <div class={`step ${status()}`} classList={{ open: open() }}>
      <button class="step-head" disabled={!canOpen()} aria-expanded={canOpen() && !agentId() ? open() : undefined}
        aria-haspopup={agentId() ? "dialog" : undefined} onClick={toggle}>
        <Icon name={toolIcon(props.tool)} size={15} class="step-tool" />
        <span class="step-title">
          {label().title}
          <Show when={label().server}>{server => <span class="row-tag">{server()}</span>}</Show>
        </span>
        <span class="step-status">
          <Switch>
            <Match when={status() === "running"}>
              <Elapsed since={props.at} />
              <span role="img" aria-label={t("thread.step.running")}><WorkingMark /></span>
            </Match>
            <Match when={status() === "failed"}>
              <Icon name="x" size={14} label={t("thread.step.failed")} />
            </Match>
            <Match when={status() === "done"}>
              <Icon name="check" size={14} />
            </Match>
          </Switch>
        </span>
      </button>
      <Show when={props.detail || open()}>
        <div class="step-result" aria-busy={shown()?.status === "loading"}>
          <span class="step-elbow" aria-hidden="true">⎿</span>
          <div class="step-body">
            <Show when={open() && props.command}>{command => <pre class="step-command">$ {command()}</pre>}</Show>
            <Switch fallback={<Show when={props.detail}><pre>{props.detail}</pre></Show>}>
              <Match when={ready()?.diff}>{diff => <DiffView diff={diff()} />}</Match>
              <Match when={ready()?.text}>
                {text => (
                  <pre class="step-output" tabindex="0" ref={el => TAIL_TOOLS.has(props.tool) && endAt(el)}>
                    {text()}
                  </pre>
                )}
              </Match>
            </Switch>
            <Show when={note()}>{text => <p class="step-note">{text()}</p>}</Show>
            <Show when={shown()?.status === "unavailable"}>
              <p class="step-note">
                {t("thread.step.unavailable")}{" "}
                <button class="step-retry" onClick={ask}>{t("thread.step.retry")}</button>
              </p>
            </Show>
          </div>
        </div>
      </Show>
    </div>
  );
}

type StepsItem = Extract<ThreadItem, { kind: "steps" }>;

/**
 * A run of tool rows in one line, as Claude Desktop folds a turn's steps: how many, and the one running (else the
 * last) with its time, opened in place to every step. A run of one step is drawn as that step. Its height stays one
 * line as steps join it, so a run that grows under the reader moves nothing.
 */
function Steps(props: { item: StepsItem; computer: string }) {
  // Opened, or holding a step the person opened before the run had more than it.
  const [open, setOpen] = createOpen(() => props.item.id, rows => props.item.items.some(step => rows.isOpen(step.id)));
  const now = createMemo(() => [...props.item.items].reverse().find(step => step.status === "running") ?? props.item.items.at(-1)!);
  const status = () => (now().status === "running" ? "running" : props.item.items.some(step => step.status === "failed") ? "failed" : "done");
  return (
    <Show when={props.item.items.length > 1} fallback={<ThreadRow item={props.item.items[0]!} computer={props.computer} />}>
      <div class={`steps ${status()}`} classList={{ open: open() }}>
        <button type="button" class="steps-head" aria-expanded={open()} onClick={() => setOpen(!open())}>
          <Icon name={toolIcon(now().tool)} size={15} class="step-tool" />
          <span class="steps-count">{t("thread.workSteps", { count: props.item.items.length })}</span>
          <span class="steps-now">{stepLabel(now().title, now().tool).title}</span>
          <span class="step-status">
            <Switch>
              <Match when={status() === "running"}>
                <Elapsed since={now().at} />
                <span role="img" aria-label={t("thread.step.running")}><WorkingMark /></span>
              </Match>
              <Match when={status() === "failed"}>
                <Icon name="x" size={14} label={t("thread.step.failed")} />
              </Match>
              <Match when={status() === "done"}>
                <Icon name="check" size={14} />
              </Match>
            </Switch>
          </span>
          <Icon name="caretRight" size={12} class="row-caret" />
        </button>
        <Show when={open()}>
          <div class="steps-body">
            <For each={props.item.items}>{step => <ThreadRow item={step} computer={props.computer} />}</For>
          </div>
        </Show>
      </div>
    </Show>
  );
}

type NoteItem = Extract<ThreadItem, { kind: "note" }>;
type FoldItem = Extract<ThreadItem, { kind: "fold" }>;
type TurnEndItem = Extract<ThreadItem, { kind: "turnEnd" }>;

/** A line Claude Code shows between the person's words and Claude's, drawn as Claude Code draws it. */
function Note(props: { item: NoteItem }) {
  return (
    <Switch>
      <Match when={props.item.note === "interrupted"}>
        <p class="row-system">
          <Icon name="stopCircle" size={14} />
          {t("thread.interrupted")}
        </p>
      </Match>
      <Match when={props.item.note === "command"}>
        <div class="row-user">
          <div class="bubble command">{props.item.text}</div>
        </div>
      </Match>
      <Match when={props.item.note === "output"}>
        <Output text={props.item.text} />
      </Match>
      <Match when={props.item.note === "message"}>
        <Message from={props.item.from} text={props.item.text} />
      </Match>
      <Match when={props.item.note === "notice"}>
        <p class="row-system">
          <Show when={props.item.from}>{from => <span class="row-tag">{from()}</span>}</Show>
          <span class="row-system-text">{props.item.text}</span>
        </p>
      </Match>
      <Match when={props.item.note === "agent"}>
        <AgentNote item={props.item} />
      </Match>
      <Match when={props.item.note === "task"}>
        <TaskNote item={props.item} />
      </Match>
      <Match when={props.item.note === "error"}>
        <ErrorNote item={props.item} />
      </Match>
      <Match when={props.item.note === "refusal"}>
        <RefusalNote item={props.item} />
      </Match>
      <Match when={props.item.note === "compacted"}>
        {/* Its lines are drawn, not a separator role, which would hide its words from screen readers. */}
        <p class="row-divider">
          <span>
            <Icon name="arrowsInLine" size={13} />
            {t("thread.compacted")}
          </span>
        </p>
      </Match>
    </Switch>
  );
}

/** A background agent that ended, as the terminal's notification says it: a quiet line that opens the agent. */
function AgentNote(props: { item: NoteItem }) {
  const agents = useContext(AgentOpener);
  const text = () => t(props.item.status === "failed" ? "agents.failedNote" : props.item.status === "stopped" ? "agents.stoppedNote"
    : "agents.finishedNote", { name: props.item.text });
  const line = () => (
    <>
      <Icon name="robot" size={14} />
      <span class="row-system-text">
        {text()}
        <Show when={props.item.detail}>{detail => <span class="row-agent-detail">{detail()}</span>}</Show>
      </span>
    </>
  );
  return (
    <Show when={agents && props.item.agentId} fallback={<p class="row-system">{line()}</p>}>
      {agentId => (
        <button type="button" class="row-system row-agent" aria-haspopup="dialog" onClick={() => agents?.open(agentId(), { description: props.item.text, ...(props.item.status && { status: props.item.status }) })}>
          {line()}
          <Icon name="caretRight" size={12} class="row-caret" />
        </button>
      )}
    </Show>
  );
}

/**
 * Claude Code's notice that a background command, agent or monitor ended, which it puts in the
 * conversation for the model: one quiet line with its summary, its result opened on a tap.
 */
function TaskNote(props: { item: NoteItem }) {
  const [open, setOpen] = createOpen(() => props.item.id);
  const icon = () => (props.item.status === "failed" ? "warningCircle" : "terminal");
  return (
    <Show
      when={props.item.detail}
      fallback={
        <p class="row-system row-task">
          <Icon name={icon()} size={14} />
          <span class="row-system-text">{props.item.text}</span>
        </p>
      }
    >
      {detail => (
        <div class="row-task-wrap">
          <button type="button" class="row-system row-task" aria-expanded={open()} onClick={() => setOpen(!open())}>
            <Icon name={icon()} size={14} />
            <span class="row-system-text">{props.item.text}</span>
            <Icon name="caretRight" size={12} class="row-caret" />
          </button>
          <Show when={open()}>
            <p class="row-output row-task-detail">{detail()}</p>
          </Show>
        </div>
      )}
    </Show>
  );
}

/** A command's own output, muted under it; a long one shows its first lines until tapped. */
function Output(props: { text: string }) {
  const [open, setOpen] = createSignal(false);
  return (
    <Show when={isLongOutput(props.text)} fallback={<p class="row-output">{props.text}</p>}>
      <button type="button" class="row-output is-long" classList={{ open: open() }} aria-expanded={open()} onClick={() => setOpen(v => !v)}>
        {props.text}
      </button>
    </Show>
  );
}

/** Another session's message: who sent it, opened to its words on a tap. */
function Message(props: { from?: string; text: string }) {
  const [open, setOpen] = createSignal(false);
  return (
    <div class="row-message" classList={{ open: open() }}>
      <button type="button" class="row-message-head" aria-expanded={open()} onClick={() => setOpen(v => !v)}>
        <Icon name="chatDots" size={14} />
        <span>{props.from ? t("thread.messageFrom", { name: props.from }) : t("thread.messageFromSession")}</span>
        <Icon name="caretRight" size={12} class="row-caret" />
      </button>
      <Show when={open()}>
        <p class="row-message-body">{props.text}</p>
      </Show>
    </div>
  );
}

/** A finished turn's work in one line, as Codex folds it: "Worked for 3m 46s ›", opened in place. */
function Fold(props: { item: FoldItem; computer: string }) {
  // Opened, or holding a row the person opened while the turn was under way.
  const [open, setOpen] = createOpen(() => props.item.id,
    rows => props.item.items.some(item => rows.isOpen(item.id) || rows.isOpen(stepsId(item.id))));
  const runs = new Map<string, ThreadItem>();
  const body = createMemo(() => groupSteps(props.item.items, runs));
  const label = () => {
    const { seconds, steps } = props.item;
    if (seconds !== undefined) return t("thread.workedFor", { time: duration(seconds) });
    if (steps > 1) return t("thread.workSteps", { count: steps });
    return steps === 1 ? t("thread.workStep") : t("thread.thinking");
  };
  return (
    <div class="fold" classList={{ open: open() }}>
      <button type="button" class="fold-head" aria-expanded={open()} onClick={() => setOpen(!open())}>
        <span>{label()}</span>
        <Icon name="caretRight" size={12} class="row-caret" />
      </button>
      <Show when={open()}>
        <div class="fold-body">
          <For each={body()}>{item => <ThreadRow item={item} computer={props.computer} />}</For>
        </div>
      </Show>
    </div>
  );
}

/** After a turn's last words: copy them, hear them, and the time they came when this phone saw it. */
function TurnEnd(props: { item: TurnEndItem }) {
  const [isCopied, setCopied] = createSignal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));
  const isReading = () => reading() === props.item.id;
  const copy = () => {
    void copyText(props.item.text).then(isDone => {
      if (!isDone) return;
      setCopied(true);
      clearTimeout(timer);
      timer = setTimeout(() => setCopied(false), 1600);
    });
  };
  return (
    <div class="turn-end">
      <button type="button" class="turn-copy" aria-label={isCopied() ? t("thread.copied") : t("thread.copy")} onClick={copy}>
        <Icon name={isCopied() ? "check" : "copy"} size={15} />
      </button>
      <Show when={canReadAloud()}>
        <button
          type="button" class="turn-copy" classList={{ on: isReading() }} aria-label={isReading() ? t("thread.stopReading") : t("thread.readAloud")}
          onClick={() => isReading() ? stopReading() : readAloud(props.item.id, props.item.text)}
        >
          <Icon name={isReading() ? "stopCircle" : "speakerHigh"} size={15} />
        </button>
      </Show>
      <Show when={voiceless() === props.item.id}>
        <span class="turn-time" role="status">{t("thread.noVoice")}</span>
      </Show>
      <Show when={props.item.isTimed}>
        <span class="turn-time tabular">{clockTime(props.item.at)}</span>
      </Show>
    </div>
  );
}
