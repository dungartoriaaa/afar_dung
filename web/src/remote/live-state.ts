import { createSignal, type Accessor, type Setter } from "solid-js";
import type { Message, ReplayState } from "@afar/protocol";

import { t } from "../i18n";
import type { MessageKey } from "../i18n/en";
import { splitPhotos, type PhotoDraft } from "../model/photos";
import { splitFiles, type FileDraft } from "../model/files";
import { placeTaskCard } from "../model/tasks";
import { HISTORY_FIRST, HISTORY_MOST } from "../model/types";
import type { AgentSummary, BackgroundTask, Choice, Decision, Diff, DiffLine, HistoryState, ImageRef, NoteKind, OpeningSession, QueuedPrompt, Session, SessionState, StepStatus, Surface, TaskEntry, ThreadItem } from "../model/types";
import { agentStatus, backgroundOf, keepUnchanged, summariesOf } from "./agents";
import { leavesGap, mergedPage, olderAbove } from "./history-merge";
import type { KeptThread } from "./cache";
import type { KeptControls } from "./controls";
import type { KeptLists } from "./new-session";

/** Why the computer did not take a prompt, as it names it in `prompt.failed`, said plainly; any other reason is the general one. */
const REFUSALS: Record<string, MessageKey> = {
  "session-gone": "thread.promptGone",
  "photo-missing": "thread.photoMissing",
  "file-missing": "thread.fileMissing",
  "file-not-saved": "thread.fileNotSaved",
  "file-denied": "thread.fileDenied",
  // An older computer's reason: it asked before saving a file where this one saves.
  "file-asks": "thread.fileDenied",
  "uploads-full": "thread.uploadsFull",
  "file-name": "thread.fileName",
};

// Turns the computer's protocol messages into the view models screens render.
// Each thread is one signal of rows; a streaming row is replaced in place, so
// <Index> in the thread updates that row's text node only.

type Summary = Extract<Message, { type: "session.update" }>["session"];

export type Snapshot = {
  sessions: Session[];
  threads: Record<string, ThreadItem[]>;
  waiting: Decision[];
  /** Envelopes already reflected in this snapshot, committed together with their effects. */
  replay?: { deviceId: string; guard: ReplayState };
  tasks?: Record<string, TaskEntry[]>;
  /** When the computer was last heard, so a cold start knows how fresh the cache is. */
  heardAt?: number;
  /** The threads storage keeps apart, as read from it (cache.ts). */
  kept?: Record<string, KeptThread>;
  /** Each session's last settings and commands (controls.ts). */
  controls?: KeptControls;
  /** The computer's projects and newest conversations (new-session.ts). */
  lists?: KeptLists;
};

/** The id prefix of a first prompt shown while its session starts, until the computer's own row of it comes. */
const STARTING = "starting:";
/** An ended session stays listed this long after its last change, then goes with its thread. */
const ENDED_KEEP_MS = 7 * 86_400_000;
/** How many ended decisions are remembered, so a copy of one's request arriving late asks nothing. */
const OVER_KEPT = 200;

/** Whether a summary shows nothing new about a session: its state, title, last reply, changes and limit stop. */
export function isSameSummary(a: Session, b: Session): boolean {
  return a.state === b.state && a.title === b.title && a.lastReply === b.lastReply
    && JSON.stringify(a.changes) === JSON.stringify(b.changes) && JSON.stringify(a.limitStop) === JSON.stringify(b.limitStop);
}

const SURFACES = new Set<string>(["desktop", "vscode", "background"]);

/** Where a session runs; a place this phone does not know reads as a terminal. */
const surfaceOf = (surface: string | undefined): Surface => (surface && SURFACES.has(surface) ? surface as Surface : "cli");

const isKept = (s: Session, now: number) => s.state !== "ended" || now - s.updatedAt <= ENDED_KEEP_MS;

function sessionState(status: string): SessionState {
  if (status === "working" || status === "running") return "working";
  if (status === "waiting" || status === "ended") return status;
  return "idle";
}

/** The messages that change a thread, which the computer counts by revision (protocol messages.ts `revision`). */
const THREAD = new Set<string>(["turn.start", "turn.delta", "turn.note", "step.update", "media.ref", "tasks.update"]);

const NOTE_KINDS = new Set<string>(["interrupted", "command", "output", "message", "notice", "compacted", "agent", "task", "error", "refusal"]);
/** A phone's own command answered on the computer: its row, and its output's row under it. */
const OWN_COMMAND = /^cmd:/;
const OWN_OUTPUT = /^cmd:.*:out$/;

function stepStatus(status: string): StepStatus {
  return status === "running" || status === "failed" ? status : "done";
}

function activityFor(state: SessionState, previous?: string): string {
  // A step's line carries on; "Waiting for you" does not outlive the decision, wherever it was answered.
  if (state === "working") return previous && previous !== t("state.idle") && previous !== t("state.waiting") ? previous : t("state.working");
  return t(`state.${state}`);
}

function choices(list: { choiceId: string; label: string; asksForText?: boolean; isLasting?: boolean }[]): Choice[] {
  return list.map(c => ({ id: c.choiceId, label: c.label, ...(c.asksForText && { asksForText: true }), ...(c.isLasting && { isLasting: true }) }));
}

type Request = Extract<Message, { type: "decision.request" }>;

const LINE_KINDS = new Set<string>(["add", "del", "ctx", "gap"]);

export function diffOf(diff: Request["diff"]): Diff {
  const lines = (diff?.lines ?? []).map(
    (l): DiffLine => ({
      type: LINE_KINDS.has(l.kind) ? (l.kind as DiffLine["type"]) : "ctx",
      text: l.text,
      ...(l.line !== undefined && { line: l.line }),
    }),
  );
  const unknown = diff?.unknownBefore;
  return {
    lines, added: diff?.added ?? 0, removed: diff?.removed ?? 0, isNew: diff?.isNew === true, truncated: diff?.truncated === true,
    ...((unknown === "too-large" || unknown === "unreadable") && { unknownBefore: unknown }),
  };
}

function questionsOf(questions: NonNullable<Request["questions"]>) {
  return questions.map((q, i) => ({
    id: String(i),
    header: q.header,
    text: q.question,
    multiSelect: q.multiSelect,
    options: q.options.map(o => ({ id: o.label, ...o })),
    ...(q.acceptsNotes && { acceptsNotes: true }),
  }));
}

