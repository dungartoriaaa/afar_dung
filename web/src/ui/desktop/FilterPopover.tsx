import { For, Show, createEffect, createSignal, onCleanup } from "solid-js";

import { remote } from "../../app/remote";
import { navigate } from "../../app/router";
import { t } from "../../i18n";
import type { NeedEntry } from "../../model/project-filter";
import { Icon } from "../Icon";
import { FilterHead, FilterList } from "../home/ProjectFilterSheet";
import { filterText, othersText } from "../home/filter-text";
import "../../styles/project-filter.css";

// The desktop's project filter, kept apart from the sidebar so its layout can change around it:
// the funnel button by the search and its popover, the line of busy projects it hides, the
// waiting sessions it never hides, and where a search looks.

const [isOpen, setOpen] = createSignal(false);
/** Opens the popover, as the line of busy hidden projects does. */
export const openFilter = () => setOpen(true);

/** A link that opens in the app, or with a modifier in a new tab, as links do. */
const isPlainClick = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/** The funnel button, filled while the lists are narrowed, and the popover it opens below it. */
export function SideFilter() {
  let box: HTMLDivElement | undefined;
  let button: HTMLButtonElement | undefined;
  const label = () => t("filter.chip", { label: filterText(remote.projectFilter()) });

  createEffect(() => {
    if (!isOpen()) return;
    remote.loadProjects();
    // Outside the popover and its button, a press closes it; so does Escape, before anything else hears it.
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element;
      if (!box?.contains(target) && !button?.contains(target) && !target.closest?.(".side-filter-open")) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setOpen(false);
      button?.focus();
    };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey);
    onCleanup(() => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey);
    });
  });
  onCleanup(() => setOpen(false));

  return (
    <>
      <button
        ref={button}
        class="ib side-filter-button"
        classList={{ on: remote.projectFilter().length > 0 }}
        aria-label={label()}
        aria-haspopup="dialog"
        aria-expanded={isOpen()}
        data-tip={label()}
        onClick={() => setOpen(open => !open)}
      >
        <Icon name="funnelSimple" size={16} />
      </button>
      <Show when={isOpen()}>
        <div ref={box} class="filter-pop" role="dialog" aria-label={t("filter.title")}>
          <FilterHead />
          <FilterList isDesk onSearchRef={el => queueMicrotask(() => el.focus())} />
          <p class="pf-hint">{t("filter.hintDesk")}</p>
        </div>
      </Show>
    </>
  );
}

/**
 * The filter while it narrows the lists, as plain as the phone's chip: its projects, which open
 * the popover, and an × that shows every project again.
 */
export function SideFilterChip() {
  const text = () => filterText(remote.projectFilter());
  return (
    <Show when={remote.projectFilter().length > 0}>
      <div class="side-filter-chip">
        <button class="side-filter-open" aria-haspopup="dialog" aria-expanded={isOpen()}
          aria-label={t("filter.chip", { label: text() })} onClick={() => setOpen(open => !open)}>
          <Icon name="funnelSimple" size={13} />
          <span>{text()}</span>
        </button>
        <button class="side-filter-clear" aria-label={t("filter.clear")} title={t("filter.clear")} onClick={() => {
          setOpen(false);
          remote.setProjectFilter([]);
        }}>
          <Icon name="x" size={12} />
        </button>
      </div>
    </Show>
  );
}

/** "2 other projects active": projects the filter hides with a session at work; it opens the filter. */
export function SideOthers(props: { count: number }) {
  return (
    <Show when={props.count > 0}>
      <button class="side-others" aria-haspopup="dialog" onClick={openFilter}>
        <i class="live-dot" aria-hidden="true" />
        <span>{othersText(props.count)}</span>
      </button>
    </Show>
  );
}

/** Sessions waiting in projects the filter hides: never hidden, each tagged with its project. */
export function SideNeeds(props: { needs: readonly NeedEntry[]; openId: string | undefined }) {
  const outside = () => props.needs.filter(n => n.outside);
  return (
    <Show when={outside().length}>
      <section class="side-needs" aria-labelledby="side-needs-head">
        <h3 id="side-needs-head" class="side-needs-head">{t("home.needsYou")}</h3>
        <For each={outside()}>
          {entry => (
            <a
              class="side-row"
              href={`/s/${encodeURIComponent(entry.id)}${location.search}`}
              aria-current={entry.id === props.openId ? "page" : undefined}
              title={entry.activity || undefined}
              onClick={e => {
                if (!isPlainClick(e)) return;
                e.preventDefault();
                if (entry.id !== props.openId) navigate({ name: "thread", sessionId: entry.id });
              }}
            >
              <span class="side-row-title">{entry.title}</span>
              <span class="side-tag" title={t("filter.outside")}>{entry.outside}</span>
              <i class="side-dot waiting" role="img" aria-label={t("state.waiting")} />
            </a>
          )}
        </For>
      </section>
    </Show>
  );
}

/** While a search runs inside the filter: where it looks, and Search all projects; after that, that it looks everywhere. */
export function SideScope(props: { isEverywhere: boolean; onEverywhere: () => void }) {
  return (
    <Show when={remote.projectFilter().length}>
      <div class="side-scope">
        <Icon name="funnelSimple" size={12} />
        <Show when={!props.isEverywhere} fallback={<span>{t("filter.searchEverywhere")}</span>}>
          <span>{t("filter.searchIn", { projects: filterText(remote.projectFilter()) })}</span>
          <button onClick={() => props.onEverywhere()}>{t("filter.searchAll")}</button>
        </Show>
      </div>
    </Show>
  );
}
