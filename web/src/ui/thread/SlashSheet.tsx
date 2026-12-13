import { For, Show, createEffect, createMemo, createSignal } from "solid-js";

import { t } from "../../i18n";
import type { SlashCommand } from "../../model/types";
import { Icon } from "../Icon";
import { Sheet } from "../Sheet";

/**
 * The slash commands this computer lets the phone run, in Claude Code's order,
 * filtered as the person types. Picking one puts `/name ` in the composer, as
 * the terminal's typeahead does.
 *
 * It opens at once with the commands last listed (`known`), or a skeleton, and
 * takes the computer's answer when it comes. Never a resource: one read under
 * the app's Suspense would blank the whole page until the computer answered.
 */
export function SlashSheet(props: {
  isOpen: boolean;
  load: () => Promise<SlashCommand[]>;
  known?: () => SlashCommand[] | undefined;
  onClose: () => void;
  onPick: (name: string) => void;
}) {
  const [query, setQuery] = createSignal("");
  const [list, setList] = createSignal<SlashCommand[]>();
  const [isLoading, setLoading] = createSignal(false);
  /** Counts openings, so an answer to an earlier one is not taken. */
  let asked = 0;
  createEffect(() => {
    if (!props.isOpen) return;
    const ask = ++asked;
    setList(props.known?.());
    setLoading(true);
    void props.load().then(fresh => {
      if (ask !== asked) return;
      // No answer in time comes back empty: the commands known stay.
      if (fresh.length || !list()?.length) setList(fresh);
      setLoading(false);
    });
  });
  const shown = createMemo(() => {
    const q = query().trim().replace(/^\//, "").toLowerCase();
    return (list() ?? []).filter(c => !q || c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q));
  });

  return (
    <Sheet isOpen={props.isOpen} label={t("slash.title")} onClose={props.onClose}>
      <label class="slash-filter">
        <Icon name="magnifier" size={16} />
        <input
          type="search"
          value={query()}
          placeholder={t("slash.filter")}
          aria-label={t("slash.filter")}
          onInput={e => setQuery(e.currentTarget.value)}
        />
      </label>
      <Show
        when={list()?.length || !isLoading()}
        fallback={
          <div class="thread-skel" aria-hidden="true">
            <span class="skel" />
            <span class="skel" />
            <span class="skel short" />
          </div>
        }
      >
        <Show when={shown().length} fallback={<p class="slash-empty">{(list() ?? []).length ? t("slash.empty", { query: query() }) : t("sheet.unavailable")}</p>}>
          <For each={shown()}>
            {command => (
              <button class="sheet-row slash-row" onClick={() => props.onPick(command.name)}>
                <span>
                  <b>{command.name}</b>
                  <small>{command.description}</small>
                </span>
                <span class="slash-source">{t(`slash.source.${command.source}`)}</span>
              </button>
            )}
          </For>
        </Show>
      </Show>
    </Sheet>
  );
}
