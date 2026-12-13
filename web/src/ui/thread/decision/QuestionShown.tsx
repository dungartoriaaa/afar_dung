import { For, Show } from "solid-js";

import { t } from "../../../i18n";
import type { Question } from "../../../model/types";
import { Icon } from "../../Icon";

/**
 * A question only the computer may answer (turning a setting on, moving to a
 * relay a project named): the question and its options as the computer's
 * dialog numbers them, to read, with where to answer it. Nothing here sends.
 */
export function QuestionShown(props: { questions: Question[]; computer: string }) {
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
        {t("decision.answerOnComputer", { computer: props.computer })}
      </p>
    </div>
  );
}
