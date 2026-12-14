import { For, Match, Show, Switch, createSignal, onCleanup } from "solid-js";

import { clockTime, t } from "../../i18n";
import type { ChromeProfileOption, Decision, DecisionAnswer } from "../../model/types";
import { Icon } from "../Icon";
import { Choices } from "./decision/Choices";
import { DiffView } from "./decision/DiffView";
import { PlanView } from "./decision/PlanView";
import { QuestionForm } from "./decision/QuestionForm";
import { QuestionShown } from "./decision/QuestionShown";

type Of<K extends Decision["kind"]> = Extract<Decision, { kind: K }>;

/** "/home/me/code/shop-api/src/cart.ts" reads "src/cart.ts", with the whole path for screen readers. */
function shortPath(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts.length > 2 ? `…/${parts.slice(-2).join("/")}` : path;
}

/**
 * The edited file, short by default. A tap shows the whole path, wrapped, so two
 * files with one name in different folders can be told apart before deciding.
 */
function FilePath(props: { path: string }) {
  const [isFull, setFull] = createSignal(false);
  const short = () => shortPath(props.path);
  return (
    <Show when={short() !== props.path} fallback={<span class="dock-file-path">{props.path}</span>}>
      <button
        type="button"
        class="dock-file-path"
        classList={{ "is-full": isFull() }}
        aria-expanded={isFull()}
        onClick={() => setFull(full => !full)}
      >
        <span class="visually-hidden">{props.path}</span>
        <span aria-hidden="true">{isFull() ? props.path : short()}</span>
      </button>
    </Show>
  );
}

/** ux.md Flow 3: past this a decision still answers, marked with when it was asked. */
const STALE_MS = 15 * 60_000;

/** "Waiting since 14:05" once a decision is a quarter of an hour old; nothing before. */
function WaitingSince(props: { askedAt: number }) {
  const [now, setNow] = createSignal(Date.now());
  const timer = setInterval(() => setNow(Date.now()), 30_000);
  onCleanup(() => clearInterval(timer));
  return (
    <Show when={now() - props.askedAt >= STALE_MS}>
      <p class="dock-since">{t("decision.waitingSince", { time: clockTime(props.askedAt) })}</p>
    </Show>
  );
}

/**
 * The decision Claude is waiting on, docked above the composer. Each new
 * decision starts fresh (keyed by id), so a half-typed answer never carries
 * over to the next one.
 */
