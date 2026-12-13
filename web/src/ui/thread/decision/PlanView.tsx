import { Show, createSignal } from "solid-js";

import { t } from "../../../i18n";
import { Prose } from "../Prose";

/** Plans longer than this open folded, so the choices stay in reach. */
const FOLDED_LINES = 12;
const FOLDED_CHARS = 700;

/** The plan Claude wants to carry out, in the reading face, folded when long. */
export function PlanView(props: { markdown: string }) {
  const [isOpen, setOpen] = createSignal(false);
  const isLong = () => props.markdown.split("\n").length > FOLDED_LINES || props.markdown.length > FOLDED_CHARS;
  return (
    <Show when={props.markdown.trim()} fallback={<p class="diff-empty">{t("decision.planOnComputer")}</p>}>
      <div class="plan" classList={{ folded: isLong() && !isOpen() }}>
        <div class="plan-body">
          <Prose markdown={props.markdown} />
        </div>
        <Show when={isLong()}>
          <button class="diff-more" aria-expanded={isOpen()} onClick={() => setOpen(open => !open)}>
            {isOpen() ? t("decision.planLess") : t("decision.planMore")}
          </button>
        </Show>
      </div>
    </Show>
  );
}
