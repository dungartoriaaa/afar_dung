import { For, Show, createEffect, createMemo, createSignal, on, onCleanup } from "solid-js";

import { buzz } from "../../app/haptics";
import { remote } from "../../app/remote";
import { t, timeAgo } from "../../i18n";
import { homeEntries } from "../../model/home";
import { filterChoices, toggled, type FilterChoice, type FilterProject, type ProjectFilter } from "../../model/project-filter";
import { Icon } from "../Icon";
import { Sheet } from "../Sheet";
import { ByKey } from "./ByKey";
import { matchingChoices, sessionsText } from "./filter-text";
import "../../styles/project-filter.css";

/** How long a finger rests on a row before it means "Only this". */
const HOLD_MS = 450;
/** How far a finger may drift (a scroll starting) before the hold is off. */
const HOLD_SLOP_PX = 8;

/** The filter's rows from what the shown computer lists now, the projects with no session yet too. */
export function useFilterChoices() {
  const entries = createMemo(() => homeEntries(remote.sessions(), remote.conversations().conversations));
  return createMemo(() => filterChoices(remote.projects().projects, remote.projects().home, entries(), remote.projectFilter()));
}

/**
 * Which projects the lists show (the funnel chip on the home screen): All, or one or several folders,
 * kept for this computer. A tap adds or removes a project, a hold shows only that one.
 */
export function ProjectFilterSheet(props: { isOpen: boolean; onClose: () => void }) {
  const computer = () => remote.computer()?.name ?? "";
  createEffect(on(() => props.isOpen, isOpen => isOpen && remote.loadProjects()));

  return (
    <Sheet isOpen={props.isOpen} label={t("filter.title")} onClose={props.onClose}>
      <FilterHead sub={t("newSession.on", { computer: computer() })} />
      <FilterList />
      <p class="pf-hint">{t("filter.hint")}</p>
    </Sheet>
  );
}

/** The title, the computer under it, and Clear once something is chosen. */
export function FilterHead(props: { sub?: string }) {
  return (
    <div class="pf-head">
      <div class="sheet-title">
        <b>{t("filter.title")}</b>
        <Show when={props.sub}>{sub => <span>{sub()}</span>}</Show>
      </div>
      <Show when={remote.projectFilter().length}>
        <button class="pf-clear" onClick={() => remote.setProjectFilter([])}>{t("filter.clear")}</button>
      </Show>
    </div>
  );
}

/** The search, All projects, then every project to tick, most recently used first. Shared by the phone's sheet and the desktop's popover. */
export function FilterList(props: { isDesk?: boolean; onSearchRef?: (el: HTMLInputElement) => void }) {
  const choices = useFilterChoices();
  const [query, setQuery] = createSignal("");
  const shown = createMemo(() => matchingChoices(choices(), query()));
  const filter = () => remote.projectFilter();
  const set = (next: ProjectFilter) => remote.setProjectFilter(next);
  const only = (choice: FilterProject) => set([{ path: choice.path, name: choice.name, folder: choice.folder }]);
  const isWaiting = () => choices().length === 0 && remote.projects().status === "loading";

  return (
    <div class="pf" classList={{ desk: props.isDesk }}>
      <label class="slash-filter pf-search">
        <Icon name="magnifier" size={16} />
        <input
          ref={el => props.onSearchRef?.(el)}
          type="search"
          value={query()}
          placeholder={t("picker.search")}
          aria-label={t("picker.search")}
          autocomplete="off"
          onInput={e => setQuery(e.currentTarget.value)}
          onKeyDown={e => {
            if (e.key === "Escape" && query()) {
              e.preventDefault();
              e.stopPropagation();
              setQuery("");
            }
          }}
        />
      </label>

      <div class="pf-list" role="group" aria-label={t("filter.title")}>
        <Show when={!query().trim()}>
          <button class="pf-pick pf-all" role="checkbox" aria-checked={filter().length === 0} onClick={() => set([])}>
            <Mark />
            <span class="pf-text">
              <b>{t("filter.all")}</b>
              <Show when={choices().length}><small>{t("filter.count", { count: choices().length })}</small></Show>
            </span>
          </button>
          <hr class="pf-rule" />
        </Show>
        <Show when={!isWaiting()} fallback={
          <For each={[52, 38, 60]}>{width => <div class="pf-skel" aria-hidden="true"><i class="skel" style={{ width: `${width}%` }} /></div>}</For>
        }>
          <Show when={shown().length} fallback={
            <p class="slash-empty">{choices().length ? t("newSession.noMatch", { query: query().trim() }) : t("newSession.noProjects")}</p>
          }>
            {/* Keyed by path: every tick works the rows out anew, and a row must keep its element (focus, a hold) through that. */}
            <ByKey each={shown()} key={c => c.path}>
              {choice => <ChoiceRow choice={choice()} onToggle={() => set(toggled(filter(), choice()))} onOnly={() => only(choice())} />}
            </ByKey>
          </Show>
        </Show>
      </div>
    </div>
  );
}

/** A square tick, filled when chosen. */
function Mark() {
  return (
    <span class="pf-mark" aria-hidden="true">
      <Icon name="check" size={12} />
    </span>
  );
}

/**
 * One project: its name, folder and sessions, when it was last used (a teal dot while a session runs there).
 * Tap to tick; hold (touch) or press Only (hover, keyboard) to show it alone.
 */
function ChoiceRow(props: { choice: FilterChoice; onToggle: () => void; onOnly: () => void }) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let start = { x: 0, y: 0 };
  let isHeld = false;
  let isTouch = false;
  const stop = () => clearTimeout(timer);
  onCleanup(stop);

  const onDown = (e: PointerEvent) => {
    isHeld = false;
    isTouch = e.pointerType !== "mouse";
    if (!isTouch) return;
    start = { x: e.clientX, y: e.clientY };
    timer = setTimeout(() => {
      isHeld = true;
      buzz();
      props.onOnly();
    }, HOLD_MS);
  };
  const onMove = (e: PointerEvent) => Math.hypot(e.clientX - start.x, e.clientY - start.y) > HOLD_SLOP_PX && stop();
  const onClick = () => {
    // The hold already chose this one alone: the click that ends it must not untick it.
    if (isHeld) isHeld = false;
    else props.onToggle();
  };

  return (
    <div class="pf-row" classList={{ chosen: props.choice.isChosen }}>
      <button
        class="pf-pick"
        role="checkbox"
        aria-checked={props.choice.isChosen}
        onClick={onClick}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={stop}
        onPointerCancel={stop}
        onPointerLeave={stop}
        onContextMenu={e => isTouch && e.preventDefault()}
      >
        <Mark />
        <span class="pf-text">
          <b>{props.choice.name}</b>
          <small>
            <span class="mono">{props.choice.folder}</span>
            <Show when={props.choice.sessions}>{count => <span class="pf-count"> · {sessionsText(count())}</span>}</Show>
          </small>
        </span>
        <span class="pf-meta tabular">
          <Show when={props.choice.isLive}><i class="pf-live" role="img" aria-label={t("filter.live")} /></Show>
          <Show when={props.choice.usedAt}>{at => timeAgo(at())}</Show>
        </span>
      </button>
      <button class="pf-only" aria-label={t("filter.onlyThis", { project: props.choice.name })} onClick={props.onOnly}>
        {t("filter.only")}
      </button>
    </div>
  );
}