function decisionOf(m: Request): Decision {
  const base = { id: m.decisionId, sessionId: m.sessionId, choices: choices(m.choices), ...(m.askedAt !== undefined && { askedAt: m.askedAt }) };
  if (m.kind === "command") return { ...base, kind: "command", tool: m.tool ?? "Bash", command: m.text, cwd: m.detail ?? "" };
  if (m.kind === "edit") return { ...base, kind: "edit", tool: m.tool ?? "Edit", file: m.text, diff: diffOf(m.diff) };
  if (m.kind === "plan") return { ...base, kind: "plan", markdown: m.text };
  if (m.kind === "question" && m.questions?.length) {
    return { ...base, kind: "question", questions: questionsOf(m.questions), ...(m.isComputerOnly && { isComputerOnly: true }) };
  }
  return { ...base, kind: "tool", tool: m.tool ?? m.kind, summary: m.text };
}

/**
 * Adds a row. Claude's next row ends the thought before it, which learns how
 * long it took (Claude Code's "Thought for 12s"). A prompt that joins mid-thought
 * does not end it, and rows loaded from history are never timed.
 */
function appended(rows: ThreadItem[], row: ThreadItem, at: number, isLive = true): ThreadItem[] {
  if (!isLive) return [...rows, { ...row, isPaged: true }];
  if (row.kind === "user") return [...rows, row];
  let i = rows.length - 1;
  while (i >= 0 && (rows[i]!.kind === "user" || rows[i]!.kind === "tasks")) i--;
  const open = rows[i];
  if (open?.kind !== "thinking" || open.took !== undefined) return [...rows, row];
  return [...rows.slice(0, i), { ...open, took: Math.max(0, Math.round((at - open.at) / 1000)) }, ...rows.slice(i + 1), row];
}

/** A prompt written for a session the computer is still starting; it goes when the session shows up. */
export type HeldPrompt = { id: string; text: string; photos: PhotoDraft[]; files?: FileDraft[] };

export class LiveState {
  readonly sessions: Accessor<Session[]>;
  readonly waiting: Accessor<Decision[]>;
  private readonly setSessions: Setter<Session[]>;
  private readonly setWaiting: Setter<Decision[]>;
  private readonly threads = new Map<string, [Accessor<ThreadItem[]>, Setter<ThreadItem[]>]>();
  private readonly queues = new Map<string, [Accessor<QueuedPrompt[]>, Setter<QueuedPrompt[]>]>();
  /** Per session, the queued message the computer last confirmed it took back. */
  private readonly removals = new Map<string, [Accessor<QueuedPrompt | undefined>, Setter<QueuedPrompt | undefined>]>();
  private readonly taskLists = new Map<string, [Accessor<TaskEntry[]>, Setter<TaskEntry[]>]>();
  private readonly agentLists = new Map<string, [Accessor<AgentSummary[]>, Setter<AgentSummary[]>]>();
  private readonly backgroundLists = new Map<string, [Accessor<BackgroundTask[]>, Setter<BackgroundTask[]>]>();
  /** Sessions whose history is arriving: from history.start to the session.update that ends it. */
  private readonly loading = new Set<string>();
  /**
   * Those of them not listed live when it started: a closed conversation's page, held as a live one's is,
   * which an older computer never ends (a session running again ends it).
   */
  private readonly closedPages = new Set<string>();
  /** The newest OVER_KEPT decisions answered here or resolved by the computer. */
  private readonly over = new Set<string>();
  /** Sessions deleted or archived on the computer (drop). */
  private readonly dropped = new Set<string>();

  constructor(snapshot: Snapshot | undefined, private readonly changed: () => void) {
    [this.sessions, this.setSessions] = createSignal((snapshot?.sessions ?? []).filter(s => isKept(s, Date.now())));
    [this.waiting, this.setWaiting] = createSignal(snapshot?.waiting ?? []);
    const kept = new Set(this.sessions().map(s => s.id));
    for (const [id, rows] of Object.entries(snapshot?.threads ?? {})) if (kept.has(id)) this.thread(id)[1](rows);
    for (const [id, list] of Object.entries(snapshot?.tasks ?? {})) if (kept.has(id)) this.tasks(id)[1](list);
  }

  /** Sessions the phone asked the computer to start, until they appear in its list. */
  private readonly openings = new Map<string, [Accessor<OpeningSession | undefined>, Setter<OpeningSession | undefined>]>();
  private readonly held = new Map<string, HeldPrompt[]>();
  /** Called with the prompts held for a session the moment it appears. */
  onAppeared: (sessionId: string, prompts: HeldPrompt[]) => void = () => {};
  /** Called when a thread is out of step with the computer's revision: it is read again, silently. */
  onStale: (sessionId: string) => void = () => {};
  /** Each thread's revision as this phone has it: the computer's `rev` of the newest thread message applied. */
  private readonly revs = new Map<string, number>();

  /**
   * Keeps a thread's revision. A thread message one past the last is in step; one
   * further on, or back (a mirror started again), means rows were missed: the thread
   * is read again. A page's rows and what follows them only move it on, and a
   * summary (`isMark`) must not be ahead of it. Untold so far, the first one sets it.
   */
  private keepRev(sessionId: string, rev: number | undefined, isMark = false): void {
    if (rev === undefined) return;
    const held = this.revs.get(sessionId);
    const isStale = held !== undefined && !this.loading.has(sessionId) && (isMark ? rev > held : rev !== held + 1);
    this.revs.set(sessionId, isMark ? Math.max(held ?? rev, rev) : this.loading.has(sessionId) ? Math.max(held ?? rev, rev) : rev);
    if (isStale) this.onStale(sessionId);
  }

  /** The thread's revision this phone has, if the computer told one. */
  revision(sessionId: string): number | undefined {
    return this.revs.get(sessionId);
  }

  opening(sessionId: string) {
    let entry = this.openings.get(sessionId);
    if (!entry) {
      entry = createSignal<OpeningSession | undefined>();
      this.openings.set(sessionId, entry);
    }
    return entry;
  }

  isOpening(sessionId: string): boolean {
    return this.opening(sessionId)[0]() !== undefined;
  }

  /** Whether the session is in the list and running (not ended). */
  isListedLive(sessionId: string): boolean {
    return this.sessions().some(s => s.id === sessionId && s.state !== "ended");
  }

