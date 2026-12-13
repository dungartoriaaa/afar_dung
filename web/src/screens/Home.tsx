import { For, Show, createEffect, createMemo, createSignal, on, onCleanup, onMount } from "solid-js";

import { computerStatuses, isAllShown, pickComputer, showAll } from "../app/computers";
import { activeRoom, canSwitch, remote } from "../app/remote";
import { navigate } from "../app/router";
import { lastThread, takeShortcut } from "../app/shortcuts";
import { t } from "../i18n";
import { homeEntries, recentEntries, searchGroups, sharedNames, type ProjectGroup, type StartTarget } from "../model/home";
import { reachState } from "../model/reach";
import { AllComputers, ComputerDot, NeedsElsewhere } from "../ui/AllComputers";
import { ComputerSheet } from "../ui/ComputerSheet";
import { ConnectionLine } from "../ui/ConnectionLine";
import { LinkPairedBanner } from "../ui/LinkPairedBanner";
import { PairingGone } from "../ui/PairingGone";
import { PlainHttpNotice } from "../ui/PlainHttpNotice";
import { RelayBanner } from "../ui/RelayBanner";
import { Icon } from "../ui/Icon";
import { openDraft } from "../ui/home/draft";
import { ByKey } from "../ui/home/ByKey";
import { EntryRow, NeedRow, ProjectSection } from "../ui/home/HomeRows";
import { ActionNotice } from "../ui/sessions/ActionNotice";
import { SessionActionSheet } from "../ui/sessions/SessionActionSheet";
import { ArchivedEntry, ArchivedSheet } from "../ui/sessions/ArchivedSheet";
import { homeLists } from "../ui/home/home-lists";
import { filterText, othersText } from "../ui/home/filter-text";
import { ProjectFilterSheet } from "../ui/home/ProjectFilterSheet";
import { ProjectPicker } from "../ui/home/ProjectPicker";
import { StartComposer } from "../ui/home/StartComposer";
import { createAttachments, fileDrop } from "../ui/thread/attachments";
import { DropHint } from "../ui/thread/AttachmentTrays";
import { PullRefresh } from "../ui/PullRefresh";
import "../styles/home.css";

/** How long typing pauses before the computer is asked for older matches. */
const SEARCH_PAUSE_MS = 300;

// Kept across visits, so coming back from a thread finds the list and the composer as they were.
const [expanded, setExpanded] = createSignal<ReadonlySet<string>>();
/** Projects showing every session, past "Show N more", in the list and in search results. */
const [showingAll, setShowingAll] = createSignal<ReadonlySet<string>>(new Set());
const [searchAll, setSearchAll] = createSignal<ReadonlySet<string>>(new Set());
const [picked, setPicked] = createSignal<StartTarget>();
const [text, setText] = createSignal("");

/**
 * Every session on the computer, Codex's way: what needs the person, the newest
 * few, then each project folder with its sessions and a pen to start one there.
 * The composer at the bottom starts a session with its first prompt.
 */
