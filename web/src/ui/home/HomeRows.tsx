import { Match, Show, Switch } from "solid-js";

import { seenIn } from "../../app/desktop";
import { activeRoom, remote } from "../../app/remote";
import { navigate } from "../../app/router";
import { t, timeAgo } from "../../i18n";
import { isUnread } from "../../model/desk";
import { sessionBadge } from "../../model/environment";
import { PROJECT_FIRST, type HomeEntry, type ProjectGroup } from "../../model/home";
import type { NeedEntry } from "../../model/project-filter";
import { Icon } from "../Icon";
import { workSummary } from "../thread/work-summary";
import { isMenuKey, longPress } from "../sessions/long-press";
import { openSessionActions } from "../sessions/SessionActionSheet";
import { ByKey } from "./ByKey";

const open = (entry: HomeEntry) => navigate({ name: "thread", sessionId: entry.id });

/**
 * A row's right edge: a softly pulsing teal dot while Claude works, an amber dot while it waits, a teal dot before the time while
 * it is open and idle with something the person has not opened yet, "Active" while a Claude Code without Afar may run it, else when it was last used, after a
 * word only a screen reader says.
 */
/** What an idle session's agents and background commands still do ("2 agents working · 1 command in the background"), if any. */
function backgroundWork(entry: HomeEntry): string | undefined {
  return entry.state === "idle" ? workSummary(entry.agents ?? 0, entry.background ?? 0) || undefined : undefined;
}

export function StateMark(props: { entry: HomeEntry }) {
  return (
    <Switch fallback={
      <span class="hrow-time tabular">
        <span class="visually-hidden">{t("home.closedState")}, </span>
        {timeAgo(props.entry.usedAt)}
      </span>
    }>
      <Match when={props.entry.state === "working"}>
        <i class="work-dot" role="img" aria-label={t("state.working")} />
      </Match>
      <Match when={props.entry.state === "waiting"}>
        <i class="hdot" role="img" aria-label={t("state.waiting")} />
      </Match>
      {/* Its turn is over, but agents it launched or commands it left in the background work on: the dot here, the words
          under the title (EntryRow), so the title keeps its room. */}
      <Match when={backgroundWork(props.entry)}>
        <i class="work-dot" role="img" aria-label={t("state.working")} />
      </Match>
      <Match when={props.entry.state === "idle"}>
        <span class="hrow-time tabular">
          {/* The teal dot: changed since the person last opened it (Thread.tsx marks it seen), as the sidebar's. */}
          <Show when={isUnread(props.entry, seenIn(activeRoom()))}><i class="hopen" aria-hidden="true" /></Show>
          <span class="visually-hidden">{t("state.open")}, </span>
          {timeAgo(props.entry.usedAt)}
        </span>
      </Match>
      <Match when={props.entry.state === "active"}>
        <span class="hactive" title={t("state.activeHint")}>
          <i aria-hidden="true" />
          {t("state.active")}
          <span class="visually-hidden">, {t("state.activeHint")}</span>
        </span>
      </Match>
    </Switch>
  );
}

/** A session waiting on a decision: the question it asks under its title, after its project when the filter hides that project. */
export function NeedRow(props: { entry: NeedEntry }) {
  return (
    <button class="hrow need" onClick={() => open(props.entry)}>
      <span class="hrow-tile"><Icon name="handWaving" size={17} /></span>
      <span class="hrow-text">
        <b>{props.entry.title}</b>
        <span>
          <Show when={props.entry.outside}>
            {project => (
              <span class="hrow-tag" title={t("filter.outside")}>
                <Icon name="folder" size={11} />
                <span>{project()}</span>
                <span class="visually-hidden">, {t("filter.outside")}. </span>
              </span>
            )}
          </Show>
          {props.entry.activity || t("state.waiting")}
        </span>
      </span>
      <Icon name="caretRight" size={14} class="hrow-go" />
    </button>
  );
}

/**
 * Where a live session runs, a quiet word after its title ("Terminal", "Desktop · Work" when the computer has more
 * than one account), the account in full as its tooltip. Cut before the title is.
 */
export function EnvironmentBadge(props: { entry: HomeEntry; class: string }) {
  const badge = () => {
    const { surface, accountId, email } = props.entry;
    return surface && sessionBadge({ surface, accountId, email }, remote.accounts());
  };
  return <Show when={badge()}>{shown => <span class={props.class} title={shown().title}>{shown().text}</span>}</Show>;
}