  /** Marks a session as being started. One already running in the list (its update beat the answer) needs no mark. */
  markOpening(sessionId: string, opening: OpeningSession): void {
    if (this.isListedLive(sessionId)) return;
    this.opening(sessionId)[1](opening);
  }

  /**
   * Shows the prompt as the person's message on its way (never as queued: nothing runs yet to queue behind)
   * until the session appears and it goes, under the same id.
   */
  holdPrompt(sessionId: string, prompt: HeldPrompt, at = Date.now()): void {
    this.held.set(sessionId, [...(this.held.get(sessionId) ?? []), prompt]);
    const [get, set] = this.thread(sessionId);
    const attached = { ...(prompt.photos.length && { imageIds: prompt.photos.map(p => p.id) }),
      ...(prompt.files?.length && { files: prompt.files.map(f => f.name) }) };
    set([...get(), { kind: "user", id: `p:${prompt.id}`, text: prompt.text, ...attached, at, from: "phone" }]);
    this.inFlight.set(sessionId, (this.inFlight.get(sessionId) ?? new Set<string>()).add(prompt.id));
    this.changed();
  }

  /**
   * The first prompt of a session this phone is starting or resuming, under its rows meanwhile:
   * the computer runs it once Claude Code starts, and its own row of it takes this one's place.
   */
  addStartingPrompt(sessionId: string, text: string, at = Date.now()): void {
    const id = STARTING + sessionId;
    const [get, set] = this.thread(sessionId);
    set([...get().filter(r => r.id !== id), { kind: "user", id, text, at, from: "phone" }]);
    this.changed();
  }

  /** The computer would not start it: the prompt shown meanwhile goes. */
  dropStartingPrompt(sessionId: string): void {
    const [get, set] = this.thread(sessionId);
    set(get().filter(r => r.id !== STARTING + sessionId));
    this.changed();
  }

  /** Takes back a held prompt; false when it was not held. */
  dropHeld(sessionId: string, promptId: string): boolean {
    const list = this.held.get(sessionId) ?? [];
    if (!list.some(p => p.id === promptId)) return false;
    this.held.set(sessionId, list.filter(p => p.id !== promptId));
    this.thread(sessionId)[1](rows => rows.filter(r => r.id !== `p:${promptId}`));
    this.inFlight.get(sessionId)?.delete(promptId);
    this.changed();
    return true;
  }

  /** The session is in the list: the opening mark goes and what was held is handed on. */
  private settleOpening(sessionId: string): void {
    const [opening, setOpening] = this.opening(sessionId);
    if (!opening()) return;
    setOpening(undefined);
    const prompts = this.held.get(sessionId) ?? [];
    this.held.delete(sessionId);
    if (prompts.length) this.onAppeared(sessionId, prompts);
  }

  private readonly histories = new Map<string, [Accessor<HistoryState>, Setter<HistoryState>]>();

  history(sessionId: string) {
    let entry = this.histories.get(sessionId);
    if (!entry) {
      entry = createSignal<HistoryState>({ hasMore: false, isLoading: false, isEarlier: false, depth: HISTORY_FIRST });
      this.histories.set(sessionId, entry);
    }
    return entry;
  }

  /** Own prompts shown in a thread (`p:` rows) that the computer has not started or refused yet. */
  private readonly inFlight = new Map<string, Set<string>>();
  /** Those rows, kept aside while a history page replaces the thread, which was read before them. */
  private readonly stashed = new Map<string, ThreadItem[]>();
  /** What a thread held when its page started: the page is merged with it once whole (history-merge.ts). */
  private readonly beforePage = new Map<string, ThreadItem[]>();
  /** Threads whose page now arriving is an older one, with the row it goes above. */
  private readonly olderPages = new Map<string, string>();
  /** The row the newest page now arriving names for asking older pages from. */
  private readonly newestFrom = new Map<string, string | undefined>();
  /** Which "Load earlier" ask a give-up belongs to, and the depth before it. */
  private earlierAsk = 0;
  private readonly earlierRequests = new Map<string, { ask: number; depthBefore: number }>();

  /**
   * The turn a Stop here is meant for: the newest prompt row the thread shows.
   * Undefined while that is an own prompt the computer has not started (it has
   * no turn yet), or there is none; the stop then ends whatever runs.
   */
  shownTurn(sessionId: string): string | undefined {
    // The thread keeps showing its old rows until the page is complete.
    if (this.stashed.get(sessionId)?.length) return undefined;
    const rows = this.beforePage.get(sessionId) ?? this.thread(sessionId)[0]();
    for (let i = rows.length - 1; i >= 0; i--) {
      const row = rows[i]!;
      if (row.kind === "user") return row.id.startsWith("p:") ? undefined : row.id;
    }
    return undefined;
  }

  /** A plain ask, the first page again: as deep as a thread opens. */
  askedHistory(sessionId: string): void {
    this.earlierRequests.delete(sessionId);
    this.history(sessionId)[1](h => ({ ...h, isEarlier: false, depth: HISTORY_FIRST }));
  }

  /**
   * The next page to ask for, marked as asked: the page above the row the computer named (`before`), else a longer
   * page of the newest rows (`depth`); undefined at the most.
   */
  askEarlier(sessionId: string): { depth: number; ask: number; before?: string } | undefined {
    const [get, set] = this.history(sessionId);
    const now = get();
    if (now.isEarlier || (now.olderFrom === undefined && now.depth >= HISTORY_MOST)) return undefined;
    const depth = now.olderFrom === undefined ? Math.min(HISTORY_MOST, now.depth * 3) : now.depth;
    const ask = ++this.earlierAsk;
    this.earlierRequests.set(sessionId, { ask, depthBefore: now.depth });
    set({ ...now, isEarlier: true, depth, hasFailed: false });
    return { depth, ask, ...(now.olderFrom !== undefined && { before: now.olderFrom }) };
  }

  waitingForEarlier(sessionId: string, ask: number): boolean {
    return this.earlierRequests.get(sessionId)?.ask === ask && !this.history(sessionId)[0]().isLoading;
  }

