import { For, Show, createSignal } from "solid-js";

import { t } from "../../../i18n";
import type { Choice, DecisionAnswer, Question, QuestionAnswer } from "../../../model/types";
import { moveRadio } from "../../radio-keys";
import { Icon } from "../../Icon";
import { TellForm, focusWhenShown } from "./Choices";

type Draft = QuestionAnswer & { isOther: boolean };

/**
 * AskUserQuestion as Claude Code's dialog asks it: one question at a time with
 * its header chip, options as large rows (several may be picked when the
 * question allows), Other for a typed answer. Nothing is sent until the last
 * question's Send, so a stray tap never answers for the person.
 */
export function QuestionForm(props: {
  decisionId: string;
  questions: Question[];
  choices: Choice[];
  onAnswer: (answer: DecisionAnswer) => void;
}) {
  const [index, setIndex] = createSignal(0);
  const [focused, setFocused] = createSignal<string>();
  const [drafts, setDrafts] = createSignal<Draft[]>(props.questions.map(() => ({ labels: [], isOther: false })));
  const [declining, setDeclining] = createSignal(false);
  let progress: HTMLDivElement | undefined;
  let prompt: HTMLParagraphElement | undefined;
  const question = () => props.questions[index()]!;
  const draft = () => drafts()[index()]!;
  const isLast = () => index() === props.questions.length - 1;
  const decline = () => props.choices.find(c => c.asksForText);
  const preview = () => {
    const label = focused() ?? (draft().isOther ? "" : draft().labels.at(-1) ?? question().options[0]?.label);
    return question().options.find(o => o.label === label)?.preview;
  };
  const go = (i: number) => {
    setFocused(undefined);
    setIndex(i);
    prompt?.focus({ preventScroll: true });
    progress?.scrollIntoView({ block: "nearest" });
  };

  const change = (next: Partial<Draft>) => setDrafts(list => list.map((d, i) => (i === index() ? { ...d, ...next } : d)));
  const isAnswered = (d: Draft) => d.labels.length > 0 || Boolean(d.isOther && d.text?.trim());

  const pick = (label: string) => {
    setFocused(label);
    if (!question().multiSelect) {
      change({ labels: [label], isOther: false, text: undefined });
      return;
    }
    const labels = draft().labels;
    change({ labels: labels.includes(label) ? labels.filter(l => l !== label) : [...labels, label] });
  };
  const tabStop = () => draft().isOther ? question().options.length
    : Math.max(0, question().options.findIndex(option => draft().labels.includes(option.label)));
  let other: HTMLButtonElement | undefined;
  let focusOtherInput = false;
  const pickOther = (focusInput: boolean) => {
    focusOtherInput = focusInput;
    setFocused("");
    if (question().multiSelect) change({ isOther: !draft().isOther });
    else change({ labels: [], isOther: true });
  };

  const advance = () => {
    if (!isAnswered(draft())) return;
    if (!isLast()) {
      go(index() + 1);
      return;
    }
    props.onAnswer({
      decisionId: props.decisionId,
      choiceIds: ["answer"],
      answers: drafts().map(d => {
        const text = d.isOther ? d.text?.trim() : undefined;
        const notes = d.notes?.trim();
        return { labels: d.labels, ...(text && { text }), ...(notes && { notes }) };
      }),
    });
  };

  return (
    <div class="question">
      <div class="q-top" ref={progress}>
        <span class="q-chip">{question().header || t("decision.question")}</span>
        <Show when={props.questions.length > 1}>
          <span class="q-step tabular">{t("decision.questionStep", { index: index() + 1, total: props.questions.length })}</span>
        </Show>
      </div>
      <p class="q-text" ref={prompt} tabIndex={-1}>{question().text}</p>
      <Show when={question().multiSelect}>
        <p class="q-hint">{t("decision.pickAny")}</p>
      </Show>

      <div class="q-options" role={question().multiSelect ? "group" : "radiogroup"} aria-label={question().text}
        onKeyDown={event => {
          if (question().multiSelect) return;
          // Enter on an answer takes it: the desktop hint's "press a number, then Enter".
          const radio = (event.target as HTMLElement).closest<HTMLButtonElement>('button[role="radio"]');
          if (event.key === "Enter" && !event.isComposing && radio && radio !== other) {
            event.preventDefault();
            pick(radio.value);
            advance();
            return;
          }
          const next = moveRadio(event);
          if (!next) return;
          if (next === other) pickOther(false);
          else pick(next.value);
        }}>
        <For each={question().options}>
          {(option, i) => (
            <button
              class="q-opt"
              role={question().multiSelect ? "checkbox" : "radio"}
              value={option.label}
              tabIndex={question().multiSelect || tabStop() === i() ? 0 : -1}
              aria-checked={draft().labels.includes(option.label)}
              onFocus={() => setFocused(option.label)}
              onClick={() => pick(option.label)}
            >
              <span class="q-mark" classList={{ square: question().multiSelect }} aria-hidden="true">
                <Icon name="check" size={12} />
              </span>
              <span class="q-label">
                <b>{option.label}</b>
                <Show when={option.description}>
                  <span>{option.description}</span>
                </Show>
              </span>
            </button>
          )}
        </For>
        <button ref={other} class="q-opt" role={question().multiSelect ? "checkbox" : "radio"} aria-checked={draft().isOther}
          tabIndex={question().multiSelect || tabStop() === question().options.length ? 0 : -1}
          onFocus={() => setFocused("")} onClick={() => pickOther(true)}>
          <span class="q-mark" classList={{ square: question().multiSelect }} aria-hidden="true">
            <Icon name="check" size={12} />
          </span>
          <span class="q-label">
            <b>{t("decision.other")}</b>
          </span>
        </button>
        <Show when={draft().isOther}>
          <input
            class="q-other"
            ref={el => { if (focusOtherInput) focusWhenShown(el); }}
            value={draft().text ?? ""}
            onInput={e => change({ text: e.currentTarget.value })}
            onKeyDown={e => e.key === "Enter" && !e.isComposing && advance()}
            placeholder={t("decision.otherPlaceholder")}
            aria-label={t("decision.otherPlaceholder")}
          />
        </Show>
      </div>

      <Show when={preview()}>{text => <pre class="q-preview">{text()}</pre>}</Show>
      <Show when={question().acceptsNotes}>
        <textarea class="q-notes" rows={2} maxLength={2000} value={draft().notes ?? ""}
          onInput={e => change({ notes: e.currentTarget.value })}
          aria-label={t("decision.questionNote")} placeholder={t("decision.questionNote")} />
      </Show>

      <div class="q-actions">
        <Show when={index() > 0}>
          <button class="q-back" aria-label={t("decision.back")} onClick={() => go(index() - 1)}>
            <Icon name="caretLeft" size={16} />
          </button>
        </Show>
        <button class="q-send" disabled={!isAnswered(draft())} onClick={advance}>
          <Icon name={isLast() ? "arrowUp" : "arrowRight"} size={16} />
          {isLast() ? t("decision.submit") : t("decision.next")}
        </button>
      </div>

      <Show when={decline()}>
        {choice => (
          <>
            <button class="q-decline" aria-expanded={declining()} onClick={() => setDeclining(d => !d)}>
              {choice().label}
            </button>
            <Show when={declining()}>
              <TellForm isOptional onSend={text => props.onAnswer({ decisionId: props.decisionId, choiceIds: [choice().id], ...(text && { text }) })} />
            </Show>
          </>
        )}
      </Show>
    </div>
  );
}
