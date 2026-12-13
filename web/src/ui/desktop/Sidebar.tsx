import { For, Match, Show, Switch, createEffect, createMemo, createSignal, on, onCleanup, onMount } from "solid-js";

import { isMac, modKey, newSessionKeys, seenIn, setSidebarOpen } from "../../app/desktop";
import { activeRoom, remote } from "../../app/remote";
import { navigate, route } from "../../app/router";
import { t } from "../../i18n";
import { isUnread } from "../../model/desk";
import type { MessageKey } from "../../i18n/en";
import { homeEntries, matches, projectGroups, sessionsKey, type EntryState, type HomeEntry } from "../../model/home";
import { cameLive, reachState } from "../../model/reach";
import { ConnectionLine } from "../ConnectionLine";
import { Icon } from "../Icon";
import { Logo } from "../Mark";
import { ByKey } from "../home/ByKey";
import { EnvironmentBadge } from "../home/HomeRows";
import { AccountMenu, AddDeviceDialog } from "./AccountMenu";
import { ComputerSwitcher } from "./ComputerSwitcher";
import { RefreshButton } from "./RefreshButton";
import { isAllShown } from "../../app/computers";
import { AllComputers, NeedsElsewhere } from "../AllComputers";
import { SideFilter, SideFilterChip, SideNeeds, SideOthers, SideScope } from "./FilterPopover";
import { homeLists } from "../home/home-lists";
import { menuStep } from "../thread/composer-keys";
import { pinnedFirst } from "../../model/session-actions";
import { ActionNotice } from "../sessions/ActionNotice";
import { DeleteDialog } from "../sessions/DeleteSession";
import { RenameField } from "../sessions/RenameField";
import { SessionMenu, rename } from "../sessions/SessionMenu";
import { ArchivedEntry, ArchivedSheet } from "../sessions/ArchivedSheet";
import { isMenuKey } from "../sessions/long-press";

/** Project sections the person closed, for this visit. */
const [closedProjects, setClosedProjects] = createSignal<ReadonlySet<string>>(new Set());

/** How long typing pauses before the computer is asked for older matches. */
const SEARCH_PAUSE_MS = 300;
/** How long the sessions stay as they are before the conversations are asked again. */
const SESSIONS_SETTLE_MS = 2_000;
/** The longest the conversations wait while sessions keep changing. */
const SESSIONS_MAX_WAIT_MS = 10_000;

/** A link that opens in the app, or with a modifier in a new tab, as links do. */
const isPlainClick = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
const threadHref = (id: string) => `/s/${encodeURIComponent(id)}${location.search}`;

/**
 * The desktop sidebar: the computer shown, New session and search, then every
 * session by state (needs you, working, recent), and Settings and devices at
 * the foot. Arrow keys move through the sessions; a session opens in place.
 */