  /** That longer page never started to come: show the rows held again, and let a tap ask for it again. A later ask is not touched. */
  earlierGaveUp(sessionId: string, ask: number): void {
    const [get, set] = this.history(sessionId);
    const request = this.earlierRequests.get(sessionId);
    if (!request || !this.waitingForEarlier(sessionId, ask)) return;
    this.earlierRequests.delete(sessionId);
    set({ ...get(), isEarlier: false, depth: request.depthBefore, hasFailed: true });
  }

  private settled(sessionId: string, promptId: string): void {
    this.inFlight.get(sessionId)?.delete(promptId);
  }

  thread(sessionId: string) {
    let entry = this.threads.get(sessionId);
    if (!entry) {
      entry = createSignal<ThreadItem[]>([]);
      this.threads.set(sessionId, entry);
    }
    return entry;
  }

  /** The session's task list, as the computer last sent it whole. */
  tasks(sessionId: string) {
    let entry = this.taskLists.get(sessionId);
    if (!entry) {
      entry = createSignal<TaskEntry[]>([]);
      this.taskLists.set(sessionId, entry);
    }
    return entry;
  }

  /** The session's subagents, as the computer last sent the list whole. */
  /** The commands the session left running in the background, sent with its agents. */
  background(sessionId: string) {
    let entry = this.backgroundLists.get(sessionId);
    if (!entry) {
      entry = createSignal<BackgroundTask[]>([]);
      this.backgroundLists.set(sessionId, entry);
    }
    return entry;
  }

  agents(sessionId: string) {
    let entry = this.agentLists.get(sessionId);
    if (!entry) {
      entry = createSignal<AgentSummary[]>([]);
      this.agentLists.set(sessionId, entry);
    }
    return entry;
  }

  queue(sessionId: string) {
    let entry = this.queues.get(sessionId);
    if (!entry) {
      entry = createSignal<QueuedPrompt[]>([]);
      this.queues.set(sessionId, entry);
    }
    return entry;
  }

  /** The queued message the computer last took back at the person's Remove or Edit: what "Message removed" undoes. */
  removed(sessionId: string) {
    let entry = this.removals.get(sessionId);
    if (!entry) {
      entry = createSignal<QueuedPrompt | undefined>(undefined, { equals: false });
      this.removals.set(sessionId, entry);
    }
    return entry;
  }

  /**
   * Threads read from storage after the first paint (cache.ts): each fills a
   * listed session's thread that is still empty and not being read. Returns those used.
   */
  seed(threads: Snapshot["threads"]): Snapshot["threads"] {
    const used: Snapshot["threads"] = {};
    const listed = new Set(this.sessions().map(s => s.id));
    for (const [id, rows] of Object.entries(threads)) {
      const [get, set] = this.thread(id);
      if (!listed.has(id) || get().length || this.loading.has(id)) continue;
      set(rows);
      used[id] = rows;
    }
    return used;
  }

  /** Every listed session's rows whole: the cache keeps the newest of those that changed. */
  snapshot(): Snapshot {
    const threads: Snapshot["threads"] = {};
    const tasks: NonNullable<Snapshot["tasks"]> = {};
    for (const session of this.sessions()) {
      threads[session.id] = this.thread(session.id)[0]();
      const list = this.tasks(session.id)[0]();
      if (list.length) tasks[session.id] = list;
    }
    return { sessions: this.sessions(), threads, waiting: this.waiting(), tasks };
  }