/**
 * One session: its title on one line, where it runs, its state at the edge. Nested under its project, it is indented.
 * Held (or the menu key), it opens its actions where the computer takes them: Pin, Rename, Delete.
 */
export function EntryRow(props: { entry: HomeEntry; isNested?: boolean }) {
  const press = longPress(() => openSessionActions(props.entry));
  return (
    <button class="hrow" classList={{ nested: props.isNested, closed: props.entry.state === "closed" }}
      onClick={() => !press.takeLong() && open(props.entry)}
      onPointerDown={press.onPointerDown} onPointerMove={press.onPointerMove} onPointerUp={press.onPointerUp}
      onPointerCancel={press.onPointerCancel} onPointerLeave={press.onPointerLeave} onContextMenu={press.onContextMenu}
      onKeyDown={e => isMenuKey(e) && openSessionActions(props.entry) && e.preventDefault()}>
      <Show when={backgroundWork(props.entry)} fallback={<span class="hrow-title">{props.entry.title}</span>}>
        {text => (
          <span class="hrow-stack">
            <span class="hrow-title">{props.entry.title}</span>
            <span class="hrow-sub">{text()}</span>
          </span>
        )}
      </Show>
      <EnvironmentBadge entry={props.entry} class="hrow-env" />
      <Show when={props.entry.alsoVisible}>
        <span class="hrow-also" title={t("sheet.alsoVisible")}>
          <Icon name="eye" size={14} />
          <span class="visually-hidden">{t("sheet.alsoVisible")}</span>
        </span>
      </Show>
      <StateMark entry={props.entry} />
    </button>
  );
}

/**
 * A project folder: tapping it shows or hides its sessions (newest first, the
 * first few until "Show N more"); the pen beside it opens a new session there.
 */
export function ProjectSection(props: {
  group: ProjectGroup;
  isExpanded: boolean;
  /** Another project has the same name: the folder shows under it. */
  showsFolder: boolean;
  onToggle: () => void;
  /** Every session shows, past "Show N more". */
  isAll?: boolean;
  onAll?: () => void;
  /** Absent where no session can start from the phone (the home folder). */
  onNew?: () => void;
  /** Expanded always, as search results are. */
  isFixed?: boolean;
}) {
  const shown = () => (props.isAll ? props.group.entries : props.group.entries.slice(0, PROJECT_FIRST));
  const more = () => props.group.entries.length - shown().length;
  const isOpen = () => props.isFixed || props.isExpanded;
  const listId = () => `p-${props.group.key.replace(/[^\w-]/g, "_")}`;

  return (
    <section class="hproject">
      <div class="hproject-head">
        <button class="hproject-toggle" aria-expanded={isOpen()} aria-controls={isOpen() ? listId() : undefined} disabled={props.isFixed}
          onClick={props.onToggle}>
          <Icon name={props.group.isHome ? "house" : isOpen() ? "folderOpen" : "folderClosed"} size={20} />
          <span class="hproject-name">
            <b>{props.group.name}</b>
            <Show when={props.showsFolder}><small class="mono">{props.group.folder}</small></Show>
          </span>
          <Show when={!props.isFixed}><Icon name="caretRight" size={12} class="hproject-caret" /></Show>
        </button>
        <Show when={props.onNew}>
          {onNew => (
            <button class="hpen" aria-label={t("home.startIn", { project: props.group.name })} onClick={() => onNew()()}>
              <Icon name="notePencil" size={20} />
            </button>
          )}
        </Show>
      </div>
      <Show when={isOpen()}>
        <div class="hproject-list" id={listId()}>
          <Show when={props.group.entries.length} fallback={<p class="hproject-none">{t("home.noSessions")}</p>}>
            <ByKey each={shown()} key={e => e.id}>{entry => <EntryRow entry={entry()} isNested />}</ByKey>
          </Show>
          <Show when={more() > 0}>
            <button class="hrow nested hmore" onClick={() => props.onAll?.()}>
              <Icon name="caretDown" size={13} />
              <span>{t("home.showMore", { count: more() })}</span>
            </button>
          </Show>
        </div>
      </Show>
    </section>
  );
}
