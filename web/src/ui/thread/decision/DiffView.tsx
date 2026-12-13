import { For, Match, Show, Switch, createMemo, createSignal } from "solid-js";

import { t } from "../../../i18n";
import type { MessageKey } from "../../../i18n/en";
import type { Diff, DiffLine } from "../../../model/types";

/** Lines shown before "Show all" (ux.md: the first 40, expandable). */
const FOLDED_LINES = 40;
const SIGN: Record<DiffLine["type"], string> = { add: "+", del: "−", ctx: "", gap: "" };
/** Read aloud before a changed line, where sighted people see the sign and colour. */
const SPOKEN: Partial<Record<DiffLine["type"], MessageKey>> = { add: "decision.lineAdded", del: "decision.lineRemoved" };

/**
 * An edit as Claude Code draws it: line numbers, a sign column, removed lines
 * on red, added on green, a dotted gap where unchanged lines are left out.
 */
export function DiffView(props: { diff: Diff; isUnfolded?: boolean; query?: string }) {
  // Read once: a diff opened whole stays whole.
  const [isOpen, setOpen] = createSignal(props.isUnfolded === true);
  const lines = createMemo(() => (isOpen() ? props.diff.lines : props.diff.lines.slice(0, FOLDED_LINES)));
  const folded = () => props.diff.lines.length - FOLDED_LINES;
  const numbered = () => props.diff.lines.some(l => l.line !== undefined);
  const needle = () => props.query?.trim().toLowerCase() ?? "";
  const isHit = (line: DiffLine) => needle() !== "" && line.text.toLowerCase().includes(needle());

  return (
    <div class="diff-wrap">
      <Show when={props.diff.lines.length} fallback={<p class="diff-empty">{t("decision.emptyFile")}</p>}>
        <div class="diff" classList={{ open: isOpen(), numbered: numbered(), searching: needle() !== "" }} tabindex="0" aria-label={t("decision.diffLabel")}>
          <For each={lines()}>
            {line => (
              <Switch>
                <Match when={line.type === "gap"}>
                  <div class="dl gap" aria-label={t("decision.lineGap")}>
                    <span aria-hidden="true">⋯</span>
                  </div>
                </Match>
                <Match when={line.type !== "gap"}>
                  <div class={`dl ${line.type}`} classList={{ hit: isHit(line) }}>
                    <Show when={numbered()}>
                      <span class="dl-n tabular" aria-hidden="true">{line.line ?? ""}</span>
                    </Show>
                    <span class="dl-s" aria-hidden="true">{SIGN[line.type]}</span>
                    <span class="dl-t">
                      <Show when={SPOKEN[line.type]}>{key => <span class="visually-hidden">{t(key())} </span>}</Show>
                      {line.text}
                    </span>
                  </div>
                </Match>
              </Switch>
            )}
          </For>
        </div>
      </Show>
      <Show when={!isOpen() && folded() > 0}>
        <button class="diff-more" onClick={() => setOpen(true)}>
          {t("decision.showAllLines", { count: props.diff.lines.length })}
        </button>
      </Show>
      <Show when={props.diff.truncated && (isOpen() || folded() <= 0)}>
        <p class="diff-note">{t("decision.diffRest")}</p>
      </Show>
    </div>
  );
}