  /** Applies one message from the computer. */
  apply(m: Message, at = Date.now()): void {
    if ("sessionId" in m && this.dropped.has(m.sessionId)) return;
    if (m.type === "session.update" && this.dropped.has(m.session.sessionId)) return;
    // A history page sets the revision it was read at; the summary that ends it is checked once it has ended.
    if (m.type === "history.start" && m.rev !== undefined) this.revs.set(m.sessionId, m.rev);
    else if (THREAD.has(m.type) && "rev" in m && "sessionId" in m) this.keepRev(m.sessionId, m.rev);
    switch (m.type) {
      case "session.list": {
        const listed = new Set(m.sessions.map(s => s.sessionId));
        this.setSessions(list => list.filter(s => listed.has(s.id) || (s.state === "ended" && isKept(s, at))));
        for (const s of m.sessions) this.upsertSession(s, at);
        // A thread behind its session's revision missed rows (another tab of this device took them from the relay
        // while both were away): read again, as after a session.update ahead of it.
        for (const s of m.sessions) if (!this.dropped.has(s.sessionId) && sessionState(s.status) !== "ended") this.keepRev(s.sessionId, s.rev, true);
        this.setWaiting(list => list.filter(d => this.sessions().find(s => s.id === d.sessionId)?.state === "waiting"));
        break;
      }
      case "session.update":
        // Hidden on the computer (/afar hide): the session leaves this phone with all it showed.
        if (m.session.status === "hidden") {
          this.forget(m.session.sessionId);
          break;
        }
        // A closed conversation's page ends as ended: the phone lists it from the computer's conversations, not here.
        if (!(m.session.status === "ended" && this.closedPages.has(m.session.sessionId) && !this.sessions().some(s => s.id === m.session.sessionId))) {
          this.upsertSession(m.session, at);
        }
        this.endPage(m.session.sessionId);
        this.keepRev(m.session.sessionId, m.session.rev, true);
        if (sessionState(m.session.status) !== "working") this.endThought(m.session.sessionId);
        if (sessionState(m.session.status) !== "waiting") this.setWaiting(list => list.filter(d => d.sessionId !== m.session.sessionId));
        break;
      // Rows of a history page tell what happened, not what is happening: the session's
      // state stays as it is until the session.update that ends the page.
      case "turn.start":
        this.addPrompt(m.sessionId, m.turnId, m.text, m.from === "phone" ? "phone" : "computer", at, m.isCommand === true);
        if (!this.loading.has(m.sessionId)) this.patchSession(m.sessionId, { state: "working", activity: t("state.working") }, at);
        break;
      case "turn.note":
        // A kind this phone does not know shows as nothing.
        if (NOTE_KINDS.has(m.kind)) {
          this.upsertRow(m.sessionId, { kind: "note", id: m.rowId, note: m.kind as NoteKind, text: m.text,
            ...(m.from !== undefined && { from: m.from }), at, ...(this.loading.has(m.sessionId) && { isPaged: true }),
            ...(m.detail !== undefined && { detail: m.detail }), ...(m.status !== undefined && { status: agentStatus(m.status) }),
            ...(m.agentId !== undefined && { agentId: m.agentId }) });
        }
        break;
      case "turn.delta":
        this.appendText(m.sessionId, m.rowId, m.text, m.kind === "thinking", at);
        if (m.kind === "thinking" && !this.loading.has(m.sessionId)) this.patchSession(m.sessionId, { activity: t("thread.thinking") }, at);
        break;
      case "step.update":
        this.upsertStep(m, at);
        if (m.status === "running" && !this.loading.has(m.sessionId)) this.patchSession(m.sessionId, { state: "working", activity: m.text }, at);
        break;
      case "decision.request": {
        // Over already: a copy that came the long way (another relay, offered again) asks nothing.
        if (this.over.has(m.decisionId)) break;
        const decision = decisionOf(m);
        this.setWaiting(list => [decision, ...list.filter(d => d.id !== decision.id)]);
        this.patchSession(m.sessionId, { state: "waiting", activity: t("state.waiting") }, at);
        break;
      }
      case "decision.resolved":
        this.resolveDecision(m.sessionId, m.decisionId, at);
        break;
      case "history.start": {
        // Loading is marked before the thread empties, so a view holding its rows never sees it empty. A closed
        // conversation's page is held too: shown as its rows came, the thread emptied and filled again under the
        // reader with every page, "Load earlier" too, and a thread filling up asked for the next page meanwhile.
        const isLive = this.isListedLive(m.sessionId);
        const [get, set] = this.history(m.sessionId);
        // An older page says what lies above it; the newest page says it of itself, unless older rows are held.
        this.olderPages.delete(m.sessionId);
        if (m.before !== undefined) this.olderPages.set(m.sessionId, m.before);
        else this.newestFrom.set(m.sessionId, m.olderFrom);
        set({ ...get(), hasMore: m.hasMore ?? false, isLoading: true, hasGap: false, ...(m.before !== undefined && { olderFrom: m.olderFrom }) });
        const [rows, setRows] = this.thread(m.sessionId);
        const mine = this.inFlight.get(m.sessionId);
        const stash = rows().filter(r => r.kind === "user" &&
          (r.id.startsWith(STARTING) || (r.id.startsWith("p:") && mine?.has(r.id.slice(2)))));
        // Without the prompts kept aside: they go back under the page, never in front of it (history-merge.ts).
        if (!this.loading.has(m.sessionId)) this.beforePage.set(m.sessionId, rows().filter(r => !stash.includes(r)));
        this.loading.add(m.sessionId);
        if (isLive) this.closedPages.delete(m.sessionId);
        else this.closedPages.add(m.sessionId);
        this.stashed.set(m.sessionId, stash);
        setRows([]);
        break;
      }
      case "prompt.failed":
        this.failPrompt(m.sessionId, m.promptId, m.reason, at);
        break;
      case "prompt.queued":
        this.markQueued(m.sessionId, m.promptId, m.reason);
        break;
      case "media.ref":
        this.addImage(m);
        break;
      case "tasks.update": {
        const tasks = m.tasks.map(
          (task): TaskEntry => ({
            id: task.taskId,
            text: task.text,
            status: task.status === "completed" || task.status === "in_progress" || task.status === "stopped" ? task.status : "pending",
          }),
        );
        if (!this.olderPages.has(m.sessionId)) this.tasks(m.sessionId)[1](tasks);
        // Drawn as the card of the turn it arrives in: live, the turn under way; in a history page, the turn just read.
        const [rows, setRows] = this.thread(m.sessionId);
        setRows(placeTaskCard(rows(), tasks, at));
        break;
      }
      case "agents.update":
        this.agents(m.sessionId)[1](held => keepUnchanged(held, summariesOf(m)));
        this.background(m.sessionId)[1](held => keepUnchanged(held, backgroundOf(m)));
        break;
      default:
        return;
    }
    this.changed();
  }

  /** The phone's own prompt, shown at once and matched to its turn when the computer starts it. */
  addOwnPrompt(sessionId: string, promptId: string, text: string, imageIds?: string[], files?: string[], picked?: PhotoDraft[]): boolean {
    const session = this.sessions().find(s => s.id === sessionId);
    const photos = { ...(imageIds?.length && { imageIds }), ...(files?.length && { files }) };
    // While Claude works it waits as a queued bubble, which the computer holds until the turn ends or Send now.
    const isQueued = session?.state === "working" || session?.state === "waiting";
    if (isQueued) {
      const [get, set] = this.queue(sessionId);
      set([...get(), { id: promptId, text, ...photos, ...(picked?.length && { photos: picked }) }]);
    } else {
      const [get, set] = this.thread(sessionId);
      // The phone sends text that starts with "/" only as a command.
      set([...get(), { kind: "user", id: `p:${promptId}`, text, ...photos, at: Date.now(), from: "phone", ...(text.startsWith("/") && { isCommand: true }) }]);
      const mine = this.inFlight.get(sessionId) ?? new Set<string>();
      this.inFlight.set(sessionId, mine.add(promptId));
      this.patchSession(sessionId, { state: "working", activity: t("state.working") }, Date.now());
    }
    this.changed();
    return isQueued;
  }

  /** The person requested an interrupt so this message goes next. It can no longer be edited or removed. */
  markNow(sessionId: string, promptId: string): void {
    const [get, set] = this.queue(sessionId);
    set(get().map(p => (p.id === promptId ? { ...p, isNow: true } : p)));
  }

  /**
   * The computer's receipt for a prompt sent while Claude works: Claude Code has it, or the computer holds
   * it while one of its own questions has the prompt box, and hands it over the moment that closes.
   */
  private markQueued(sessionId: string, promptId: string, reason: string | undefined): void {
    const [get, set] = this.queue(sessionId);
    // Taken back at the person's Remove or Edit: only now is it gone, and "Message removed" says so.
    if (reason === "cancelled") {
      const item = get().find(p => p.id === promptId);
      if (!item) return;
      set(get().filter(p => p !== item));
      const { isRemoving: _, isHeld: __, ...removed } = item;
      this.removed(sessionId)[1](removed);
      return;
    }
    set(get().map(p => {
      if (p.id !== promptId) return p;
      const { waitsFor: _, isRemoving: __, isHeld: ___, ...rest } = p;
      // Held by the computer, while one of its questions has the prompt box or until the turn ends: it can be taken back.
      if (reason === "dialog") return { ...rest, waitsFor: "dialog" as const, isHeld: true };
      if (reason === "held") return { ...rest, isHeld: true };
      // Claude Code has it, a Remove asked too late included: it goes into the turn, and the bubble says so.
      if (reason === "step") return { ...rest, isTaken: true, waitsFor: "step" as const };
      return { ...rest, isTaken: true };
    }));
  }