export function Sidebar(props: { openId: string | undefined }) {
  const { entries, needs, othersActive } = homeLists();
  const computer = () => remote.computer()?.name ?? "";
  const [isMenuOpen, setMenuOpen] = createSignal(false);
  const [isAddingDevice, setAddingDevice] = createSignal(false);
  const [query, setQuery] = createSignal("");
  /** The search looks past the project filter, since the person asked it to. */
  const [isEverywhere, setEverywhere] = createSignal(false);
  let list: HTMLElement | undefined;

  const [now, setNow] = createSignal(Date.now());
  const timer = setInterval(() => setNow(Date.now()), 30_000);
  onCleanup(() => clearInterval(timer));
  const reach = () => reachState(remote.connection(), remote.linkTimes(), now(), navigator.onLine);

  const load = () => {
    remote.loadProjects();
    remote.loadConversations();
  };
  onMount(load);
  // Once per return to live: reach() moves with every answer heard (model/reach.ts).
  const isBackLive = cameLive();
  createEffect(on(reach, now => isBackLive(now) && load()));
  createEffect(on(activeRoom, load, { defer: true }));
  // The sidebar never opens again as the phone's home does: once a session starts, ends or finishes a turn, the
  // conversations (a new one's first prompt as its title, a closed one's time) are asked again when that settles.
  const sessions = createMemo(() => sessionsKey(remote.sessions()));
  let sessionsTimer: ReturnType<typeof setTimeout> | undefined;
  /** When the ask now waiting was first put off: with dozens of sessions busy, changes never stop for long. */
  let waitingSince = 0;
  createEffect(on(sessions, () => {
    const at = Date.now();
    if (sessionsTimer === undefined) waitingSince = at;
    // Put off for long enough already: it goes as set, and the changes since are read with it.
    else if (at - waitingSince >= SESSIONS_MAX_WAIT_MS) return;
    clearTimeout(sessionsTimer);
    sessionsTimer = setTimeout(() => {
      sessionsTimer = undefined;
      remote.loadConversations();
    }, SESSIONS_SETTLE_MS);
  }, { defer: true }));
  onCleanup(() => clearTimeout(sessionsTimer));

  // The computer is asked for older matches once typing pauses.
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  createEffect(on([query, isAllShown], ([q, all]) => {
    clearTimeout(searchTimer);
    if (!q.trim()) setEverywhere(false);
    if (all) return;
    searchTimer = setTimeout(() => remote.searchConversations(q, isEverywhere()), SEARCH_PAUSE_MS);
  }, { defer: true }));
  onCleanup(() => {
    clearTimeout(searchTimer);
    if (query()) remote.searchConversations("");
  });
  const found = createMemo(() => {
    const result = remote.foundConversations();
    if (!query().trim() || result.query !== query().trim()) return [];
    const ids = new Set(result.conversations.map(c => c.sessionId));
    return homeEntries(remote.sessions(), result.conversations).filter(e => ids.has(e.id));
  });
  const shown = createMemo(() => {
    if (!query().trim()) return entries();
    const known = new Set(entries().map(e => e.id));
    return [...entries(), ...found().filter(e => !known.has(e.id))];
  });
  const count = () => sections().reduce((sum, g) => sum + g.entries.length, 0) + pinned().length;
  const isAsking = () => remote.foundConversations().status === "loading" && query().trim() !== "";
  const isListing = () => remote.conversations().status === "loading" && entries().length === 0 && remote.connection() !== "gone";

  const rows = () => [...(list?.querySelectorAll<HTMLElement>(".side-row, .side-project-head") ?? [])];
  const onListKey = (e: KeyboardEvent) => {
    const all = rows();
    const next = menuStep(e.key, all.indexOf(document.activeElement as HTMLElement), all.length);
    if (next === undefined) return;
    e.preventDefault();
    all[next]?.focus();
  };
  const onSearchKey = (e: KeyboardEvent & { currentTarget: HTMLInputElement }) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      rows()[0]?.focus();
    } else if (e.key === "Enter") {
      list?.querySelector<HTMLElement>(".side-row")?.click();
    } else if (e.key === "Escape" && query()) {
      e.preventDefault();
      setQuery("");
    }
  };

  // A newer activity time can move a session and its whole folder. Keep the pressed
  // row under the pointer until the browser has dispatched its click or cancellation.
  const [pressedEntries, setPressedEntries] = createSignal<readonly HomeEntry[]>();
  let releaseFrame = 0;
  const press = (event: PointerEvent) => {
    if (!event.isPrimary || event.button !== 0) return;
    cancelAnimationFrame(releaseFrame);
    setPressedEntries(shown());
  };
  const release = () => {
    if (pressedEntries()) releaseFrame = requestAnimationFrame(() => setPressedEntries(undefined));
  };
  onMount(() => {
    window.addEventListener("pointerup", release, true);
    window.addEventListener("pointercancel", release, true);
    window.addEventListener("blur", release);
    onCleanup(() => {
      window.removeEventListener("pointerup", release, true);
      window.removeEventListener("pointercancel", release, true);
      window.removeEventListener("blur", release);
      cancelAnimationFrame(releaseFrame);
    });
  });
  // Pinned sessions first, out of their projects, as Claude Desktop lists them; a search lists every match in place.
  const split = createMemo(() => pinnedFirst(pressedEntries() ?? shown(), query().trim() ? [] : remote.pins()));
  const pinned = () => split().pinned;
  // Project sections, as desktop chat apps list them: closed ones stay closed while the app is open.
  const sections = createMemo(() => projectGroups(split().rest.filter(e => matches(e, query())), remote.projects().projects, remote.projects().home)
    .filter(g => g.entries.length > 0));
  const isClosed = (key: string) => !query().trim() && closedProjects().has(key);
  const toggleProject = (key: string) => setClosedProjects(keys => {
    const next = new Set(keys);
    if (!next.delete(key)) next.add(key);
    return next;
  });

  return (
    <aside class="desk-side" aria-label={t("desk.sidebar")}>
      <div class="side-toolbar">
        <button class="ib" aria-label={t("desk.hideSidebar")} data-tip={`${t("desk.hideSidebar")} · ${modKey}+B`} onClick={() => setSidebarOpen(false)}>
          <Icon name="sidebar" size={18} />
        </button>
        <button class="ib" aria-label={t("thread.back")} data-tip={t("thread.back")} onClick={() => history.back()}>
          <Icon name="arrowLeft" size={16} />
        </button>
        <button class="ib" aria-label={t("desk.forward")} data-tip={t("desk.forward")} onClick={() => history.forward()}>
          <Icon name="arrowRight" size={16} />
        </button>
        {/* Afar's mark in the toolbar's free space: small, so a computer switcher can sit at the top beside it. */}
        <span class="side-brand" aria-hidden="true"><Logo size={15} /><b>Afar</b></span>
        <span class="side-toolbar-space" />
        <RefreshButton class="ib" size={16} />
        <button class="ib" aria-label={t("desk.newSession")} data-tip={`${t("desk.newSession")} · ${newSessionKeys().shown}`}
          aria-keyshortcuts={newSessionKeys().aria} onClick={() => newSession()}>
          <Icon name="notePencil" size={17} />
        </button>
      </div>

      <ComputerSwitcher />

      <button class="side-new" aria-keyshortcuts={newSessionKeys().aria} onClick={() => newSession()}>
        <Icon name="plus" size={15} />
        <span class="side-new-label">{t("desk.newSession")}</span>
        <kbd>{newSessionKeys().shown}</kbd>
      </button>
      {/* The search, and beside it the slot the project filter's button takes. */}
      <div class="side-search-row">
        <label class="side-search">
          <Icon name="magnifier" size={15} />
          <input
            type="search"
            placeholder={t("home.search")}
            aria-label={t("home.search")}
            aria-keyshortcuts={isMac ? "Meta+K" : "Control+K"}
            aria-controls="side-list"
            value={query()}
            onInput={e => setQuery(e.currentTarget.value)}
            onKeyDown={onSearchKey}
          />
          <Show when={!query()}><kbd>{modKey} K</kbd></Show>
        </label>
        <SideFilter />
      </div>
      <SideFilterChip />

      <nav id="side-list" class="side-list" ref={list} aria-label={t("home.sessions")} onKeyDown={onListKey} onPointerDown={press}>
        <Show when={!isAllShown() || !query().trim()}><NeedsElsewhere openId={props.openId} /></Show>
        <Show when={!isAllShown()} fallback={<AllComputers openId={props.openId} query={query()} />}>
        <Show when={!isListing()} fallback={
          <div class="side-skel" aria-hidden="true">
            <For each={[62, 44, 70, 52, 38, 58]}>{width => <div class="side-skel-row"><i class="skel" style={{ width: `${width}%` }} /></div>}</For>
          </div>
        }>
          <Show when={query().trim()} fallback={<><SideOthers count={othersActive()} /><SideNeeds needs={needs()} openId={props.openId} /></>}>
            <SideScope isEverywhere={isEverywhere()} onEverywhere={() => {
              setEverywhere(true);
              clearTimeout(searchTimer);
              remote.searchConversations(query(), true);
            }} />
          </Show>
          <Show when={isAsking()}>
            <p class="side-note" role="status"><i class="hspin" aria-hidden="true" />{t("home.searching", { computer: computer() })}</p>
          </Show>
          <Show when={count() || isAsking()} fallback={
            <div class="side-empty">
              <Show when={query().trim()} fallback={
                <>
                  <span class="side-empty-icon"><Icon name="terminal" size={18} /></span>
                  <b>{t("home.empty.title", { computer: computer() })}</b>
                  <p>{t(reach() === "live" ? "home.empty.bodyLive" : "home.empty.body")}</p>
                </>
              }>
                <p>{t("home.noMatch", { query: query().trim() })}</p>
              </Show>
            </div>
          }>
            {/* Keyed by the folder as shown: the sections are worked out anew on every session update, and a row
                must keep its element through that, or a hover flickers and a click lands on nothing. Not by the
                group's key, which turns from the folder into its full path once the project list arrives. */}
            <Show when={pinned().length > 0}>
              <section class="side-project side-pinned" aria-label={t("actions.pinned")}>
                <p class="side-pinned-head"><Icon name="pushPin" size={15} /><span>{t("actions.pinned")}</span></p>
                <ByKey each={pinned()} key={e => e.id}>
                  {entry => <SideRow entry={entry()} isOpen={entry().id === props.openId} isUnread={isUnread(entry(), seenIn(activeRoom()))} />}
                </ByKey>
              </section>
            </Show>
            <ByKey each={sections()} key={g => g.folder}>
              {group => (
                <section class="side-project">
                  <button class="side-project-head" aria-expanded={!isClosed(group().key)} title={group().folder} onClick={() => toggleProject(group().key)}>
                    <Icon name={isClosed(group().key) ? "folderClosed" : "folderOpen"} size={15} class="side-folder" />
                    <span>{group().name}</span>
                    <Icon name="caretDown" size={11} class="side-caret" />
                  </button>
                  <Show when={!isClosed(group().key)}>
                    <ByKey each={group().entries} key={e => e.id}>
                      {entry => <SideRow entry={entry()} isOpen={entry().id === props.openId} isUnread={isUnread(entry(), seenIn(activeRoom()))} />}
                    </ByKey>
                  </Show>
                </section>
              )}
            </ByKey>
          </Show>
          <Show when={!query().trim() && remote.conversations().hasMore}>
            <button class="side-more" disabled={remote.conversations().status === "loading"} onClick={() => remote.loadOlderConversations()}>
              <Show when={remote.conversations().status === "loading"} fallback={<Icon name="caretDown" size={12} />}>
                <i class="hspin" aria-hidden="true" />
              </Show>
              <span>{t("home.showOlder")}</span>
            </button>
          </Show>
          <Show when={!query().trim()}><ArchivedEntry class="side-more side-archived" /></Show>
        </Show>
        </Show>
      </nav>

      <footer class="side-foot">
        <Show when={isMenuOpen()}>
          <AccountMenu onClose={() => setMenuOpen(false)} onAddDevice={() => setAddingDevice(true)} />
        </Show>
        <button class="side-account" aria-haspopup="menu" aria-expanded={isMenuOpen()} aria-label={t("computers.about", { computer: computer() })}
          onClick={() => setMenuOpen(open => !open)}>
          <span class="side-computer-icon"><Icon name="laptop" size={16} /></span>
          <span class="side-computer-text">
            <b>{computer()}</b>
            <ConnectionLine />
          </span>
        </button>
        <a class="ib" href={`/settings${location.search}`} aria-label={t("settings.title")} data-tip={t("settings.title")}
          aria-current={route().name === "settings" ? "page" : undefined}
          onClick={e => {
            if (!isPlainClick(e)) return;
            e.preventDefault();
            navigate({ name: "settings" });
          }}>
          <Icon name="gear" size={17} />
        </a>
      </footer>
      <AddDeviceDialog isOpen={isAddingDevice()} onClose={() => setAddingDevice(false)} />
      <DeleteDialog />
      <ArchivedSheet />
      <ActionNotice />
    </aside>
  );
}

