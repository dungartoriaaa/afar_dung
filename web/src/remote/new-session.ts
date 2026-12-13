import { createSignal, type Accessor } from "solid-js";
import type { Message } from "@afar/protocol";

import { browsedProject, insideFolder, sessionName } from "../model/folder-name";
import { filterKey, inFilter, pathsKey, type ProjectFilter } from "../model/project-filter";
import type {
  Conversation, ConversationSearch, ConversationsState, FoldersState, OpenResult, OpeningSession, Project, ProjectsState, StartIn,
} from "../model/types";
import type { Outgoing } from "./wire";
import type { Carried } from "./client";
import { newId } from "../model/ids";
import type { StartSettings } from "../model/start-settings";

// Starting a Claude Code session from the phone: which folders the computer offers,
// any folder on it picked one level at a time, and the ask to open one with its
// first prompt; the computer's conversations, a page at a time or by a search,
// and the ask to resume one. A computer whose Afar is older never answers, so
// each ask ends in "no-answer" after a wait. With a project filter, the asks for
// conversations name the chosen projects' paths and the computer sends only theirs;
// an older Afar ignores them and sends every one, narrowed here instead.

const LIST_WAIT_MS = 10_000;
/** How long a filter change waits for more ticks before the computer is asked: quick ticking sends one ask. */
export const FILTER_WAIT_MS = 250;
/** How many filters' lists stay in memory, so a filter picked again shows its list at once. */
const LISTS_KEPT = 6;
/** How long an ask to open or resume a session waits before it counts as late. */
export const OPEN_WAIT_MS = 20_000;
/**
 * How much longer a late ask may still be answered: an idle computer reads the
 * relay once a minute. Meanwhile it waits calmly rather than offering to start
 * the same session a second time.
 */
export const LATE_MS = 120_000;

/**
 * How a new session's first prompt goes. The ask to open it carries text only: a prompt with
 * photos or files goes after it instead (`after`), as the session's first message, with them.
 */
export function firstPrompt(prompt: string | undefined, carried: Carried | undefined, isCarriedWithAsk = false): { withAsk?: string; after?: { text: string } & Carried } {
  const text = prompt?.trim() ?? "";
  // A computer that takes photos and files with the ask gets the words there too: they go as one first message.
  if (carried && (carried.photos.length > 0 || carried.files.length > 0) && !isCarriedWithAsk) return { after: { text, photos: carried.photos, files: carried.files } };
  return text ? { withAsk: text } : {};
}

/** Photos and files sent as parts before a new session's ask, named in it (`session.new` `mediaIds`, `files`). */
export type Attached = { mediaIds?: string[]; files?: { fileId: string; name: string; size: number }[] };

/** The oldest conversation of a list, as the computer orders them (newest first, then by id): where the next page starts. */
export function lastSeen(list: readonly Conversation[]): { before: number; beforeId: string } | undefined {
  let last: Conversation | undefined;
  for (const c of list) if (!last || c.usedAt < last.usedAt || (c.usedAt === last.usedAt && c.sessionId > last.sessionId)) last = c;
  return last && { before: last.usedAt, beforeId: last.sessionId };
}

/** Conversations of two pages as one list, in the computer's order. */
function joined(head: readonly Conversation[], more: readonly Conversation[]): Conversation[] {
  const byId = new Map(head.map(c => [c.sessionId, c]));
  for (const c of more) byId.set(c.sessionId, c);
  return [...byId.values()].sort((a, b) => b.usedAt - a.usedAt || (a.sessionId < b.sessionId ? -1 : a.sessionId > b.sessionId ? 1 : 0));
}

/** Where a new session was asked to open: a folder, or a new folder `name` inside it. */
type Place = { path: string; name?: string };

export const NO_FOLDERS: FoldersState = { status: "idle", folder: "", folders: [], canOpen: false, places: [], truncated: false };