  /** Remove or Edit pressed: the bubble waits for the computer to say it took the message back, or that Claude Code has it. */
  markRemoving(sessionId: string, promptId: string): void {
    const [get, set] = this.queue(sessionId);
    set(get().map(p => (p.id === promptId ? { ...p, isRemoving: true } : p)));
  }

  /**
   * Bubbles of messages Claude Code took, once the turn they went into is over; and of those a Remove asked a computer
   * that never answers it (an older Afar) to take back: it did, or the message starts the next turn with a row of its own.
   */
  private dropTaken(sessionId: string): void {
    const [get, set] = this.queue(sessionId);
    if (get().some(p => p.isTaken || p.isRemoving)) set(get().filter(p => !p.isTaken && !p.isRemoving));
  }

  resolveDecision(sessionId: string, decisionId: string, at = Date.now()): void {
    this.over.add(decisionId);
    if (this.over.size > OVER_KEPT) this.over.delete(this.over.values().next().value!);
    this.setWaiting(list => list.filter(d => d.id !== decisionId));
    // Back to work only from waiting: a short turn can end before the word of its decision arrives.
    const isWaiting = this.sessions().find(s => s.id === sessionId)?.state === "waiting";
    if (isWaiting && !this.waiting().some(d => d.sessionId === sessionId)) this.patchSession(sessionId, { state: "working", activity: t("state.working") }, at);
    this.changed();
  }

  /** A history page is over: own prompts still on their way go back under it, and the thread is no longer held. */
  private endPage(id: string): void {
    this.closedPages.delete(id);
    if (!this.loading.delete(id)) return;
    this.earlierRequests.delete(id);
    const [get, set] = this.history(id);
    const before = this.beforePage.get(id) ?? [];
    const above = this.olderPages.get(id);
    this.olderPages.delete(id);
    let hasGap = false;
    if (above !== undefined) {
      // An older page goes above the row it was asked from. Where that row is no longer held, the rows stay as they
      // were; with none to ask from next, what is older stays on the computer (no longer page of the newest rows).
      const page = this.thread(id)[0]();
      const rows = !page.length && get().hasMore ? undefined : olderAbove(before, page, above);
      this.thread(id)[1](rows ?? before);
      const now = get();
      if (!rows || now.olderFrom === undefined) set({ ...now, olderFrom: undefined, depth: HISTORY_MOST });
    } else {
      // Rows that read as before keep their objects, and older ones held stay in front (history-merge.ts).
      hasGap = leavesGap(before, this.thread(id)[0](), get().hasMore);
      this.thread(id)[1](rows => mergedPage(before, rows, get().hasMore));
      this.setNewestFrom(id, hasGap);
    }
    this.beforePage.delete(id);
    // Own prompts still on their way go back under the page, which was read before them;
    // a first prompt too, unless the page holds it already.
    const left = (this.stashed.get(id) ?? []).filter(r => r.id.startsWith(STARTING) || this.inFlight.get(id)?.has(r.id.slice(2)));
    this.stashed.delete(id);
    if (left.length) this.thread(id)[1](rows => [...rows, ...left]);
    set({ ...get(), isLoading: false, isEarlier: false, isRead: true, hasFailed: false, hasGap });
  }

  /**
   * After the newest page, the row to ask older pages from: the one the phone asked from before while the rows held
   * still reach above the page (older pages it read stay in front of it), else the page's own; the page's own too
   * where rows are missing between the two (`hasGap`), so the next page fills them in.
   */
  private setNewestFrom(id: string, hasGap: boolean): void {
    const [get, set] = this.history(id);
    const now = get();
    const newestFrom = this.newestFrom.get(id);
    this.newestFrom.delete(id);
    const rows = this.thread(id)[0]();
    const at = (rowId: string | undefined) => (rowId === undefined ? -1 : rows.findIndex(row => row.id === rowId));
    const kept = !hasGap && now.olderFrom !== undefined && at(now.olderFrom) >= 0 && (newestFrom === undefined || at(now.olderFrom) < at(newestFrom));
    const olderFrom = !now.hasMore ? undefined : kept ? now.olderFrom : at(newestFrom) >= 0 ? newestFrom : undefined;
    set({ ...now, olderFrom });
  }

  /** Keeps the person's text in view and says plainly that it did not reach Claude. */
  private failPrompt(sessionId: string, promptId: string, reason: string, at: number) {
    this.settled(sessionId, promptId);
    const [queued, setQueued] = this.queue(sessionId);
    const waiting = queued().find(p => p.id === promptId);
    if (waiting) setQueued(queued().filter(p => p !== waiting));
    const [get, set] = this.thread(sessionId);
    const rows = get();
    const ownRow = rows.find(r => r.id === `p:${promptId}`);
    const own = ownRow !== undefined;
    // The phone sends text that starts with "/" only as a command.
    const isCommand = (ownRow?.kind === "user" ? ownRow.text : waiting?.text ?? "").startsWith("/");
    const text = t((Object.hasOwn(REFUSALS, reason) ? REFUSALS[reason] : undefined) ?? (isCommand ? "thread.commandRefused" : "thread.promptRefused"));
    // Marked as refused, it starts no turn: it and its warning stay in view where finished turns fold.
    set([
      ...rows.map(r => (r === ownRow && r.kind === "user" ? { ...r, isRefused: true } : r)),
      ...(own || !waiting ? [] : [{ kind: "user" as const, id: `p:${promptId}`, text: waiting.text,
        ...(waiting.imageIds && { imageIds: waiting.imageIds }), at, from: "phone" as const, isRefused: true }]),
      { kind: "notice", id: `failed:${promptId}`, text, tone: "warn", at },
    ]);
    if (reason === "session-gone") this.patchSession(sessionId, { state: "ended", activity: t("state.ended") }, at);
    // Shown at once only while the session was idle; nothing started, so it still is.
    else if (own) this.patchSession(sessionId, { state: "idle", activity: t("state.idle") }, at);
  }