/** The new session page, its composer ready to type in. */
export function newSession(): void {
  if (route().name !== "home") navigate({ name: "home" });
  requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>(".desk-start textarea")?.focus());
}

const STATE_LABELS: Record<EntryState, MessageKey> = {
  working: "state.working", waiting: "state.waiting", idle: "state.open", active: "state.active", closed: "state.ended",
};

/**
 * One session's title and a trailing mark for waiting, working or unread activity. Otherwise the row names
 * its environment. A "..." on hover, focus and the open row opens Pin, and where the computer takes them
 * Rename and Delete (so does a right click or the menu key); Rename changes the title in place.
 */
function SideRow(props: { entry: HomeEntry; isOpen: boolean; isUnread: boolean }) {
  const detail = () => (props.entry.state === "waiting" || props.entry.state === "working") && props.entry.activity;
  const [isMenuOpen, setMenuOpen] = createSignal(false);
  const [isRenaming, setRenaming] = createSignal(false);
  let more: HTMLButtonElement | undefined;
  const openMenu = (e: Event) => {
    e.preventDefault();
    setMenuOpen(true);
  };
  return (
    <div class="side-item can-change" classList={{ "is-open": props.isOpen || isMenuOpen() }}
      onContextMenu={e => !isRenaming() && openMenu(e)}>
      <Show when={!isRenaming()} fallback={
        <RenameField title={props.entry.title} class="side-rename" onDone={title => {
          setRenaming(false);
          if (title) rename(props.entry, title);
          queueMicrotask(() => more?.focus());
        }} />
      }>
        <a
          class="side-row"
          classList={{ unread: props.isUnread && !props.isOpen, closed: props.entry.state === "closed" }}
          href={threadHref(props.entry.id)}
          aria-current={props.isOpen ? "page" : undefined}
          title={detail() || undefined}
          onClick={e => {
            if (!isPlainClick(e)) return;
            e.preventDefault();
            if (!props.isOpen) navigate({ name: "thread", sessionId: props.entry.id });
          }}
          onKeyDown={e => isMenuKey(e) && openMenu(e)}
        >
          <span class="side-row-title">{props.entry.title}</span>
          {/* One mark at the row's end, where the "..." shows on hover: the state, else where it runs. */}
          <span class="side-trail">
            <Switch fallback={<EnvironmentBadge entry={props.entry} class="side-env" />}>
              <Match when={props.entry.state === "waiting"}><i class="side-dot waiting" role="img" aria-label={t(STATE_LABELS.waiting)} title={t(STATE_LABELS.waiting)} /></Match>
              <Match when={props.entry.state === "working"}><i class="work-dot side-spin" role="img" aria-label={t(STATE_LABELS.working)} title={t(STATE_LABELS.working)} /></Match>
              <Match when={props.isUnread && !props.isOpen}><i class="side-unread" role="img" aria-label={t("desk.unread")} title={t("desk.unread")} /></Match>
            </Switch>
          </span>
        </a>
      </Show>
      <Show when={!isRenaming()}>
        <button ref={more} class="side-row-more" aria-label={t("actions.more", { title: props.entry.title })} aria-haspopup="menu"
          aria-expanded={isMenuOpen()} onClick={() => setMenuOpen(open => !open)}>
          <Icon name="dotsThree" size={16} />
        </button>
      </Show>
      <Show when={isMenuOpen() && more}>
        {anchor => (
          <SessionMenu entry={props.entry} anchor={anchor()} onClose={() => setMenuOpen(false)} onRename={() => setRenaming(true)} />
        )}
      </Show>
    </div>
  );
}