/** The folder or the new folder's parent the person chose, and the new folder's name, as the opening placeholder shows it. */
export function openingFor(places: readonly Project[], path: string, name?: string, at = Date.now()): OpeningSession {
  const place = places.find(p => p.path === path);
  if (name === undefined) return { name: place?.name ?? path, folder: place?.folder ?? path, at };
  return { name, folder: insideFolder(place?.folder ?? path, name), at };
}

/** A resumed conversation, as the opening placeholder shows it until its session is listed. */
export function openingOf(conversation: Conversation, at = Date.now()): OpeningSession {
  return { name: sessionName(conversation), folder: conversation.folder, at };
}

/** The computer's answer as the folder picker shows it. */
export function foldersFrom(m: Extract<Message, { type: "folders.list" }>): FoldersState {
  return {
    status: m.reason ? "unreadable" : "ready",
    ...(m.path && { path: m.path }),
    folder: m.folder,
    folders: m.folders.map(f => ({ ...f })),
    ...(m.parent !== undefined && { parent: m.parent }),
    ...(m.isTrusted !== undefined && { isTrusted: m.isTrusted }),
    canOpen: m.canOpen === true,
    places: (m.places ?? []).map(p => ({ ...p })),
    truncated: m.truncated === true,
  };
}

/** Conversations kept with the cache: about the first page the computer sends. */
const CONVERSATIONS_KEPT = 30;
const NO_SEARCH: ConversationSearch = { status: "idle", query: "", conversations: [] };

/**
 * The computer's projects and newest conversations as last listed, kept with the cache so the lists show at once.
 * `filterKey`: the project filter the conversations were listed for (model/project-filter.ts); absent for All.
 */
export type KeptLists = { projects?: ProjectsState; conversations?: ConversationsState; filterKey?: string };

const IDLE_LIST: ConversationsState = { status: "idle", conversations: [] };

/** Only the conversations of the filter's projects. */
const narrowed = (list: ConversationsState, filter: ProjectFilter): ConversationsState =>
  ({ ...list, conversations: list.conversations.filter(c => inFilter(filter, c)) });

/**
 * `onOpened` hears of each session the computer opened for this phone, with the
 * prompt sent with the ask, and whether the computer said it took it (`hasPrompt`).
 * `initialFilter`: the projects the conversations are narrowed to, as kept for this computer.
 */