export function Home() {
  const { entries, groups, targets, needs, othersActive, pinned, unpinned, listedGroups } = homeLists();
  const computer = () => remote.computer()?.name ?? "";
  const [isComputerOpen, setComputerOpen] = createSignal(false);
  const [isPicking, setPicking] = createSignal(false);
  const [isFiltering, setFiltering] = createSignal(false);
  const [isSearching, setSearching] = createSignal(false);
  const [query, setQuery] = createSignal("");
  /** The search looks past the project filter, since the person asked it to. */
  const [isEverywhere, setEverywhere] = createSignal(false);
  /** The list is scrolled: a hairline under the top bar says rows pass beneath it. */
  const [isScrolled, setScrolled] = createSignal(false);
  let list: HTMLElement | undefined;
  // Photos and files for a new session's first message (ui/thread/attachments.tsx); files only where this
  // computer's sessions take them, a new session running the same Afar.
  const isLinked = () => remote.connection() === "live";
  const attachments = createAttachments({
    photos: isLinked,
    files: () => (remote.sessions().some(s => s.hasFiles) ? isLinked() : undefined),
  });
  const drop = fileDrop(attachments, () => isLinked() && !isSearching());

  const [now, setNow] = createSignal(Date.now());
  const timer = setInterval(() => setNow(Date.now()), 10_000);
  onCleanup(() => clearInterval(timer));
  const reach = () => reachState(remote.connection(), remote.linkTimes(), now(), navigator.onLine);

  const load = () => {
    remote.loadProjects();
    remote.loadConversations();
  };
  onMount(load);
  // Opened from a Home Screen shortcut: New session picks the folder, Open last session goes to its thread.
  onMount(() => {
    const shortcut = takeShortcut();
    if (shortcut === "new") setPicking(true);
    const last = shortcut === "last" ? lastThread(activeRoom()) : undefined;
    if (last) navigate({ name: "thread", sessionId: last });
  });
  // The computer woke, or another one is shown: its lists are asked for again, and a folder picked on another goes.
  // A memo, so only a change asks: reach() reads the time of the last word heard, which every answer moves, and each
  // run of a plain `on` would ask again, an endless round of lists while the home screen shows.
  const isLive = createMemo(() => reach() === "live");
  createEffect(on(isLive, live => live && load(), { defer: true }));
  createEffect(on(activeRoom, () => {
    setPicked(undefined);
    load();
  }, { defer: true }));

  // Most recently used first; the first one open until the person opens or closes any.
  const isExpanded = (g: ProjectGroup) => expanded()?.has(g.key) ?? g.key === listedGroups()[0]?.key;
  const toggle = (g: ProjectGroup) => {
    const next = new Set(expanded() ?? (listedGroups()[0] ? [listedGroups()[0]!.key] : []));
    if (next.has(g.key)) next.delete(g.key);
    else next.add(g.key);
    setExpanded(next);
  };
  const shared = createMemo(() => sharedNames(groups()));
  const target = () => picked() ?? targets()[0];
  const targetOf = (g: ProjectGroup): StartTarget | undefined => targets().find(x => x.path === g.path);

  // The computer is asked for older matches once typing pauses.
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  createEffect(on(query, q => {
    clearTimeout(searchTimer);
    setSearchAll(new Set<string>());
    searchTimer = setTimeout(() => remote.searchConversations(q, isEverywhere()), SEARCH_PAUSE_MS);
  }, { defer: true }));
  onCleanup(() => clearTimeout(searchTimer));
  const closeSearch = () => {
    setSearching(false);
    setQuery("");
    setEverywhere(false);
    remote.searchConversations("");
  };
  const found = createMemo(() => {
    const result = remote.foundConversations();
    if (result.query !== query().trim()) return [];
    // Only the computer's matches: each with its live session's state where one has it.
    const ids = new Set(result.conversations.map(c => c.sessionId));
    return homeEntries(remote.sessions(), result.conversations).filter(e => ids.has(e.id));
  });
  const results = createMemo(() => searchGroups(entries(), found(), query(), remote.projects().projects, remote.projects().home));
  const searchEverywhere = () => {
    setEverywhere(true);
    clearTimeout(searchTimer);
    remote.searchConversations(query(), true);
  };
  const isAsking = () => remote.foundConversations().status === "loading" && query().trim() !== "";

  const isEmpty = () => entries().length === 0 && groups().length === 0;
  // A computer that no longer knows this device lists nothing more: no shape of a list on its way.
  const isListing = () => remote.conversations().status === "loading" && remote.conversations().conversations.length === 0 &&
    remote.connection() !== "gone";

  return (
    <div class="screen home" onDragOver={drop.onDragOver} onDragLeave={drop.onDragLeave} onDrop={drop.onDrop}>
      <Show when={drop.isDragging()}><DropHint /></Show>
      <header class="hbar" classList={{ searching: isSearching() }}>
        <Show when={isSearching()} fallback={
          <>
            <button class="circle" aria-label={t("settings.title")} onClick={() => navigate({ name: "settings" })}>
              <Icon name="gear" size={20} />
            </button>
            <button class="hbar-title" aria-haspopup="dialog" aria-label={t("computers.about", { computer: computer() })} onClick={() => setComputerOpen(true)}>
              <b>{computer()}</b>
              <ConnectionLine />
            </button>
            <button class="circle" aria-label={t("home.search")} onClick={() => setSearching(true)}>
              <Icon name="magnifier" size={19} />
            </button>
          </>
        }>
          <label class="hsearch">
            <Icon name="magnifier" size={17} />
            <input
              ref={el => queueMicrotask(() => el.focus())}
              type="search"
              enterkeyhint="search"
              placeholder={t("home.search")}
              aria-label={t("home.search")}
              value={query()}
              onInput={e => setQuery(e.currentTarget.value)}
              onKeyDown={e => e.key === "Escape" && closeSearch()}
            />
          </label>
          <button class="circle" aria-label={t("home.closeSearch")} onClick={closeSearch}>
            <Icon name="x" size={18} />
          </button>
        </Show>
      </header>
      <LinkPairedBanner />
      <RelayBanner />
      {/* Above the old copy of its sessions: the computer no longer knows this device, and what to do. */}
      <Show when={remote.connection() === "gone" && !isSearching() && !isAllShown()}><PairingGone /></Show>
      <div class="home-notice"><PlainHttpNotice /></div>

      <Show when={!isSearching() && canSwitch()}>
        <div class="chips" role="radiogroup" aria-label={t("computers.title")}>
          <button class="chip" role="radio" aria-checked={isAllShown()} onClick={showAll}>
            <span>{t("computers.all")}</span>
          </button>
          <ByKey each={computerStatuses(now())} key={s => s.room}>
            {status => (
              <button class="chip" role="radio" aria-checked={status().isShown && !isAllShown()} onClick={() => void pickComputer(status().room)}>
                <ComputerDot reach={status().isShown ? reach() : status().reach} />
                <span>{status().name}</span>
                <Show when={status().needs > 0}>
                  <span class="cs-badge" role="img" aria-label={t("computers.needs", { count: status().needs })}>{status().needs}</span>
                </Show>
              </button>
            )}
          </ByKey>
        </div>
      </Show>

      <Show when={!isSearching()}>
        <div class="hfilter">
          <button class="hfilter-chip" classList={{ on: remote.projectFilter().length > 0 }} aria-haspopup="dialog"
            aria-label={t("filter.chip", { label: filterText(remote.projectFilter()) })} onClick={() => setFiltering(true)}>
            <Icon name="funnelSimple" size={16} />
            <span>{filterText(remote.projectFilter())}</span>
            <Icon name="caretDown" size={12} class="pf-caret" />
          </button>
          <Show when={othersActive() > 0}>
            <button class="hfilter-others" aria-haspopup="dialog" onClick={() => setFiltering(true)}>
              <i class="live-dot" aria-hidden="true" />
              <span>{othersText(othersActive())}</span>
            </button>
          </Show>
        </div>
      </Show>

      <main class="hlist" ref={list} classList={{ scrolled: isScrolled() }} onScroll={e => setScrolled(e.currentTarget.scrollTop > 0)}>
        <NeedsElsewhere />
        <Show when={!isAllShown() || isSearching()} fallback={<AllComputers />}>
        <Show when={isSearching() && query().trim()} fallback={
          <Show when={!isEmpty() || isListing()} fallback={
            <div class="hempty">
              <span class="hempty-icon"><Icon name="terminal" size={24} /></span>
              <h2>{t("home.empty.title", { computer: computer() })}</h2>
              <p>{t(reach() === "live" ? "home.empty.bodyLive" : "home.empty.body")}</p>
            </div>
          }>
            <Show when={needs().length}>
              <section aria-labelledby="h-need">
                <h2 id="h-need" class="hlabel need">{t("home.needsYou")}</h2>
                <ByKey each={needs()} key={e => e.id}>{entry => <NeedRow entry={entry()} />}</ByKey>
              </section>
            </Show>
            <Show when={pinned().length}>
              <section aria-labelledby="h-pinned">
                <h2 id="h-pinned" class="hlabel">{t("actions.pinned")}</h2>
                <ByKey each={pinned()} key={e => e.id}>{entry => <EntryRow entry={entry()} />}</ByKey>
              </section>
            </Show>
            <Show when={unpinned().length}>
              <section aria-labelledby="h-recent">
                <h2 id="h-recent" class="hlabel">{t("home.recent")}</h2>
                <ByKey each={recentEntries(unpinned())} key={e => e.id}>{entry => <EntryRow entry={entry()} />}</ByKey>
              </section>
            </Show>
            <section aria-labelledby="h-projects">
              <h2 id="h-projects" class="hlabel">{t("home.projects")}</h2>
              <Show when={!isListing()} fallback={
                <div class="hskel" aria-hidden="true">
                  <For each={[56, 38, 64, 44]}>{width => <div class="hskel-row"><i class="skel" style={{ width: `${width}%` }} /></div>}</For>
                </div>
              }>
                <ByKey each={listedGroups()} key={g => g.key}>
                  {group => (
                    <ProjectSection
                      group={group()}
                      isExpanded={isExpanded(group())}
                      showsFolder={shared().has(group().name)}
                      onToggle={() => toggle(group())}
                      isAll={showingAll().has(group().key)}
                      onAll={() => setShowingAll(keys => new Set([...keys, group().key]))}
                      onNew={targetOf(group()) && (() => openDraft(targetOf(group())!))}
                    />
                  )}
                </ByKey>
                <Show when={remote.conversations().hasMore}>
                  <button class="hrow hmore" disabled={remote.conversations().status === "loading"} onClick={() => remote.loadOlderConversations()}>
                    <Show when={remote.conversations().status === "loading"} fallback={<Icon name="caretDown" size={13} />}>
                      <i class="hspin" aria-hidden="true" />
                    </Show>
                    <span>{t("home.showOlder")}</span>
                  </button>
                </Show>
                <ArchivedEntry class="hrow hmore harchived" />
              </Show>
            </section>
          </Show>
        }>
          <Show when={remote.projectFilter().length}>
            <div class="hscope">
              <Icon name="funnelSimple" size={14} />
              <Show when={!isEverywhere()} fallback={<span>{t("filter.searchEverywhere")}</span>}>
                <span>{t("filter.searchIn", { projects: filterText(remote.projectFilter()) })}</span>
                <button class="hscope-all" onClick={searchEverywhere}>
                  <Icon name="magnifier" size={13} />
                  {t("filter.searchAll")}
                </button>
              </Show>
            </div>
          </Show>
          <Show when={isAsking()}>
            <p class="hasking" role="status"><i class="hspin" aria-hidden="true" />{t("home.searching", { computer: computer() })}</p>
          </Show>
          <Show when={results().length || isAsking()} fallback={
            <div class="hempty">
              <span class="hempty-icon"><Icon name="magnifier" size={22} /></span>
              <p>{t("home.noMatch", { query: query().trim() })}</p>
            </div>
          }>
            <ByKey each={results()} key={g => g.key}>
              {group => (
                <ProjectSection
                  group={group()}
                  isExpanded
                  isFixed
                  showsFolder={sharedNames(results()).has(group().name)}
                  onToggle={() => {}}
                  isAll={searchAll().has(group().key)}
                  onAll={() => setSearchAll(keys => new Set([...keys, group().key]))}
                />
              )}
            </ByKey>
          </Show>
        </Show>
        </Show>
      </main>
      <PullRefresh
        scroller={() => list}
        onRefresh={load}
      />

      {/* Nothing can start on a computer that no longer knows this device: the card above says why. */}
      <Show when={!isSearching() && remote.connection() !== "gone"}>
        <StartComposer
          target={target()}
          text={text()}
          onText={setText}
          onPick={() => setPicking(true)}
          onOpenDraft={openDraft}
          onSend={prompt => {
            setText("");
            openDraft(target()!, prompt, attachments.take());
          }}
          attachments={attachments}
        />
      </Show>

      <ProjectPicker isOpen={isPicking()} targets={targets()} current={target()} onPick={setPicked} onClose={() => setPicking(false)} />
      <ProjectFilterSheet isOpen={isFiltering()} onClose={() => setFiltering(false)} />
      <ComputerSheet isOpen={isComputerOpen()} onClose={() => setComputerOpen(false)} />
      <SessionActionSheet />
      <ArchivedSheet />
      <ActionNotice />
    </div>
  );
}