  /**
   * A turn that ended mid-thought (stopped, failed) leaves the thought open; the
   * next turn's first row must not time it with the idle gap in between. It
   * reads "Thinking", as a thought nobody timed does.
   */
  private endThought(sessionId: string) {
    const [get, set] = this.thread(sessionId);
    const rows = get();
    let last = rows.length - 1;
    while (last >= 0 && rows[last]!.kind === "user") last--;
    const open = rows[last];
    if (open?.kind === "thinking" && open.took === undefined) set(rows.map((r, i) => (i === last ? { ...open, took: 0 } : r)));
  }

  /**
   * A session deleted or archived on the computer: dropped with everything this device holds of it, its title in the
   * cache among them, and never listed again, by a list read before the change or its process's last word.
   */
  drop(sessionId: string): void {
    this.dropped.add(sessionId);
    this.forget(sessionId);
    this.changed();
  }

  private forget(sessionId: string) {
    this.opening(sessionId)[1](undefined);
    this.held.delete(sessionId);
    this.loading.delete(sessionId);
    this.closedPages.delete(sessionId);
    this.inFlight.delete(sessionId);
    this.stashed.delete(sessionId);
    this.revs.delete(sessionId);
    this.beforePage.delete(sessionId);
    this.earlierRequests.delete(sessionId);
    this.olderPages.delete(sessionId);
    this.newestFrom.delete(sessionId);
    this.history(sessionId)[1]({ hasMore: false, isLoading: false, isEarlier: false, depth: HISTORY_FIRST });
    this.setSessions(list => list.filter(s => s.id !== sessionId));
    this.setWaiting(list => list.filter(d => d.sessionId !== sessionId));
    this.thread(sessionId)[1]([]);
    this.queue(sessionId)[1]([]);
    this.removals.delete(sessionId);
    this.tasks(sessionId)[1]([]);
    this.agents(sessionId)[1]([]);
    this.background(sessionId)[1]([]);
  }

  private upsertSession(s: Summary, at: number) {
    if (this.dropped.has(s.sessionId)) return;
    // Compacting its conversation is work under way, as Claude Code shows it, also from an idle prompt (`/compact`);
    // a decision waiting comes first, and an ended session compacts nothing.
    const reported = sessionState(s.status);
    const isCompacting = s.compacting === true && (reported === "working" || reported === "idle");
    const state = isCompacting ? "working" : reported;
    const was = this.sessions().find(x => x.id === s.sessionId)?.state;
    this.setSessions(list => {
      const old = list.find(x => x.id === s.sessionId);
      const next: Session = {
        id: s.sessionId,
        title: s.title,
        folder: s.folder ?? old?.folder ?? "",
        surface: surfaceOf(s.surface),
        // A session that names no account runs under the computer's default profile.
        accountId: s.account ?? "default",
        ...(s.email && { email: s.email }),
        state,
        // The compaction's line, until it is over: the line it read before does not carry on past it.
        activity: isCompacting ? t("thread.compacting") : activityFor(state, old?.compacting ? undefined : old?.activity),
        ...(isCompacting && { compacting: true }),
        ...((s.lastReply ?? old?.lastReply) !== undefined && { lastReply: s.lastReply ?? old?.lastReply }),
        // Every summary carries the last turn's totals; none means it changed nothing.
        ...(s.changes && { changes: { files: s.changes.files, added: s.changes.added, removed: s.changes.removed } }),
        ...(s.limitStop && { limitStop: { kind: s.limitStop.kind, resetsAt: s.limitStop.resetsAt } }),
        ...(s.waitsForTurn && { waitsForTurn: true }),
        ...(s.chrome && { chrome: { profile: s.chrome.profile, isConnected: s.chrome.isConnected } }),
        ...(s.alsoVisible && { alsoVisible: true }),
        ...(s.hasFiles && { hasFiles: true }),
        ...(s.agents && state !== "ended" && { agents: s.agents }),
        ...(s.background && state !== "ended" && { background: s.background }),
        updatedAt: at,
        // Its time and how far any device opened it, as the computer says; a seen mark never goes back.
        ...((s.activeAt ?? old?.activeAt) !== undefined && { activeAt: s.activeAt ?? old?.activeAt }),
        ...(Math.max(s.seenAt ?? 0, old?.seenAt ?? 0) > 0 && { seenAt: Math.max(s.seenAt ?? 0, old?.seenAt ?? 0) }),
      };
      // Still ended in each list (its process is gone), it keeps the time it ended; a summary that
      // repeats what was shown (a resync, the end of a history page) keeps its time too, so the
      // session neither moves up nor shows as unread again.
      if (old && ((old.state === "ended" && state === "ended") || isSameSummary(old, next))) next.updatedAt = old.updatedAt;
      return old ? list.map(x => (x.id === next.id ? next : x)) : [next, ...list];
    });
    // The turn is over: a message Claude Code took into it has its row by now or never will, so its bubble goes.
    if ((was === "working" || was === "waiting") && state !== "working" && state !== "waiting") this.dropTaken(s.sessionId);
    // Running now: a closed page an older computer never ended is over, and a session being started has started.
    // Still ended (a resumed one listed as it was before its new process joined), it has not.
    if (state === "ended") return;
    if (this.closedPages.has(s.sessionId)) this.endPage(s.sessionId);
    this.settleOpening(s.sessionId);
  }

  private patchSession(id: string, patch: Partial<Session>, at: number) {
    // While it compacts, a row that says it works (a command's row, a step) leaves the compaction's line, until a summary ends it.
    const kept = (s: Session) => (s.compacting && (patch.state ?? s.state) === "working" ? { activity: t("thread.compacting") } : {});
    this.setSessions(list => list.map(s => (s.id === id ? { ...s, ...patch, ...kept(s), updatedAt: at } : s)));
  }

