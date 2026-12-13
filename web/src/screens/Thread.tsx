import { Match, Show, Switch, createEffect, createMemo, createSignal, on, onCleanup, onMount, untrack } from "solid-js";

import { diffOf, hasPanelChoice, isDesktop, markSeenIn, modKey, openDiff, panelOf, panelWidth, setPanelOf } from "../app/desktop";
import { ChangeOpener, ChangesView } from "../ui/thread/ChangesCard";
import { sessionChanges } from "../model/session-changes";
import { activeRoom, remote } from "../app/remote";
import { rememberThread } from "../app/shortcuts";
import { back, navigate } from "../app/router";
import { isKeptAwake, keepAwakeWhile } from "../app/wake-lock";
import { t } from "../i18n";
import type { PhotoDraft } from "../model/photos";
import { baseName, projectPath, type FileDraft } from "../model/files";
import { FilePreview } from "../ui/files/FilePreview";
import { FilesPanel } from "../ui/files/FilesPanel";
import { FileOpener } from "../ui/thread/file-opener";
import { Sheet } from "../ui/Sheet";
import { hasKeyboardOverlay } from "../ui/dialog-focus";
import "../styles/files.css";
import { WorkingMark } from "../ui/Mark";
import { Icon } from "../ui/Icon";
import { Composer, type QueueEditor } from "../ui/thread/Composer";
import { QueuedBubbles } from "../ui/thread/QueuedBubbles";
import { DecisionDock } from "../ui/thread/DecisionDock";
import { HandOffSheet } from "../ui/thread/HandOffSheet";
import { SessionDetails, SessionSheet } from "../ui/thread/SessionSheet";
import { SidePanel, type PanelTabInfo } from "../ui/desktop/SidePanel";
import { StatusLine } from "../ui/desktop/StatusLine";
import { EnvironmentPanel } from "../ui/desktop/EnvironmentPanel";
import { choiceKey, type PanelTab } from "../model/desk";
import type { Decision, SessionSettings } from "../model/types";
import { pillText } from "../ui/thread/setting-labels";
import { SlashSheet } from "../ui/thread/SlashSheet";
import { withChanges } from "../model/changes";
import { foldTurns, lastTurnHead, startsTurn, turnUnderWay } from "../model/turns";
import { groupSteps, stepsId } from "../model/step-groups";
import { emptyThread } from "../model/empty-thread";
import { lastBesideCard } from "../model/tasks";
import { sessionName } from "../model/folder-name";
import { threadState } from "../model/resume";
import { HISTORY_MOST, type AgentKnown, type FileEntry, type ImageRef, type SentFile, type ThreadItem } from "../model/types";
import { StepDetails } from "../ui/thread/step-details";
import { previewOf } from "../app/photos";
import { ImageViewer } from "../ui/thread/ImageViewer";
import { ThreadImages, viewerEntries } from "../ui/thread/thread-images";
import { Elapsed } from "../ui/thread/ThreadItems";
import { workingSince } from "../model/working-since";
import { AgentsBar } from "../ui/thread/AgentsBar";
import { workSummary } from "../ui/thread/work-summary";
import { AgentList, AgentsSheet } from "../ui/thread/AgentsSheet";
import { AgentDetailView, AgentSheet, type AgentSource } from "../ui/thread/AgentSheet";
import { AgentOpener } from "../ui/thread/agent-opener";
import { agentNav } from "../ui/thread/agent-nav";
import { LimitNotice } from "../ui/thread/LimitNotice";
import { OpeningNotice } from "../ui/thread/OpeningNotice";
import { ThreadRows } from "../ui/thread/ThreadRows";
import { threadScroll, type RowLocator } from "../ui/thread/thread-scroll";
import { stopReading } from "../ui/thread/read-aloud";
import { OpenRowsContext, openRows } from "../ui/thread/open-rows";
import { newMessages } from "../model/thread-place";
import { ThreadTitle } from "../ui/thread/ThreadTitle";
import { resumeControls } from "../ui/home/resume";
import { ActiveNote, ReadOnlyNote, ResumeDock, WindowlessNote } from "../ui/home/ResumeDock";
import { GoneNote } from "../ui/PairingGone";
import { StartingLine } from "../ui/StartingLine";
import { SendStates } from "../ui/thread/SendMark";
import { typedMode } from "../ui/thread/mode-switch";
import { newestOwn } from "../model/send-state";
import { PullRefresh } from "../ui/PullRefresh";
import { RefreshButton } from "../ui/desktop/RefreshButton";
import { watchStall } from "../app/freshness";
import "../styles/home.css";
import "../styles/sessions.css";
import "../styles/thread.css";

/** What Continue sends after a limit resets: the word people type in Claude Code. */
const CONTINUE_PROMPT = "continue";
/** How long "Session started" stays under a session this phone started, unless Claude's turn shows first. */
const STARTED_SHOWN_MS = 4_000;
/** How long an empty thread shows placeholder rows while its history is on the way. */
const HISTORY_WAIT_MS = 6_000;
/** How long an empty thread shows its skeleton before it also says what it waits for. */
const LOADING_SAID_MS = 1_200;
/** From this width the Files panel sits beside the thread; below it, it is a sheet. */
const WIDE = "(min-width: 1000px)";

