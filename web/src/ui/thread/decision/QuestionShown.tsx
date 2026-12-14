import { For, Show } from "solid-js";

import { buzz } from "../../../app/haptics";
import { t } from "../../../i18n";
import type { Choice, DecisionAnswer, Question } from "../../../model/types";
import { Icon } from "../../Icon";

/** The one choice a computer offers on a question only it answers: Cancel, which changes nothing there. */
const DECLINE = "decline";

/**
 * A question only the computer may answer (turning a setting on, moving to a
 * relay a project named): the question and its options as the computer's
 * dialog numbers them, to read, with where to answer it. The one thing it
 * sends is Cancel, where the computer offers it: cancelling changes nothing.
 */
export function QuestionShown(props: {
  decisionId: string; questions: Question[]; choices: Choice[]; computer: string; onAnswer: (a: DecisionAnswer) => void;
}) {
  const canCancel = () => props.choices.some(choice => choice.id === DECLINE);
  const cancel = () => {
    buzz();
    props.onAnswer({ decisionId: props.decisionId, choiceIds: [DECLINE] });
  };
  return (
    <div class="question shown">
      <For each={props.questions}>
        {question => (
          <>
            <div class="q-top">
              <span class="q-chip">{question.header || t("decision.question")}</span>
            </div>
            <p class="q-text">{question.text}</p>
            <ol class="q-options" aria-label={question.text}>
              <For each={question.options}>
                {(option, i) => (
                  <li class="q-opt">
                    <span class="choice-n tabular" aria-hidden="true">{i() + 1}</span>
                    <span class="q-label">
                      <b>{option.label}</b>
                      <Show when={option.description}>
                        <span>{option.description}</span>
                      </Show>
                      <Show when={option.preview}>{text => <code class="q-preview">{text()}</code>}</Show>
                    </span>
                  </li>
                )}
              </For>
            </ol>
          </>
        )}
      </For>
      <p class="q-elsewhere" role="note">
        <Icon name="laptop" size={15} />
        {t(canCancel() ? "decision.answerOnComputerOrCancel" : "decision.answerOnComputer", { computer: props.computer })}
      </p>
      <Show when={canCancel()}>
        <button class="q-cancel" onClick={cancel}>{t("decision.cancelQuestion")}</button>
      </Show>
    </div>
  );
}