  private addPrompt(sessionId: string, turnId: string, sent: string, from: "phone" | "computer", at: number, isCommand: boolean) {
    const command = isCommand || OWN_COMMAND.test(turnId) ? { isCommand: true } : {};
    const commandPromptId = from === "phone" && OWN_COMMAND.test(turnId) ? turnId.slice(4) : undefined;
    const [get, set] = this.thread(sessionId);
    const rows = get();
    if (rows.some(r => r.id === turnId)) return;
    // The computer's lines naming saved photos and files come back drawn as the photos and file chips.
    const photoLines = splitPhotos(sent);
    const imageIds = photoLines.imageIds;
    const { text, files } = splitFiles(photoLines.text);
    const photos = { ...(imageIds.length && { imageIds }), ...(files.length && { files }) };
    const isPage = this.loading.has(sessionId);
    const row: ThreadItem = { kind: "user", id: turnId, text, ...photos, at, from, ...command, ...(isPage && { isPaged: true }) };
    // A turn before the paging cursor predates every outgoing prompt waiting here.
    if (this.olderPages.has(sessionId)) {
      set(appended(rows, row, at, false));
      return;
    }
    // A first prompt shown while its session started: this is its row, whichever side the computer says it came from.
    // The computer may start one with "-" after a space, so no option parser reads it as a flag.
    const isStarting = (r: ThreadItem) => r.kind === "user" && r.id.startsWith(STARTING) && r.text.trim() === text.trim();
    const starting = rows.findIndex(isStarting);
    if (starting >= 0) {
      set(rows.map((r, i) => (i === starting ? { ...r, id: turnId } : r)));
      return;
    }
    const stashed = this.stashed.get(sessionId);
    if (stashed?.some(isStarting)) this.stashed.set(sessionId, stashed.filter(r => !isStarting(r)));
    // Its queued bubble gives way to its row: the phone's own, or one Claude Code took, whichever side the computer names.
    const [queued, setQueued] = this.queue(sessionId);
    const match = queued().find(p => commandPromptId !== undefined
      ? p.id === commandPromptId : p.text.trim() === text.trim() && (from === "phone" || p.isTaken || p.isNow));
    if (match) setQueued(queued().filter(p => p !== match));
    if (from === "phone") {
      const isOwn = (r: ThreadItem) => r.kind === "user" && (commandPromptId !== undefined
        ? r.id === `p:${commandPromptId}` : r.id.startsWith("p:") && r.text === text);
      const optimistic = rows.findIndex(isOwn);
      if (optimistic >= 0) {
        this.settled(sessionId, rows[optimistic]!.id.slice(2));
        const own = { ...rows[optimistic]!, id: turnId, ...command } as ThreadItem;
        // The computer ran another prompt first (typed there in the same moment): this one moves to where it ran, after it.
        const after = rows.slice(optimistic + 1);
        const isInPlace = after.every(r => r.kind === "user" && (r.id.startsWith("p:") || r.id.startsWith(STARTING)));
        set(isInPlace ? rows.map((r, i) => (i === optimistic ? own : r)) : [...rows.slice(0, optimistic), ...after, own]);
        return;
      }
      // Started while a history page was arriving: the row kept aside is this one.
      const stash = this.stashed.get(sessionId) ?? [];
      const kept = stash.find(isOwn);
      if (kept) {
        this.settled(sessionId, kept.id.slice(2));
        this.stashed.set(sessionId, stash.filter(r => r !== kept));
      }
    }
    set(appended(rows, row, at, !isPage));
  }

  private appendText(sessionId: string, rowId: string, text: string, isThinking: boolean, at: number) {
    const [get, set] = this.thread(sessionId);
    const rows = get();
    const index = rows.findIndex(r => r.id === rowId);
    if (index < 0) {
      const row: ThreadItem = isThinking ? { kind: "thinking", id: rowId, text, at }
        : OWN_OUTPUT.test(rowId) ? { kind: "note", id: rowId, note: "output", text, at }
        : { kind: "claude", id: rowId, markdown: text, at };
      set(appended(rows, row, at, !this.loading.has(sessionId)));
      return;
    }
    const row = rows[index]!;
    let next = row;
    if (row.kind === "thinking" || row.kind === "note") next = { ...row, text: row.text + text };
    else if (row.kind === "claude") next = { ...row, markdown: row.markdown + text };
    set(rows.map((r, i) => (i === index ? next : r)));
  }

  private upsertStep(m: Extract<Message, { type: "step.update" }>, at: number) {
    const [get] = this.thread(m.sessionId);
    const old = get().find(r => r.id === m.stepId);
    this.upsertRow(m.sessionId, {
      kind: "step",
      id: m.stepId,
      tool: m.tool ?? (old?.kind === "step" ? old.tool : ""),
      title: m.text,
      status: stepStatus(m.status),
      ...(m.detail !== undefined && { detail: m.detail }),
      ...(m.change && { change: { file: m.change.file, added: m.change.added, removed: m.change.removed } }),
      ...(m.edits?.length && { edits: m.edits.map(e => ({ stepId: e.stepId, file: e.file, added: e.added, removed: e.removed })) }),
      // Its images came on their own and stay through later updates of the row, as does the agent it started.
      ...(old?.kind === "step" && old.images && { images: old.images }),
      ...((m.agentId ?? (old?.kind === "step" ? old.agentId : undefined)) && { agentId: m.agentId ?? (old as { agentId?: string }).agentId }),
      ...(m.sent && { sent: { ...(m.sent.caption !== undefined && { caption: m.sent.caption }),
        files: m.sent.files.map(f => ({ path: f.path, name: f.name, ...(f.size !== undefined && { size: f.size }) })) } }),
      at: old?.at ?? at,
    });
  }

  /** An image of the computer's goes under the row it belongs to; one for a row not shown is dropped. */
  private addImage(m: Extract<Message, { type: "media.ref" }>) {
    const [get, set] = this.thread(m.sessionId);
    const rows = get();
    const index = rows.findIndex(r => r.id === m.rowId);
    const row = rows[index];
    if (!row || (row.kind !== "step" && row.kind !== "user") || row.images?.some(i => i.id === m.mediaId)) return;
    const image: ImageRef = { id: m.mediaId, type: m.mediaType, size: m.size,
      ...(m.width !== undefined && { width: m.width }), ...(m.height !== undefined && { height: m.height }) };
    set(rows.map((r, i) => (i === index ? { ...row, images: [...(row.images ?? []), image] } : r)));
  }

  private upsertRow(sessionId: string, row: ThreadItem) {
    const [get, set] = this.thread(sessionId);
    const rows = get();
    const index = rows.findIndex(r => r.id === row.id);
    set(index < 0 ? appended(rows, row, row.at, !this.loading.has(sessionId)) :
      rows.map((r, i) => i === index ? { ...row, ...(r.isPaged && { isPaged: true }) } : r));
  }
}