export function DecisionDock(props: {
  decision: Decision;
  /** The computer's name, where a question only the computer answers is answered. */
  computer: string;
  onAnswer: (answer: DecisionAnswer) => void;
  onProfile: (profile: ChromeProfileOption) => void;
}) {
  return (
    <section class="dock" aria-live="assertive">
      <Show when={props.decision.askedAt}>{askedAt => <WaitingSince askedAt={askedAt()} />}</Show>
      <Show when={props.decision} keyed>
        {decision => (
          <Switch>
            <Match when={decision.kind === "command" && (decision as Of<"command">)}>
              {d => (
                <>
                  <header class="dock-head">
                    <Icon name="terminal" size={15} />
                    <b>{t("decision.command")}</b>
                  </header>
                  <pre class="dock-command">{d().command}</pre>
                  <p class="dock-cwd">{t("decision.in", { cwd: d().cwd })}</p>
                  <Choices decisionId={d().id} choices={d().choices} onAnswer={props.onAnswer} />
                </>
              )}
            </Match>
            <Match when={decision.kind === "edit" && (decision as Of<"edit">)}>
              {d => (
                <>
                  <header class="dock-head">
                    <Icon name="pencil" size={15} />
                    <b>{t("decision.edit")}</b>
                    <Show
                      when={!d().diff.unknownBefore}
                      fallback={<span class="dock-count tabular"><span class="plus">+{d().diff.added}</span></span>}
                    >
                      <span class="dock-count tabular" aria-label={t("decision.counts", { added: d().diff.added, removed: d().diff.removed })}>
                        <span class="plus">+{d().diff.added}</span> <span class="minus">−{d().diff.removed}</span>
                      </span>
                    </Show>
                  </header>
                  <p class="dock-file" title={d().file}>
                    <FilePath path={d().file} />
                    <Show when={d().diff.isNew}>
                      <span class="dock-tag">{t("decision.newFile")}</span>
                    </Show>
                    <Show when={d().diff.unknownBefore}>
                      {unknown => <span class="dock-tag">{t(unknown() === "too-large" ? "decision.replacesLarge" : "decision.replacesUnread")}</span>}
                    </Show>
                  </p>
                  <DiffView diff={d().diff} />
                  <Choices decisionId={d().id} choices={d().choices} onAnswer={props.onAnswer} />
                </>
              )}
            </Match>
            <Match when={decision.kind === "plan" && (decision as Of<"plan">)}>
              {d => (
                <>
                  <header class="dock-head">
                    <Icon name="listChecks" size={15} />
                    <b>{t("decision.plan")}</b>
                  </header>
                  <PlanView markdown={d().markdown} />
                  <Choices decisionId={d().id} choices={d().choices} onAnswer={props.onAnswer} />
                </>
              )}
            </Match>
            <Match when={decision.kind === "question" && (decision as Of<"question">)}>
              {d => (
                <>
                  <header class="dock-head">
                    <Icon name="chatDots" size={15} />
                    <b>{t("decision.question")}</b>
                  </header>
                  <Show
                    when={d().isComputerOnly}
                    fallback={<QuestionForm decisionId={d().id} questions={d().questions} choices={d().choices} onAnswer={props.onAnswer} />}
                  >
                    <QuestionShown decisionId={d().id} questions={d().questions} choices={d().choices} computer={props.computer}
                      onAnswer={props.onAnswer} />
                  </Show>
                </>
              )}
            </Match>
            <Match when={decision.kind === "chrome-profile" && (decision as Of<"chrome-profile">)}>
              {d => (
                <>
                  <header class="dock-head">
                    <Icon name="chrome" size={15} />
                    <b>{t("decision.chromeProfile")}</b>
                  </header>
                  <div class="profiles">
                    <For each={d().profiles}>
                      {profile => (
                        <button class="profile" onClick={() => props.onProfile(profile)}>
                          <span class="avatar" style={{ "--tint": profile.color }}>{profile.name.slice(0, 1)}</span>
                          <span class="profile-text">
                            <b>{profile.name}</b>
                            <span>{profile.email ?? ""}</span>
                          </span>
                          <Show when={profile.running}>
                            <span class="profile-running">
                              <i class="live-dot" aria-hidden="true" />
                              {t("decision.chromeOpen")}
                            </span>
                          </Show>
                        </button>
                      )}
                    </For>
                  </div>
                </>
              )}
            </Match>
            <Match when={decision.kind === "browser" && (decision as Of<"browser">)}>
              {d => (
                <>
                  <header class="dock-head">
                    <Icon name="chrome" size={15} />
                    <b>{t("decision.browser", { action: d().action, domain: d().domain })}</b>
                  </header>
                  <p class="dock-cwd">{d().pageTitle}</p>
                  <Choices decisionId={d().id} choices={d().choices} onAnswer={props.onAnswer} />
                </>
              )}
            </Match>
            <Match when={decision.kind === "tool" && (decision as Of<"tool">)}>
              {d => (
                <>
                  <header class="dock-head">
                    <Icon name="key" size={15} />
                    <b>{t("decision.tool", { tool: d().tool })}</b>
                  </header>
                  <Show when={d().summary}>
                    {summary => <pre class="dock-command">{summary()}</pre>}
                  </Show>
                  <Choices decisionId={d().id} choices={d().choices} onAnswer={props.onAnswer} />
                </>
              )}
            </Match>
          </Switch>
        )}
      </Show>
      <Show when={props.decision.kind === "plan" || (props.decision.kind === "command" && props.decision.tool === "Bash")}>
        <p class="dock-hint">{t("decision.otherChoices", { computer: props.computer })}</p>
      </Show>
    </section>
  );
}