export function newSessionControls(send: (message: Outgoing) => Promise<unknown>,
  onOpened: (sessionId: string, opening: OpeningSession, prompt?: string, hasPrompt?: boolean) => void,
  kept: KeptLists = {}, changed: () => void = () => {}, initialFilter: ProjectFilter = []) {
  const [filter, setFilterNow] = createSignal<ProjectFilter>(initialFilter);
  /** Each filter's conversations as last listed, by filter key ("" for All), the shown filter's apart. */
  const lists = new Map<string, ConversationsState>();
  /** Set once the computer echoed a narrowed ask: an answer without the echo is then a late All list, not an older Afar's. */
  let echoes = false;
  /** With an older Afar narrowed here: where its next page starts, past the conversations the filter left out. */
  let wholeFrom: { before: number; beforeId: string } | undefined;
  let filterTimer: ReturnType<typeof setTimeout> | undefined;
  if (kept.conversations) remember(kept.filterKey ?? "", { ...kept.conversations, status: "ready" });
  // As last listed until the computer answers again; each list still asks when it opens.
  const [projects, setProjects] = createSignal<ProjectsState>(kept.projects ? { ...kept.projects, status: "ready" } : { status: "idle", projects: [], parents: [] });
  const [folders, setFolders] = createSignal<FoldersState>(NO_FOLDERS);
  const [conversations, setConversations] = createSignal<ConversationsState>(shownFor(initialFilter) ?? IDLE_LIST);
  const [found, setFound] = createSignal<ConversationSearch>(NO_SEARCH);
  const waiters = new Map<string, (result: OpenResult) => void>();
  /** What each ask's placeholder shows, worked out when the computer answers, and the prompt it went with. */
  const pending = new Map<string, { opening: () => OpeningSession; prompt?: string; place?: Place }>();
  /** Sessions already listed, so a new one in a folder not among the projects asks for them again once. */
  let listed: Set<string> | undefined;
  let listTimer: ReturnType<typeof setTimeout> | undefined;
  let conversationsTimer: ReturnType<typeof setTimeout> | undefined;
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  /** Where the last ask for older conversations started, and whether its page is still to come. */
  let older: { before: number; beforeId: string; isWaiting: boolean } | undefined;
  /** The last new session ask with no answer: sent again unchanged, it goes under the same id, which the computer remembers. */
  let unanswered: { key: string; requestId: string } | undefined;
  let foldersTimer: ReturnType<typeof setTimeout> | undefined;
  /** Only the newest listing asked for is shown: a quick tap further must not be undone by a late answer. */
  let foldersAsk: string | undefined;

  /** Keeps the last list while it reloads. */
  function load(): void {
    setProjects(state => ({ ...state, status: "loading" }));
    clearTimeout(listTimer);
    listTimer = setTimeout(() => setProjects(state => (state.status === "loading" ? { ...state, status: "no-answer" } : state)), LIST_WAIT_MS);
    void send({ type: "projects.get" });
  }

  /** The chosen projects' paths, which an ask names to be narrowed to them; nothing with All. */
  function chosenPaths(): { paths?: string[] } {
    return filter().length > 0 ? { paths: filter().map(p => p.path) } : {};
  }

  /** A filter's list for later, the All list always among those kept. */
  function remember(key: string, list: ConversationsState) {
    lists.delete(key);
    lists.set(key, list);
    for (const old of lists.keys()) if (lists.size > LISTS_KEPT && old !== "") lists.delete(old);
  }

  /** What a filter's list shows before the computer answers: its own last list, else the All list narrowed here. */
  function shownFor(next: ProjectFilter): ConversationsState | undefined {
    const own = lists.get(filterKey(next));
    if (own) return own;
    const all = lists.get("");
    return all && narrowed(all, next);
  }

  /**
   * Narrows the lists to the chosen projects (none: All). The list shows at once from what the phone holds;
   * the computer is asked once the ticking stops, a search under way too.
   */
  function setFilter(next: ProjectFilter): void {
    const before = filterKey(filter());
    setFilterNow(next);
    if (filterKey(next) === before) return;
    if (conversations().status !== "idle") remember(before, conversations());
    older = undefined;
    wholeFrom = undefined;
    clearTimeout(conversationsTimer);
    setConversations({ ...(shownFor(next) ?? IDLE_LIST), status: "loading" });
    if (found().query && !found().isEverywhere) setFound(state => ({ ...narrowed(state, next), query: state.query, status: "loading" }));
    clearTimeout(filterTimer);
    filterTimer = setTimeout(() => {
      loadConversations();
      const { query, isEverywhere } = found();
      if (query && !isEverywhere) search(query);
    }, FILTER_WAIT_MS);
    changed();
  }

  /** The computer's conversations, newest first; the last list stays while it reloads. */
  function loadConversations(): void {
    older = undefined;
    waitForConversations();
    void send({ type: "conversations.get", ...chosenPaths() });
  }

  /** The page after the oldest conversation shown, added under the list. */
  function loadOlder(): void {
    const { conversations: list, hasMore, status } = conversations();
    const from = wholeFrom ?? lastSeen(list);
    if (!hasMore || !from || status === "loading") return;
    older = { ...from, isWaiting: true };
    waitForConversations();
    void send({ type: "conversations.get", ...chosenPaths(), ...from });
  }

  function waitForConversations() {
    setConversations(state => ({ ...state, status: "loading" }));
    clearTimeout(conversationsTimer);
    conversationsTimer = setTimeout(
      () => setConversations(state => (state.status === "loading" ? { ...state, status: "no-answer" } : state)), LIST_WAIT_MS);
  }

  /**
   * Asks the computer for its conversations whose title or folder holds `query`, in the filter's projects
   * unless `isEverywhere`; an empty one clears the search.
   */
  function search(query: string, isEverywhere = false): void {
    const q = query.trim();
    clearTimeout(searchTimer);
    if (!q) {
      setFound(NO_SEARCH);
      return;
    }
    // The matches of the same search stay while it is asked again, narrowed when the ask is.
    setFound(state => ({
      status: "loading", query: q,
      conversations: state.query !== q ? [] : isEverywhere ? state.conversations : narrowed(state, filter()).conversations,
      ...(isEverywhere && { isEverywhere: true }),
    }));
    searchTimer = setTimeout(() => setFound(state => (state.query === q && state.status === "loading" ? { ...state, status: "no-answer" } : state)), LIST_WAIT_MS);
    void send({ type: "conversations.get", query: q, ...(!isEverywhere && chosenPaths()) });
  }

  /**
   * A search's answer, when it answers the search shown: the same text, asked across all projects or within the
   * same filter. An older Afar's answer to a narrowed search holds every project's matches, narrowed here.
   */
  function takeFound(message: Extract<Message, { type: "conversations.list" }>) {
    const ask = found();
    const isNarrowed = !ask.isEverywhere && filter().length > 0;
    if (message.query !== ask.query) return;
    if (message.paths ? !isNarrowed || pathsKey(message.paths) !== filterKey(filter()) : isNarrowed && echoes) return;
    clearTimeout(searchTimer);
    const list = { status: "ready", conversations: message.conversations.map(c => ({ ...c })) } as const;
    setFound({ ...(isNarrowed && !message.paths ? narrowed(list, filter()) : list), query: ask.query, ...(ask.isEverywhere && { isEverywhere: true }) });
  }

  /**
   * A page of the list. An answer for another filter is kept for when that filter shows again; one without the echo
   * of a narrowed ask is a late All list (from a computer that echoes) or an older Afar's whole list, narrowed here.
   * An older page, said to be one by the ask it echoes (by its times, from a computer that echoes none), goes under
   * the list when it answers the last ask for one; any other is stale. The newest page replaces the list, and leaves
   * an older page still to come waiting.
   */
  function takeConversations(message: Extract<Message, { type: "conversations.list" }>) {
    const list = message.conversations.map(c => ({ ...c }));
    const shown = filterKey(filter());
    const key = message.paths ? pathsKey(message.paths) : "";
    const isWhole = key === "" && shown !== "" && !echoes;
    const page: ConversationsState = { status: "ready", conversations: list, ...(message.hasMore && { hasMore: true }) };
    if (key !== shown && !isWhole) {
      if (message.before === undefined) remember(key, page);
      return;
    }
    const isOlder = message.before !== undefined || (older !== undefined && list.every(c => c.usedAt <= older!.before));
    const mine = isWhole ? narrowed(page, filter()).conversations : list;
    if (!isOlder) {
      if (isWhole) remember("", page);
      wholeFrom = isWhole ? lastSeen(list) : undefined;
      if (!older?.isWaiting) clearTimeout(conversationsTimer);
      setConversations({ ...page, status: older?.isWaiting ? "loading" : "ready", conversations: mine });
      changed();
      return;
    }
    if (!older || (message.before !== undefined && (message.before !== older.before || message.beforeId !== older.beforeId))) return;
    older.isWaiting = false;
    if (isWhole) wholeFrom = lastSeen(list) ?? wholeFrom;
    clearTimeout(conversationsTimer);
    setConversations(state => ({ status: "ready", conversations: joined(state.conversations, mine), ...(message.hasMore && { hasMore: true }) }));
  }

  /** The folders inside `path`, or without it where to start; `folder` shows as its name meanwhile. */
  function browse(path?: string, folder = path ?? ""): void {
    const requestId = newId();
    foldersAsk = requestId;
    setFolders({ ...NO_FOLDERS, status: "loading", ...(path !== undefined && { path }), folder });
    clearTimeout(foldersTimer);
    foldersTimer = setTimeout(() => setFolders(state => (foldersAsk === requestId && state.status === "loading" ? { ...state, status: "no-answer" } : state)), LIST_WAIT_MS);
    void send({ type: "folders.get", requestId, ...(path !== undefined && { path }) });
  }

  /**
   * Sends the ask under `requestId` and resolves with its answer, a late one
   * too, or with "no-answer" once OPEN_WAIT_MS and LATE_MS have passed.
   */
  function ask(requestId: string, message: Outgoing, opening: () => OpeningSession, prompt: string | undefined, place?: Place): Promise<OpenResult> {
    return new Promise<OpenResult>(resolve => {
      const timer = setTimeout(() => settle(requestId, { reason: "no-answer" }), OPEN_WAIT_MS + LATE_MS);
      waiters.set(requestId, result => {
        clearTimeout(timer);
        resolve(result);
      });
      pending.set(requestId, { opening, ...(prompt && { prompt }), ...(place && { place }) });
      void send(message);
    });
  }

  /**
   * A new session in `path` (in a new folder `name` inside it), which runs `prompt` as soon as Claude Code starts,
   * under the computer's account `account` where named, with the `settings` picked, in `environment` where named.
   * Claude Desktop starts it under its own sign-in, so no account goes with it. The same ask sent again after
   * no answer goes under the same id, so the computer opens it once. Its placeholder counts from the tap.
   */
  async function open(path: string, name?: string, trust?: boolean, prompt?: string, account?: string,
    settings: StartSettings = {}, environment?: StartIn, attached: Attached = {}): Promise<OpenResult> {
    const named = environment === "desktop" ? undefined : account;
    const key = JSON.stringify([path, name ?? null, prompt ?? null, named ?? null, settings, environment ?? null, attached]);
    const requestId = unanswered?.key === key ? unanswered.requestId : newId();
    unanswered = undefined;
    const at = Date.now();
    const result = await ask(requestId, {
      type: "session.new", requestId, path, ...(name !== undefined && { name }), ...(trust && { trust }), ...(prompt && { prompt }),
      ...(named && { account: named }), ...(environment && { environment }), ...settings,
      ...(attached.mediaIds?.length && { mediaIds: attached.mediaIds }), ...(attached.files?.length && { files: attached.files }),
    }, () => openingFor(places(), path, name, at), prompt, { path, ...(name !== undefined && { name }) });
    if ("reason" in result && result.reason === "no-answer") unanswered = { key, requestId };
    return result;
  }

  /**
   * Resumes the conversation by its id alone (the computer finds its folder again), running `prompt` once it starts.
   * `anyway`: the person chose to go on with one the computer said may still run outside Afar.
   */
  function resume(conversation: Conversation, trust?: boolean, prompt?: string, anyway?: boolean): Promise<OpenResult> {
    const { sessionId } = conversation;
    const requestId = newId();
    return ask(requestId, { type: "session.resume", requestId, sessionId, ...(trust && { trust }), ...(prompt && { prompt }), ...(anyway && { anyway }) },
      () => openingOf(conversation), prompt);
  }

  function settle(requestId: string, result: OpenResult) {
    const waiter = waiters.get(requestId);
    waiters.delete(requestId);
    pending.delete(requestId);
    waiter?.(result);
  }

  /**
   * A session opened in a folder not listed yet (a new one, or one picked on the computer) is a project from now on,
   * as the computer keeps it (launch/remembered.ts): listed here at once, then as the computer lists it.
   */
  function keepPlace(place: Place, opening: OpeningSession) {
    const path = place.name === undefined ? place.path : insideFolder(place.path, place.name);
    const state = projects();
    const isKnown = state.projects.some(p => p.path === path || p.folder === opening.folder) || state.home?.path === path;
    if (!isKnown) {
      setProjects({ ...state, projects: [{ path, folder: opening.folder, name: opening.name, usedAt: Date.now(), isTrusted: true }, ...state.projects] });
      changed();
    }
    load();
  }

  /**
   * The sessions listed now: one that is new since the last list (another device started it) in a folder the
   * projects do not hold yet asks for them again, so that folder stays listed once its session goes.
   */
  function noticeSessions(sessions: readonly { id: string; folder: string }[]) {
    const isFirst = listed === undefined;
    const known = listed ?? new Set<string>();
    listed = new Set(sessions.map(s => s.id));
    if (isFirst || projects().status !== "ready") return;
    const state = projects();
    const folders = new Set([...state.projects.map(p => p.folder), ...(state.home ? [state.home.folder, "~"] : [])]);
    if (sessions.some(s => !known.has(s.id) && !folders.has(s.folder))) load();
  }

  /** Everything the phone can name a folder by: its rows, the folders conversations ran in, and the folder being browsed. */
  function places(): Project[] {
    const browsed = browsedProject(folders());
    const ran = conversations().conversations.flatMap(c => (c.path ? [{ path: c.path, folder: c.folder, name: sessionName({ title: "", folder: c.folder }) }] : []));
    return [...projects().projects, ...projects().parents, ...ran, ...(browsed ? [browsed] : [])];
  }

  /** Takes the answers to these asks; false for any other message. */
  function receive(message: Message): boolean {
    if (message.type === "projects.list") {
      clearTimeout(listTimer);
      setProjects({
        status: "ready", projects: message.projects.map(p => ({ ...p })), parents: (message.parents ?? []).map(p => ({ ...p })),
        ...(message.home && { home: { ...message.home } }),
        ...(message.settings && { settings: message.settings.map(r => ({ ...r })) }),
        ...(message.startsWithFiles && { startsWithFiles: true }),
      });
      changed();
      // A computer that names no home folder predates conversations too (both came in one version):
      // their placeholder rows go now rather than after the wait for an answer that will not come.
      if (!message.home) setConversations(state => (state.status === "loading" ? { ...state, status: "no-answer" } : state));
      return true;
    }
    if (message.type === "conversations.list") {
      if (message.paths) echoes = true;
      // A search's answer names its search; a late one for an older search is dropped.
      if (message.query === undefined) takeConversations(message);
      else takeFound(message);
      return true;
    }
    if (message.type === "folders.list") {
      if (message.requestId === foldersAsk) {
        clearTimeout(foldersTimer);
        setFolders(foldersFrom(message));
      }
      return true;
    }
    if (message.type === "session.opened") {
      const ask = pending.get(message.requestId);
      // The placeholder is in place before the phone navigates to the thread.
      if (ask && waiters.has(message.requestId)) onOpened(message.sessionId, ask.opening(), ask.prompt, message.hasPrompt === true);
      if (ask?.place) keepPlace(ask.place, ask.opening());
      settle(message.requestId, { sessionId: message.sessionId });
      return true;
    }
    if (message.type === "session.refused") {
      settle(message.requestId, { reason: message.reason });
      return true;
    }
    return false;
  }

  /** A conversation deleted or archived on the computer leaves every list this phone holds, its search's matches too. */
  function drop(sessionId: string): void {
    const without = <T extends ConversationsState | ConversationSearch>(list: T): T =>
      (list.conversations.some(c => c.sessionId === sessionId) ? { ...list, conversations: list.conversations.filter(c => c.sessionId !== sessionId) } : list);
    for (const [key, list] of lists) lists.set(key, without(list));
    setConversations(without);
    setFound(without);
    changed();
  }

  /** What the cache keeps: the lists the computer gave, the shown filter's conversations, their first page only. */
  function keep(): KeptLists {
    const list = conversations();
    const first = list.conversations.slice(0, CONVERSATIONS_KEPT);
    const key = filterKey(filter());
    return {
      ...(projects().status !== "idle" && { projects: projects() }),
      ...(list.status !== "idle" && { conversations: { status: "ready", conversations: first, ...((list.hasMore || list.conversations.length > first.length) && { hasMore: true }) } }),
      ...(list.status !== "idle" && key && { filterKey: key }),
    };
  }

  return {
    keep, drop,
    projects: projects as Accessor<ProjectsState>, folders: folders as Accessor<FoldersState>,
    conversations: conversations as Accessor<ConversationsState>, load, loadConversations, loadOlder, browse, open, resume, receive, noticeSessions,
    found: found as Accessor<ConversationSearch>, search, filter: filter as Accessor<ProjectFilter>, setFilter,
  };
}