/** Whether the window is wide enough for a side pane, as it changes. */
function wideWindow() {
  const query = matchMedia(WIDE);
  const [isWide, setWide] = createSignal(query.matches);
  const onChange = () => setWide(query.matches);
  query.addEventListener("change", onChange);
  onCleanup(() => query.removeEventListener("change", onChange));
  return isWide;
}

/** One session, read like Claude Code's transcript, with the dock and composer below. */
export function Thread(props: { sessionId: string }) {
  const view = remote.open(props.sessionId);
  onCleanup(() => view.close());
  keepAwakeWhile(isKeptAwake);
  rememberThread(activeRoom(), props.sessionId);
  const openedEmpty = view.items().length === 0;
  const [isWaitingHistory, setWaitingHistory] = createSignal(openedEmpty);
  const historyTimer = setTimeout(() => setWaitingHistory(false), HISTORY_WAIT_MS);
  // The skeleton alone for a moment; then it says what it waits for.
  const [isLoadingShown, setLoadingShown] = createSignal(false);
  const loadingTimer = setTimeout(() => setLoadingShown(true), LOADING_SAID_MS);
  onCleanup(() => {
    clearTimeout(historyTimer);
    clearTimeout(loadingTimer);
  });
  const session = createMemo(() => remote.sessions().find(s => s.id === props.sessionId));
  const computer = () => remote.computer()?.name ?? "";
  // Looked at while open and as it is left, so its unread mark (the sidebar's, the home rows') clears for good.
  const seenRoom = activeRoom();
  const lookedAt = () => Math.max(Date.now(), session()?.updatedAt ?? 0, session()?.activeAt ?? 0,
    remote.conversations().conversations.find(c => c.sessionId === props.sessionId)?.usedAt ?? 0);
  createEffect(() => markSeenIn(seenRoom, props.sessionId, lookedAt()));
  onCleanup(() => markSeenIn(seenRoom, props.sessionId, untrack(lookedAt)));
  onCleanup(stopReading);
  // And on the person's other devices: the computer keeps how far it was seen, by its own clock.
  createEffect(() => {
    const at = session()?.activeAt;
    if (at !== undefined && at > (session()?.seenAt ?? 0)) remote.markSeen(props.sessionId, at);
  });
  // Asked for from this phone, not in the session list yet.
  const opening = () => (session() ? undefined : view.opening());
  const isWorking = () => session()?.state === "working";
  watchStall(isWorking, () => [view.items(), session()?.updatedAt]);
  // Started from this phone and now listed: "Session started" until Claude's turn shows, or a few seconds.
  const [startedAt, setStartedAt] = createSignal<number>();
  createEffect(on(opening, (now, before) => {
    if (!before || now) return;
    setStartedAt(Date.now());
    const timer = setTimeout(() => setStartedAt(undefined), STARTED_SHOWN_MS);
    onCleanup(() => clearTimeout(timer));
  }, { defer: true }));
  // When this turn began, for the "Thinking 12s" count under the thread, as Claude Code counts it.
  const [seenWorkingAt, setSeenWorkingAt] = createSignal<number>();
  createEffect(on(isWorking, working => setSeenWorkingAt(working ? Date.now() : undefined)));
  const since = () => workingSince(view.items(), seenWorkingAt());
  // A turn's Changes card shows once it is over: neither working nor waiting on a decision.
  const changeCards = new Map<string, Extract<ThreadItem, { kind: "changes" }>>();
  const isTurnOpen = () => session()?.state === "working" || session()?.state === "waiting";
  // The last turn under way: one that ended stays ended until the next turn's row comes (model/turns.ts).
  const underWay = turnUnderWay();
  // Not while a history page arrives over the rows shown: its rows so far say nothing of the turn, and read as one
  // under way they would open the ended turn the rows held on screen show folded. Only once the page has started
  // (isLoading), not while an older one is merely asked for: the rows are whole then, and a turn ending meanwhile
  // must fold, end and show its Changes card at once, as its working line goes; held back until the page came, the
  // line's room went first and pulled the rows read down by it.
  const isPageComing = () => view.history().isLoading;
  const isLastTurnOpen = createMemo<boolean>(was => (was !== undefined && isPageComing() ? was : underWay(view.items(), isTurnOpen())));
  const rows = createMemo(() => withChanges(view.items(), isLastTurnOpen(), session()?.folder, changeCards));
  // While history arrives over rows already shown, they stay on screen; it then swaps in whole.
  /** The image the full-screen viewer opened at, while it is open. */
  const [viewing, setViewing] = createSignal<string>();
  const images = { image: (ref: ImageRef) => remote.image(props.sessionId, ref), open: setViewing };
  // Held only once the page has started (isLoading): an older page merely asked for leaves the rows whole, and held
  // then, a turn ending meanwhile showed its Changes card only once that page came. A thread with no rows yet keeps
  // its skeleton meanwhile: shown as they came, the rows ran past under the view following their end.
  const shown = createMemo<ThreadItem[]>(held => (view.history().isLoading ? held : rows()), []);
  // What the rows show is read from the rows shown, so a thread read again changes nothing on screen meanwhile.
  /** The newest message of this phone's that the computer has: it alone shows a check. */
  const newestMine = createMemo(() => newestOwn(shown()));
  // Finished turns fold their work into one line, as Codex reads them; the one under way shows every step.
  const folds = new Map<string, ThreadItem>();
  // A turn that ends while any of its work is on screen keeps it as it came: folding it would pull the rows
  // read from under the reader. Kept by the turn's first row, so a resync draws it the same.
  const keptTurns = new Set<string>();
  let liveTurn: string | undefined;
  /** How the rows are found on screen, once drawn (ui/thread/ThreadRows.tsx). */
  let locator: RowLocator | undefined;
  const isKept = (headId: string, work: readonly ThreadItem[]) => {
    if (keptTurns.has(headId)) return true;
    if (headId !== liveTurn) return false;
    liveTurn = undefined;
    // Asked as the turn ends, before its fold is drawn: the rows measured are still where they were read. A step
    // is drawn in its run's line, which has the id of the run's first step.
    if (!work.some(row => locator?.isOnScreen(row.id) || locator?.isOnScreen(stepsId(row.id)))) return false;
    keptTurns.add(headId);
    return true;
  };
  /** Runs of tool rows, each drawn as one line that opens to them (model/step-groups.ts). */
  const runs = new Map<string, ThreadItem>();
  const drawn = createMemo(() => {
    const items = shown();
    const isOpen = isLastTurnOpen();
    if (isOpen) liveTurn = lastTurnHead(items);
    return groupSteps(foldTurns(items, isOpen, folds, isKept), runs);
  });
  /** The rows the person opened, kept by id through folds and resyncs. */
  const opened = openRows();
  /** What shows while no rows do (model/empty-thread.ts). */
  const isGone = () => remote.connection() === "gone";
  const empty = () => emptyThread({ hasRows: shown().length > 0, isOpening: !!opening(), isWaiting: isWaitingHistory(), openedEmpty,
    isRead: view.history().isRead, isGone: isGone() });
  // A running tool row already shows the working mark and its time; the turn's task card may sit below it. Drawn
  // in a run's line above thoughts that came after it, it is not at the end: the working line says what runs.
  const isStepRunning = () => {
    const last = lastBesideCard(drawn());
    return (last?.kind === "step" && last.status === "running") || (last?.kind === "steps" && last.items.some(step => step.status === "running"));
  };
  /** The working line has nothing to say a running tool row does not, unless the session compacts. */
  const isLineQuiet = () => isStepRunning() && !session()?.compacting;
  /** The turn's checklist card ends the rows drawn: the working line under it keeps its room while a step runs. */
  const isCardLast = () => drawn().at(-1)?.kind === "tasks";
  const [draft, setDraft] = createSignal("");
  // Not running (a closed conversation, an ended session): read only, and its composer resumes it.
  const resume = resumeControls({ sessionId: props.sessionId, session, opening, onGiveBack: setDraft });
  const titleState = () => threadState({ live: session()?.state, isStarting: !!opening() || resume.startingAt() !== undefined,
    isClosed: resume.isClosed(), isActive: resume.isActive() });
  const [sheet, setSheet] = createSignal<"session" | "commands" | "handOff" | "agents" | "agent">();
  // The agent open, and the way back from it.
  const nav = agentNav();
  // On a desktop window agents open in the side panel's Agents tab, not in sheets.
  const openAgent = (agentId: string, known?: AgentKnown, fromList = false) => {
    nav.open({ id: agentId, ...(known && { known }) }, fromList);
    if (isDesktop()) setPanelOf(props.sessionId, "agents");
    else setSheet("agent");
  };
  const runningAgents = () => view.agents().filter(agent => agent.status === "running").length;
  const runningCommands = () => (view.background?.() ?? []).filter(task => task.status === "running").length;
  /** The desktop's work pill: what works in the background besides the turn, empty when nothing does. */
  const workText = () => workSummary(runningAgents(), runningCommands());
  const openAgents = () => {
    if (!isDesktop()) return setSheet("agents");
    nav.clear();
    setPanelOf(props.sessionId, "agents");
  };
  const agentById = (agentId: string) => view.agents().find(agent => agent.id === agentId);
  const agents = {
    open: openAgent,
    idFor: (stepId: string) => view.agents().find(agent => agent.stepId === stepId)?.id,
    status: (agentId: string) => agentById(agentId)?.status,
  };
  const agentSource: AgentSource = {
    detail: agentId => remote.agent(props.sessionId, agentId),
    summary: agentById,
    refresh: (agentId, isFull) => remote.refreshAgent(props.sessionId, agentId, isFull),
    stepDetail: (agentId, stepId) => remote.stepDetail(props.sessionId, stepId, agentId),
    open: (agentId, known) => nav.push({ id: agentId, known }),
  };
  const closeAgent = () => {
    nav.clear();
    setSheet(undefined);
  };
  // The computer has more than one account: this session may continue on another.
  const canHandOff = () => remote.accounts().length > 1 && session() !== undefined;
  // The sheet gives back its history entry first; going to the resumed session meanwhile would lose it.
  const jumpTo = (sessionId: string) => {
    addEventListener("popstate", () => navigate({ name: "thread", sessionId }), { once: true });
    setSheet(undefined);
  };
  // Hidden on the computer (/afar hide) while open here: the thread leaves with it,
  // after an open sheet has given back its history entry.
  createEffect(on(session, (now, before) => {
    if (!before || now) return;
    if (!sheet()) return back();
    addEventListener("popstate", () => back(), { once: true });
    setSheet(undefined);
  }, { defer: true }));
  const readSettings = remote.settings(props.sessionId);
  const settings = createMemo((before: SessionSettings | undefined): SessionSettings => {
    const next = readSettings();
    if (!before || before.rows === next.rows) return next;
    // An unchanged row keeps its menu, keyboard focus and confirmation while an unrelated update arrives.
    const rows = next.rows.map(row => {
      const old = before.rows.find(candidate => candidate.key === row.key);
      return old && JSON.stringify(old) === JSON.stringify(row) ? old : row;
    });
    return { ...next, rows };
  });
  // "Opus 5.5 · High · Default" from the settings the computer offered.
  const pill = () => pillText(settings().rows);
  const stop = () => void remote.stopTurn(props.sessionId);
  // Each opening asks again, so the context and limit meters are current. On a desktop window they show in the side panel.
  const openSession = () => {
    remote.settings(props.sessionId);
    if (isDesktop()) setPanelOf(props.sessionId, "info");
    else setSheet("session");
  };
  /** "/compact keep the plan" runs the command; anything else is a prompt. */
  const submit = (text: string, photos: PhotoDraft[] = [], files: FileDraft[] = [], progress?: (fileId: string, sent: number) => void) => {
    scroll.follow();
    if (resume.takesPrompt()) return void resume.send(text, photos, files);
    const slash = photos.length || files.length ? undefined : /^\/(\S+)\s*([\s\S]*)$/.exec(text);
    // `/plan` alone is the mode menu's Plan, where the computer offers it.
    const mode = slash ? typedMode(slash[1]!, slash[2], settings().rows) : undefined;
    if (mode) return void remote.setConfig(props.sessionId, "permissionMode", mode);
    if (slash) return void remote.runCommand(props.sessionId, slash[1]!, slash[2] || undefined);
    return remote.sendPrompt(props.sessionId, text, photos, files, progress);
  };
  // The project folder beside the thread on a wide window, as a sheet on a phone (docs/phone-app.md).
  const isWide = wideWindow();
  const [isFilesOpen, setFilesOpen] = createSignal(false);
  const hasFiles = () => session()?.hasFiles === true && !resume.isClosed();
  // A session not running here takes files too: they go with the message once it is listed.
  const canAttachFiles = () => (hasFiles() || resume.isAsleep() ? remote.connection() === "live" : undefined);
  // Files dropped on the thread join the composer, as on Claude's desktop app.
  let attach: ((files: File[]) => void) | undefined;
  /** Puts a queued message back in the composer to edit (ui/thread/Composer.tsx). */
  const [queueEditor, setQueueEditor] = createSignal<QueueEditor>();
  const [isDragging, setDragging] = createSignal(false);
  // Any file: pictures go as photos, the rest as files where the computer takes them (the composer says when not).
  const hasDraggedFiles = (e: DragEvent) => remote.connection() === "live" && [...(e.dataTransfer?.types ?? [])].includes("Files");
  const onDragOver = (e: DragEvent) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    setDragging(true);
  };
  const onDrop = (e: DragEvent) => {
    setDragging(false);
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    attach?.([...(e.dataTransfer?.files ?? [])]);
  };

  let list: HTMLElement | undefined;
  // A thread always opens at its newest row (ui/thread/thread-scroll.ts), never where it was left.
  /** The newest row the person has seen at the end; the "N new" pill counts the messages after it. */
  const [seenId, setSeenId] = createSignal<string>();
  const scroll = threadScroll();
  createEffect(() => {
    if (scroll.isPinned()) setSeenId(view.items().at(-1)?.id);
  });
  const newCount = () => (scroll.isPinned() ? 0 : newMessages(view.items(), seenId()));
  onMount(() => {
    const inner = list?.firstElementChild as HTMLElement | null;
    if (list && inner && locator) scroll.attach(list, inner, locator);
  });
  // A turn ending as the person follows the end keeps following it as the turn folds and its Changes card comes;
  // a reader scrolled up keeps the row read where it is (thread-scroll.ts).
  // A page read again after time away that shares no row with those held leaves the rows between out: a longer
  // page fills them in, as "Load earlier" asks for one, else the turn they hold reads cut (its end line gone).
  // Once per page that leaves one (each page starts with none), up to the longest page.
  const hasGap = createMemo(() => view.history().hasGap === true);
  createEffect(on(hasGap, gap => gap && view.loadEarlier(), { defer: true }));

  const panel = () => <FilesPanel sessionId={props.sessionId} onClose={() => setFilesOpen(false)} />;
  // A file a message carried, opened from its chip to preview and download, as the Files panel opens one.
  const [openedFile, setOpenedFile] = createSignal<FileEntry>();
  const savedPath = (path: string) => (hasFiles() ? projectPath(path, session()?.folder) : undefined);
  const messageFiles = {
    canOpen: (path: string) => savedPath(path) !== undefined,
    open(path: string) {
      const rel = savedPath(path);
      if (rel) setOpenedFile({ name: baseName(rel), path: rel, kind: "file" });
    },
    // A file Claude sent: by the absolute path the computer named it by, wherever it lies.
    canFetch: hasFiles,
    openSent: (file: SentFile) => setOpenedFile({ name: file.name, path: file.path, kind: "file", ...(file.size !== undefined && { size: file.size }) }),
    fetchSent: (file: SentFile) => remote.fileDownload(props.sessionId, file.path, file.size),
  };

  // The desktop's side panel (ui/desktop/SidePanel.tsx): as this session left it, else as the person keeps the panel.
  const hasWork = () => view.agents().length > 0 || (view.background?.().length ?? 0) > 0;
  // Every file the session's finished turns changed, for the panel; a file opens its diff in the panel's Changes tab.
  const changed = createMemo(() => sessionChanges(rows()));
  // The checklist Claude Code keeps for the session, else the one the turn under way drew: only while a turn runs, as
  // Claude Desktop shows it, so a list Claude left half ticked never reads as work still to do.
  const checklist = createMemo(() => {
    if (!isLastTurnOpen()) return [];
    if (view.tasks().length) return view.tasks();
    const items = view.items();
    for (let i = items.length - 1; i >= 0 && !startsTurn(items, i); i--) {
      const item = items[i]!;
      if (item.kind === "tasks") return item.tasks;
    }
    return [];
  });
  const openChange = (file: Parameters<typeof openDiff>[1]) => {
    if (!isDesktop()) return false;
    openDiff(props.sessionId, file);
    return true;
  };
  const deskPanel = () => {
    const tab = isDesktop() ? panelOf(props.sessionId) : undefined;
    return (tab === "files" && !hasFiles()) || (tab === "agents" && !hasWork()) || (tab === "changes" && !diffOf(props.sessionId)) ? "info" : tab;
  };
  // A session whose agents work opens on them, until the person opens or closes the panel themselves.
  createEffect(() => {
    if (isDesktop() && !hasPanelChoice(props.sessionId) && view.agents().some(agent => agent.status === "running")) {
      setPanelOf(props.sessionId, "agents", false);
    }
  });
  const togglePanel = (tab: PanelTab) => {
    if (tab === "info" && deskPanel() !== "info") remote.settings(props.sessionId);
    setPanelOf(props.sessionId, deskPanel() === tab ? undefined : tab);
  };
  const panelTabs = (): PanelTabInfo[] => [
    { id: "info", label: t("desk.environment"), icon: "info" },
    ...(hasFiles() ? [{ id: "files", label: t("files.title"), icon: "folderClosed" } as const] : []),
    ...(hasWork() ? [{ id: "agents", label: t("agents.title"), icon: "robot" } as const] : []),
    ...(diffOf(props.sessionId) ? [{ id: "changes", label: t("desk.changes"), icon: "gitDiff" } as const] : []),
  ];
  const isFilesShown = () => (isDesktop() ? deskPanel() === "files" : isFilesOpen());

  // A decision's choices answer to their numbers on a desktop keyboard: the digit moves focus
  // to the choice (a held one, a lasting rule, still asks for its hold), never answers by itself.
  // A question's answer is also picked, as a click would, so Enter then sends it.
  onMount(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isDesktop() || !view.decision() || e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      const isTyping = !!target?.closest("input, textarea, select, [contenteditable='true']");
      const choices = [...document.querySelectorAll<HTMLElement>(".thread-inner .dock .choice, .thread-inner .dock .q-opt")];
      const index = choiceKey(e, isTyping, choices.length, hasKeyboardOverlay());
      if (index === undefined) return;
      e.preventDefault();
      const choice = choices[index];
      choice?.focus();
      if (choice?.classList.contains("q-opt") && choice.getAttribute("aria-checked") !== "true") choice.click();
    };
    addEventListener("keydown", onKey);
    onCleanup(() => removeEventListener("keydown", onKey));
  });
  /** Whether the digits pick anything here: not in a question only the computer answers, nor in a profile list. */
  const hasChoiceKeys = (decision: Decision) => {
    if (decision.kind === "chrome-profile") return false;
    return decision.kind === "question" ? !decision.isComputerOnly : decision.choices.length > 0;
  };
  const dock = (decision: Decision) => (
    <DecisionDock
      decision={decision}
      computer={computer()}
      onAnswer={answer => void remote.answer(props.sessionId, answer)}
      onProfile={profile => void remote.chooseChromeProfile(props.sessionId, decision.id, profile)}
    />
  );

  return (
    <div class="thread-split" classList={{ "has-pane": isFilesOpen() && isWide() && !isDesktop(), "has-panel": !!deskPanel() }}
      style={{ "--panel-w": `${panelWidth()}px` }}>
    <div
      class="screen thread"
      classList={{ "is-dropping": isDragging() }}
      onDragOver={onDragOver}
      onDragLeave={e => !e.currentTarget.contains(e.relatedTarget as Node) && setDragging(false)}
      onDrop={onDrop}
    >
      <Show when={isDragging()}>
        <div class="drop-hint" aria-hidden="true">
          <Icon name="paperclip" size={20} />
          <span>{t("composer.dropHere")}</span>
        </div>
      </Show>
      <header class="thread-bar" classList={{ "has-files": hasFiles() }}>
        <button class="bar-circle bar-back" aria-label={t("thread.back")} onClick={back}>
          <Icon name="caretLeft" size={20} />
        </button>
        <button class="thread-title" aria-label={t("thread.menu")} onClick={openSession}>
          <ThreadTitle
            name={(session() && sessionName(session()!)) || opening()?.name || resume.title()}
            folder={session()?.folder ?? opening()?.folder ?? resume.folder()}
            state={titleState()}
          />
        </button>
        <Show when={isDesktop()}>
          <button class="bar-circle bar-more" aria-label={t("thread.menu")} data-tip={t("thread.menu")} onClick={() => togglePanel("info")}>
            <Icon name="dotsThree" size={18} />
          </button>
        </Show>
        <div class="bar-end">
          <Show when={hasFiles()}>
            <button class="bar-circle" classList={{ "is-on": isFilesShown() }} aria-label={t("files.open")} aria-pressed={isFilesShown()}
              title={isDesktop() ? undefined : t("files.open")} data-tip={t("files.open")}
              onClick={() => (isDesktop() ? togglePanel("files") : setFilesOpen(v => !v))}>
              <Icon name="folderClosed" size={19} />
            </button>
          </Show>
          <Show when={isDesktop()} fallback={
            <button class="bar-circle" aria-label={t("thread.menu")} onClick={openSession}>
              <Icon name="dotsThree" size={20} />
            </button>
          }>
            <RefreshButton class="bar-circle" size={18} />
            <button class="bar-circle panel-toggle" classList={{ "is-on": !!deskPanel() }} aria-label={t("desk.session")}
              aria-pressed={!!deskPanel()} data-tip={`${t("desk.session")} · ${modKey}+.`}
              onClick={() => (deskPanel() ? setPanelOf(props.sessionId, undefined) : togglePanel("info"))}>
              <Icon name="sidebar" size={19} class="flip" />
            </button>
          </Show>
        </div>
      </header>

      {/* One quiet line, not a card: the session runs on the computer with no window. */}
      <Show when={session()?.surface === "background" && session()?.state !== "ended"}><WindowlessNote /></Show>
      <Show when={!isDesktop()}><AgentsBar agents={view.agents()} background={view.background?.()} onOpen={openAgents} /></Show>

      <main class="thread-list" ref={list} tabIndex={-1} onScroll={scroll.onScroll}>
        <div class="thread-inner">
          <Show when={view.items().length === 0 && opening()}>{notice => <OpeningNotice opening={notice()} />}</Show>
          {/* No rows yet, from the cache or the computer: the transcript's shape, and once that takes a moment,
              what it waits for. It stays until the first page comes; a thread read empty says so. */}
          <Show when={empty() === "loading" || empty() === "slow"}>
            <div class="thread-skel" aria-hidden="true">
              <span class="skel bubble-skel" />
              <span class="skel" />
              <span class="skel" />
              <span class="skel short" />
            </div>
            <Show when={isLoadingShown()}>
              <p class="thread-loading" role="status">
                <i class="hspin" aria-hidden="true" />
                {t(empty() === "loading" ? "thread.loadingFrom" : "thread.loadingSlow", { computer: computer() })}
              </p>
            </Show>
          </Show>
          <Show when={empty() === "empty"}>
            <p class="thread-empty" role="status">{t("thread.empty")}</p>
          </Show>
          <Show when={empty() === "gone"}>
            <p class="thread-empty" role="status">{t("thread.gone")}</p>
          </Show>
          <StepDetails.Provider value={stepId => remote.stepDetail(props.sessionId, stepId)}>
            <ChangeOpener.Provider value={openChange}>
            <AgentOpener.Provider value={agents}>
              <FileOpener.Provider value={messageFiles}>
              <ThreadImages.Provider value={images}>
                <SendStates.Provider value={{ newestOwn: newestMine, retry: text => void submit(text), computer: computer() }}>
                <OpenRowsContext.Provider value={opened}>
                <ThreadRows
                  items={drawn}
                  computer={computer()}
                  isWorking={isWorking()}
                  scroller={() => list}
                  isPinned={scroll.isPinned}
                  earlier={{ state: view.history, load: view.loadEarlier, most: HISTORY_MOST }}
                  locator={found => (locator = found)}
                />
                </OpenRowsContext.Provider>
                </SendStates.Provider>
              </ThreadImages.Provider>
              </FileOpener.Provider>
            </AgentOpener.Provider>
            </ChangeOpener.Provider>
          </StepDetails.Provider>
          <Show when={viewing()}>
            {start => (
              <ImageViewer
                entries={viewerEntries(shown(), id => previewOf(id) !== undefined)}
                start={start()}
                image={images.image}
                onClose={() => setViewing(undefined)}
              />
            )}
          </Show>
          <Show when={!isWorking() && session()?.limitStop}>
            {stop => <LimitNotice kind={stop().kind} resetsAt={stop().resetsAt} onContinue={() => submit(CONTINUE_PROMPT)} />}
          </Show>
          {/* One not running here that this thread woke: one quiet line until it runs. */}
          <Show when={view.items().length > 0 && resume.wakingSince()}>
            {at => <StartingLine at={at()} wakingOn={computer()} />}
          </Show>
          {/* A new session from this phone, its first message above: how far the start has come. */}
          <Show when={view.items().length > 0 && !resume.wakingSince() && opening()}>{notice => <StartingLine at={notice().at} computer={computer()} />}</Show>
          <Show when={startedAt() && !isWorking() && !session()?.limitStop}>
            <div class="starting-line is-done" role="status">
              <Icon name="check" size={14} />
              <span>{t("thread.sessionStarted")}</span>
            </div>
          </Show>
          {/* On a desktop window the decision waits at the end of the transcript, its choices numbered for the keyboard. */}
          <Show when={isDesktop() && view.decision()}>
            {decision => (
              <div class="desk-decision">
                {dock(decision())}
                <Show when={hasChoiceKeys(decision())}>
                  <p class="desk-decision-keys" aria-hidden="true">{t("desk.choiceKeys")}</p>
                </Show>
              </div>
            )}
          </Show>
          {/* A running tool row already shows the working mark; Stop is the composer's. A compaction shows its own line.
              Under the turn's checklist the line only goes quiet while a step runs: gone, it took its room from under
              the card, which hopped down and back up the end of the view with every step. */}
          <Show when={isWorking() && (!isLineQuiet() || isCardLast())}>
            <div class="live-line" classList={{ "is-quiet": isLineQuiet() }} role="status" aria-hidden={isLineQuiet() || undefined}>
              <WorkingMark />
              <span>{session()?.activity}</span>
              <Show when={since()}>{at => <Elapsed since={at()} />}</Show>
            </div>
          </Show>
          {/* Messages sent while Claude works, at the end of the conversation as Claude Code shows its queue: they
              scroll with it, so a few long ones never fill the screen over the composer. */}
          <QueuedBubbles
            queue={view.queue()}
            removed={view.removed?.()}
            canSendNow={!session()?.waitsForTurn}
            waitsForTurn={session()?.waitsForTurn === true}
            onNow={item => void remote.sendQueuedNow(props.sessionId, item.id)}
            canEdit={queueEditor()?.available() ?? false}
            onEdit={item => queueEditor()?.open(item)}
            onRemove={item => void remote.cancelQueued(props.sessionId, item.id)}
            onUndo={item => void submit(item.text, item.photos ?? [], [], () => undefined)}
          />
        </div>
      </main>
      {/* Anywhere above the end, one button back to the newest message, counting those that came meanwhile. */}
      <Show when={!scroll.isPinned()}>
        <div class="new-pill-wrap">
          <button class="new-pill" title={t("thread.jumpLatest")} onClick={() => scroll.jumpToEnd()}>
            <Icon name="caretDown" size={13} />
            {newCount() > 0 ? t("thread.newCount", { count: newCount() }) : t("thread.jumpLatest")}
          </button>
        </div>
      </Show>
      {/* On a desktop window the work going on in the background, agents and commands, is one centred pill over the
          composer, as Claude Desktop shows "1 background command running". It floats over the thread's foot, in room
          the thread always keeps for it: in the layout, it moved the whole thread up and down as it came and went. */}
      <Show when={isDesktop() && workText()}>
        {text => (
          <div class="work-pill-wrap">
            <button class="work-pill" onClick={openAgents}>{text()}</button>
          </div>
        )}
      </Show>
      <PullRefresh scroller={() => list} edge="both" canPullTop={() => !view.history().hasMore && !view.history().isLoading} />

      <Show when={!isDesktop() && view.decision()?.id} keyed>
        {(_id: string) => dock(view.decision()!)}
      </Show>

      <Show when={!isGone() && resume.isActive() && !resume.running() && resume.asking() === undefined}><ActiveNote /></Show>
      <Show when={!isGone()}><ResumeDock resume={resume} /></Show>
      {/* Its computer no longer knows this device: nothing can go, and the note says why and where to go on. */}
      <Show when={!isGone()} fallback={<GoneNote />}>
      <Show when={!resume.isReadOnly()} fallback={<ReadOnlyNote />}>
        <Composer
          draft={draft()}
          hint={isDesktop() ? t("desk.typeCommands") : undefined}
          isWorking={isWorking()}
          queue={view.queue()}
          removed={view.removed?.()}
          pill={isDesktop() ? undefined : pill()}
          footer={isDesktop() ? (
            // One not running here shows the settings as far as the computer says them.
            <StatusLine computer={computer()} rows={settings().rows} noHint={settings().status === "loading"} confirmMode
              onSet={(key, value) => void remote.setConfig(props.sessionId, key, value)} />
          ) : undefined}
          onDraft={setDraft}
          // The first keystroke or attachment in a thread not running wakes its session on the computer, once.
          onActivity={resume.wake}
          onSend={submit}
          onCommands={() => setSheet("commands")}
          onSession={openSession}
          isTurnRunning={isWorking() || session()?.state === "waiting"}
          canAttach={remote.connection() === "live"}
          canAttachFiles={canAttachFiles()}
          onAttachReady={fn => (attach = fn)}
          onEditReady={setQueueEditor}
          onStop={stop}
          onQueued={(action, item) => void (action === "now" ? remote.sendQueuedNow(props.sessionId, item.id) : remote.cancelQueued(props.sessionId, item.id))}
          waitsForTurn={session()?.waitsForTurn}
          loadCommands={() => remote.commands(props.sessionId)}
          voice={remote}
        />
      </Show>
      </Show>

      <SessionSheet
        isOpen={sheet() === "session"}
        session={session()}
        settings={settings()}
        onClose={() => setSheet(undefined)}
        onSet={(key, value) => void remote.setConfig(props.sessionId, key, value)}
        onCommands={() => setSheet("commands")}
        onStop={() => {
          stop();
          setSheet(undefined);
        }}
        onHandOff={canHandOff() ? () => setSheet("handOff") : undefined}
        agents={view.agents()}
        onAgents={() => setSheet("agents")}
        computer={computer()}
        onHide={() => {
          void remote.setConfig(props.sessionId, "hidden", true);
          setSheet(undefined);
          navigate({ name: "home" }, { replace: true });
        }}
      />
      <HandOffSheet isOpen={sheet() === "handOff"} session={session()} onClose={() => setSheet(undefined)} onJump={jumpTo} />
      <AgentsSheet isOpen={sheet() === "agents"} sessionId={props.sessionId} agents={view.agents()} background={view.background?.()} onPick={agent => openAgent(agent.id, agent, true)} onClose={() => setSheet(undefined)} />
      <AgentSheet
        stop={sheet() === "agent" ? nav.current() : undefined}
        source={agentSource}
        onBack={nav.canGoBack() ? () => nav.back() || setSheet("agents") : undefined}
        onClose={closeAgent}
      />
      <SlashSheet
        isOpen={sheet() === "commands"}
        load={() => remote.commands(props.sessionId)}
        known={() => remote.knownCommands(props.sessionId)}
        onClose={() => setSheet(undefined)}
        onPick={name => {
          setDraft(`/${name} `);
          setSheet(undefined);
        }}
      />
    </div>
    <Show when={hasFiles() && isFilesOpen() && isWide() && !isDesktop()}>
      <aside class="files-pane">{panel()}</aside>
    </Show>
    <Show when={deskPanel()}>
      {tab => (
        <SidePanel tabs={panelTabs()} tab={tab()} onTab={next => setPanelOf(props.sessionId, next)} onClose={() => setPanelOf(props.sessionId, undefined)}>
          <Switch>
            <Match when={tab() === "files"}>
              <FilesPanel sessionId={props.sessionId} onClose={() => setPanelOf(props.sessionId, undefined)} />
            </Match>
            <Match when={tab() === "agents"}>
              <div class="desk-info desk-agents">
                <Show when={nav.current()} keyed fallback={<AgentList sessionId={props.sessionId} agents={view.agents()} background={view.background?.()} onPick={agent => openAgent(agent.id, agent, true)} />}>
                  {stop => <AgentDetailView agentId={stop.id} known={stop.known} source={agentSource} onBack={() => void nav.back()} />}
                </Show>
              </div>
            </Match>
            <Match when={tab() === "changes" && diffOf(props.sessionId)} keyed>
              {file => (
                <div class="desk-info desk-changes">
                  <ChangesView file={file} computer={computer()} fetchDetail={stepId => remote.stepDetail(props.sessionId, stepId)} />
                </div>
              )}
            </Match>
            <Match when={tab() === "info"}>
              <div class="desk-info">
                <EnvironmentPanel computer={computer()} session={session()} settings={settings()} changed={remote.changedFiles(props.sessionId)}
                  agents={view.agents()} background={view.background?.() ?? []} edits={changed()} onEdit={file => openDiff(props.sessionId, file)}
                  checklist={checklist()} onFiles={() => setPanelOf(props.sessionId, "files")} onAgents={openAgents}>
                <SessionDetails
                  isCompact
                  agents={view.agents()}
                  onAgents={openAgents}
                  session={session()}
                  settings={settings()}
                  onSet={(key, value) => void remote.setConfig(props.sessionId, key, value)}
                  onCommands={() => setSheet("commands")}
                  onStop={stop}
                  onHandOff={canHandOff() ? () => setSheet("handOff") : undefined}
                  computer={computer()}
                  onHide={() => {
                    void remote.setConfig(props.sessionId, "hidden", true);
                    navigate({ name: "home" }, { replace: true });
                  }}
                />
                </EnvironmentPanel>
              </div>
            </Match>
          </Switch>
        </SidePanel>
      )}
    </Show>
    <Sheet isOpen={hasFiles() && isFilesOpen() && !isWide()} label={t("files.title")} isTall onClose={() => setFilesOpen(false)}>
      {panel()}
    </Sheet>
    <Sheet isOpen={openedFile() !== undefined} label={openedFile()?.name ?? ""} isTall onClose={() => setOpenedFile(undefined)}>
      <Show when={openedFile()}>
        {entry => <div class="attached-file"><FilePreview sessionId={props.sessionId} entry={entry()} isAlone onBack={() => setOpenedFile(undefined)} /></div>}
      </Show>
    </Sheet>
    </div>
  );
}
