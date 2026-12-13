// View models the phone UI renders. The remote client (src/remote/) maps protocol
// messages from packages/protocol into these shapes; screens never see wire types.

import type { PhotoDraft } from "./photos";

/**
 * Where a session runs: a terminal, Claude Desktop, the VS Code extension, or with no window, started by Afar in the
 * home folder.
 */
export type Surface = "cli" | "desktop" | "vscode" | "background";
export type SessionState = "working" | "waiting" | "idle" | "ended";
/**
 * `elsewhere`: another tab of this browser took the link over (remote/relay-socket.ts). `gone`: the relay no longer
 * knows this pairing, on every path, as it said several times over (remote/room-gone.ts).
 */
export type Connection = "live" | "reconnecting" | "offline" | "elsewhere" | "gone";

/** When the link last changed and when the computer was last heard, for the header's connection line. */
export interface LinkTimes {
  /** The relay link came up. */
  liveSince?: number;
  /** The relay link went down. */
  lostAt?: number;
  /** The last message from the computer. */
  heardAt?: number;
}

/** A Claude Code profile on the computer; a session's `accountId` names one ("default" when it says none). */
/** A phone paired with the computer, as Settings lists them. */
export interface PairedPhone {
  deviceId: string;
  label: string; // "iPhone · Safari": the name it was paired under
  addedAt: number;
  lastSeen?: number; // when it last opened Afar, as the computer saw it
  byLink?: true; // paired by opening a pairing link, with no code typed on the computer (docs/server.md)
  isThis: boolean;
}

export interface Account {
  id: string;
  label: string; // "Work", "Personal": the name the person gave the profile
  email?: string;
  organization?: string; // the organization's name, for Team, Enterprise or Console accounts
  isOrganization: boolean; // taking a conversation out of it asks first
  isDefault: boolean; // the computer's own `~/.claude`, labelled in the phone's language
  isPreferred?: boolean; // new sessions start under it, as set in the computer's dashboard
}

/** Where the computer can start a new session: Claude Desktop, a terminal (under any account), VS Code (never from a phone). */
export type EnvironmentId = "desktop" | "terminal" | "vscode";
/** Where a phone asks for a new session to start (`session.new` `environment`). */
export type StartIn = Exclude<EnvironmentId, "vscode">;

/** One of them as the computer offers it (`accounts.list` `environments`); `reason` says why it cannot start one now. */
export interface StartEnvironment {
  id: EnvironmentId;
  canStart: boolean;
  reason?: string;
  /** The one last started from a phone on this computer, preselected. */
  isDefault: boolean;
}

export interface Session {
  id: string;
  title: string;
  folder: string; // shortened for display, e.g. "~/code/shop-api"
  surface: Surface;
  accountId: string;
  /** The email of the Claude account it runs on, where the computer can tell (not for most Claude Desktop sessions). */
  email?: string;
  state: SessionState;
  activity: string; // one line: "Running npm test", "Done", "Waiting for you"
  /** The end of Claude's last answer, which an idle session's row reads instead of its state. */
  lastReply?: string;
  /** What its last turn changed in all, as Codex sums a finished task: "+42 −7". */
  changes?: { files: number; added: number; removed: number };
  /** The full plan window its last turn stopped on, and when it resets (epoch ms). */
  limitStop?: { kind: string; resetsAt: number };
  /** Its Claude Code runs a queued message when the turn ends (before 2.1.335), not after the step under way. */
  waitsForTurn?: boolean;
  /** When this phone last saw its summary change: its time where the computer says none (`activeAt`). */
  updatedAt: number;
  /** When it last had real activity, by the computer's clock: its newest prompt or answer, or its turn's start or end. */
  activeAt?: number;
  /** The newest `activeAt` any device opened it at, as the computer keeps it: only later activity is unread. */
  seenAt?: number;
  model?: string;
  permissionMode?: string;
  /** The Chrome profile its browser tools use, and whether that profile's helper answers now. */
  chrome?: { profile: string; isConnected: boolean };
  /** Claude Code's Remote Control also shows it on the person's Claude account, as its computer reports. */
  alsoVisible?: boolean;
  /** Its computer shows its project folder in the Files panel and takes any file with a message. */
  hasFiles?: boolean;
  /** How many subagents it launched still work, in the background too after their turn ended. */
  agents?: number;
  /** How many commands it left running in the background (a Bash run in the background, a Monitor) still run. */
  background?: number;
  /** Claude Code is compacting its conversation now: it reads working, its line "Compacting conversation…". */
  compacting?: boolean;
}

/** One name in a session's project folder; `path` is relative to that folder, `/`-separated. */
export interface FileEntry {
  name: string;
  path: string;
  kind: "file" | "folder";
  size?: number;
  mtimeMs?: number;
  /** Claude changed this file in the session, or a file inside this folder. */
  isChanged?: boolean;
  /** `.git` or `node_modules`, listed only with "show hidden". */
  isHidden?: boolean;
}

/** A folder of the project, or the names a search found: asked for, listed, refused, or no answer in time. */
export type FolderListing =
  | { status: "loading" }
  | { status: "ready"; entries: FileEntry[]; isCut: boolean; isHome?: boolean }
  | { status: "refused"; reason: string }
  | { status: "no-answer" };

/** A file of the project on its way to the phone, there, or why not. */
export type FileDownload =
  | { status: "loading"; received: number; total: number }
  | { status: "ready"; url: string; bytes: Uint8Array }
  | { status: "refused"; reason: string }
  | { status: "failed" };

export type StepStatus = "running" | "done" | "failed";

/** An image the computer's session holds (a tool's result, one pasted there); its bytes come when the phone asks. */
export interface ImageRef {
  id: string;
  /** Its MIME type, `image/png`. */
  type: string;
  /** Bytes, decoded. */
  size: number;
  width?: number;
  height?: number;
}

/** Where an image of the computer's stands on the phone: asked for, shown, or why not. */
export type ImageState =
  | { status: "loading" }
  | { status: "ready"; url: string }
  | { status: "failed" }
  | { status: "too-large" };

export type ThreadItem = (
  /**
   * `imageIds`: photos this phone sent; `images`: images pasted at the computer; `isCommand`: a slash command as typed;
   * `isPaged`: read from a history page, so `at` is when the page came; `isRefused`: this phone's own, which never reached Claude.
   */
  | { kind: "user"; id: string; text: string; imageIds?: string[]; images?: ImageRef[]; files?: string[]; at: number; from: "phone" | "computer"; isCommand?: boolean; isPaged?: boolean; isRefused?: boolean }
  | { kind: "claude"; id: string; markdown: string; at: number }
  /** `took`: seconds from the thought's first words to the next row, known only for a turn watched live. */
  | { kind: "thinking"; id: string; text: string; at: number; took?: number }
  /**
   * `edits`: on an Agent row, what its subagents changed, each opened by its own step id; `agentId`: the subagent it started;
   * `sent`: on a finished SendUserFile row, the files Claude sent the person, drawn as a card.
   */
  /** `seq` and `command` on a subagent's step: its place among the agent's blocks, and a command read by its description. */
  | { kind: "step"; id: string; tool: string; title: string; status: StepStatus; detail?: string; change?: FileChange; edits?: AgentEdit[]; images?: ImageRef[]; agentId?: string; sent?: SentFiles; at: number; seq?: number; command?: string }
  | { kind: "image"; id: string; src: string; alt: string; at: number }
  | { kind: "notice"; id: string; text: string; tone: "neutral" | "warn"; at: number }
  /**
   * A line Claude Code shows that is neither a prompt nor Claude's words; `from` names a message's sender or a notice's plugin.
   * An `agent` note is a background agent that ended: `text` its task, `status` how, `detail` its totals, `agentId` opens it.
   */
  | { kind: "note"; id: string; note: NoteKind; text: string; from?: string; at: number; isPaged?: boolean; detail?: string; status?: AgentStatus; agentId?: string }
  /** A finished turn's work (steps, thoughts, words on the way), folded into one line; drawn, never stored. */
  | { kind: "fold"; id: string; items: ThreadItem[]; steps: number; seconds?: number; at: number }
  /** A run of tool rows between Claude's words, drawn as one line that opens to them; drawn, never stored. */
  | { kind: "steps"; id: string; items: Extract<ThreadItem, { kind: "step" }>[]; at: number }
  /** After a finished turn's last words: copy them, and when they came; drawn, never stored. */
  | { kind: "turnEnd"; id: string; text: string; at: number; isTimed: boolean }
  /** Drawn after a finished turn that changed files; never stored. */
  | { kind: "changes"; id: string; files: ChangedFile[]; at: number }
  /** Claude's task list as the turn it sits in last wrote it: one card per turn, drawn at the turn's end. */
  | { kind: "tasks"; id: string; tasks: TaskEntry[]; at: number }
) & { isPaged?: boolean };

/**
 * What a note row is: Claude Code's "Interrupted" line, a slash command run on the computer and its
 * output, a message from another session, a plugin's dim line, the divider a compaction leaves, or the
 * line of a turn an API error ended (`error`: `detail` its kind, `text` the engine's details) or the
 * model refused (`refusal`: `text` the API's explanation, `detail` its category).
 */
export type NoteKind = "interrupted" | "command" | "output" | "message" | "notice" | "compacted" | "agent" | "task" | "error" | "refusal";

export type AgentStatus = "running" | "done" | "failed" | "stopped";

/** A subagent the main conversation launched, as the session's list of agents shows it. */
export interface AgentSummary {
  id: string;
  /** Its Agent row in the thread. */
  stepId: string;
  description: string;
  type?: string;
  status: AgentStatus;
  /** What it does now: "Read src/cart.ts · 4 tool uses". */
  line?: string;
  uses: number;
  startedAt: number;
  endedAt?: number;
  /** How Claude Code closes its row: "12 tool uses · 3m 5s". */
  totals?: string;
  isBackground: boolean;
}

/** A command the main conversation left running in the background, listed with the agents. */
export interface BackgroundTask {
  id: string;
  /** Its description, else its command's first line. */
  label: string;
  kind: "command" | "monitor";
  status: AgentStatus;
  startedAt: number;
  endedAt?: number;
}

/**
 * An opened background command's output as the computer read it last: the end of its output file (`isCut` when older
 * output was left out), or why there is none (`no-file`: Claude Code named no file for it; `unreadable`; `unknown`: the
 * computer no longer has it; `unavailable`: no answer).
 */
export type BackgroundOutput =
  | { status: "loading" }
  | { status: "ready"; text: string; isCut: boolean }
  | { status: "none"; reason: "no-file" | "unreadable" | "unknown" | "unavailable" };

/** A Stop asked from here: sent, then as the computer answered (`refused` with Claude Code's reason when it gave one). */
export type BackgroundStop =
  | { step: "idle" }
  | { step: "asking" }
  | { step: "stopped" }
  | { step: "refused"; reason?: string }
  | { step: "failed" };

/** One opened subagent: its task, its steps (the newest the computer keeps), what it says now and its report. */
export interface AgentView {
  id: string;
  status: AgentStatus | "unknown";
  description?: string;
  type?: string;
  model?: string;
  prompt?: string;
  text?: string;
  report?: string;
  totals?: string;
  startedAt?: number;
  endedAt?: number;
  steps: Extract<ThreadItem, { kind: "step" }>[];
  /** Which of prompt, text and report the computer shortened; the rest stays on it. */
  cut: string[];
  /** The computer's count of changes this view holds; the next ask gets only what changed after it. */
  rev: number;
  /** The whole texts were asked for, so later asks keep asking for them. */
  isFull: boolean;
  /** Steps let go from the front of `steps` so far: a step's place plus this stays its own as the list moves on. */
  skipped: number;
  /** What it said, thought and was sent between its steps, by `seq`; none from a computer that sends none. */
  blocks?: AgentBlock[];
}

/**
 * A subagent's words (`text`, markdown), its `thinking`, or a `message` sent to it while it worked (`from` the main
 * session or another agent, `at` when it came). `isCut`: only the head came; the whole opens on a tap.
 */
export interface AgentBlock {
  id: string;
  kind: "text" | "thinking" | "message";
  text: string;
  seq: number;
  at?: number;
  from?: "main" | "peer";
  isCut?: boolean;
}

/** What the row or list an agent opens from already says of it, shown until the computer answers. */
export type AgentKnown = Partial<Pick<AgentSummary, "description" | "type" | "status" | "startedAt" | "endedAt">>;

export type AgentDetail = { status: "loading" } | { status: "unavailable" } | { status: "ready"; agent: AgentView };

/** Lines one finished edit added and removed in a file (its path as the computer has it). */
export interface FileChange {
  file: string;
  added: number;
  removed: number;
}

export interface AgentEdit extends FileChange {
  stepId: string;
}

/** A file Claude sent the person; `path` names it to the computer's `file.get`, absolute, and may lie outside the project. */
export interface SentFile {
  path: string;
  name: string;
  size?: number;
}

/** What Claude sent the person with Claude Desktop's SendUserFile: the words it sent them with, and the files. */
export interface SentFiles {
  caption?: string;
  files: SentFile[];
}

/** One file in a turn's Changes card: its edits summed, and the rows that open each diff. */
export interface ChangedFile extends FileChange {
  /** Shown to the person: relative to the session's folder where it lies inside it. */
  path: string;
  stepIds: string[];
}

export interface TaskEntry {
  id: string;
  text: string;
  /** `stopped`: in hand when its turn was interrupted or cut short. */
  status: "pending" | "in_progress" | "completed" | "stopped";
}

/**
 * How much of a session's transcript the phone holds. `depth` is the transcript
 * messages last asked for; `isEarlier` is set from "Load earlier" until the
 * longer page has arrived whole, so the thread can keep what it shows till then.
 * Earlier pages are asked for as the reader nears the top (ui/thread/ThreadRows.tsx).
 */
export interface HistoryState {
  hasMore: boolean;
  isLoading: boolean;
  isEarlier: boolean;
  depth: number;
  /** A page came in this run, so `hasMore` is the computer's word, not a guess from the cache. */
  isRead?: boolean;
  /** The last longer page asked for never came: the thread offers to try again. */
  hasFailed?: boolean;
  /**
   * The last page shared no row with the rows held, while the transcript has more: rows between the two may be
   * missing (more came while the phone was away than a page holds) until a longer page comes.
   */
  hasGap?: boolean;
  /**
   * The row the computer named for asking the page above the rows held (protocol `olderFrom`): pages of rows older
   * than it come above, as far back as the conversation goes. None from a computer that pages by length alone.
   */
  olderFrom?: string;
}

/**
 * Transcript messages a thread opens with, and the most "Load earlier" asks for. Match the mod.
 * A page goes as one envelope per row, and the relay keeps 2,000 envelopes per room.
 */
export const HISTORY_FIRST = 50;
export const HISTORY_MOST = 450;

export interface QueuedPrompt {
  id: string;
  text: string;
  imageIds?: string[];
  /** Names of the files it carries. */
  files?: string[];
  /** The computer said Claude Code took it (`prompt.queued`): it is in the running turn's queue, not on its way. */
  isTaken?: boolean;
  /**
   * Why it waits: one of the computer's own questions has the prompt box (`dialog`), or Claude Code has it
   * for the running turn and reads it after the step under way (`step`).
   */
  waitsFor?: "dialog" | "step";
  /** The person requested an interrupt so this message goes next. It can no longer be edited. */
  isNow?: boolean;
  /**
   * The computer said it holds it, not Claude Code (`prompt.queued` `held` or `dialog`): only then can it be taken
   * back, as a message Claude Code has goes into its turn whatever the phone does.
   */
  isHeld?: boolean;
  /** Remove or Edit asked the computer to take it back: it stays until the computer says it did, or that Claude Code has it. */
  isRemoving?: boolean;
  /** Its photos as picked, kept while it waits so Edit can put them back in the box. */
  photos?: PhotoDraft[];
}

export interface Choice {
  id: string;
  label: string;
  description?: string;
  suggested?: boolean;
  /** Choices that take an optional follow-up sentence ("No, and tell Claude what to do differently"). */
  asksForText?: boolean;
  /** It writes a rule into Claude Code's settings that outlives the session: chosen with a short hold. */
  isLasting?: boolean;
}

export interface ChromeProfileOption {
  id: string;
  name: string;
  email?: string;
  color: string; // Chrome's avatar colour
  running: boolean;
}

/** `askedAt`: when Claude asked, from the computer's clock, where it said. */
export type Decision = DecisionKind & { askedAt?: number };

type DecisionKind =
  | { kind: "command"; id: string; sessionId: string; tool: string; command: string; cwd: string; choices: Choice[] }
  | { kind: "edit"; id: string; sessionId: string; tool: string; file: string; diff: Diff; choices: Choice[] }
  | { kind: "tool"; id: string; sessionId: string; tool: string; summary: string; choices: Choice[] }
  /** `isComputerOnly`: shown here to be answered on the computer, which takes no phone's answer to it. */
  | { kind: "question"; id: string; sessionId: string; questions: Question[]; choices: Choice[]; isComputerOnly?: boolean }
  | { kind: "plan"; id: string; sessionId: string; markdown: string; choices: Choice[] }
  | { kind: "browser"; id: string; sessionId: string; action: string; domain: string; pageTitle: string; screenshot?: string; choices: Choice[] }
  | { kind: "chrome-profile"; id: string; sessionId: string; profiles: ChromeProfileOption[] };

export interface Question {
  id: string;
  header: string;
  text: string;
  multiSelect: boolean;
  options: (Choice & { preview?: string })[];
  acceptsNotes?: boolean;
}

/** One line of an edit as Claude Code shows it; a gap stands for unchanged lines left out. */
export interface DiffLine {
  type: "add" | "del" | "ctx" | "gap";
  text: string;
  line?: number;
}

export interface Diff {
  lines: DiffLine[];
  added: number;
  removed: number;
  isNew: boolean;
  /** More lines than one decision carries: the rest are on the computer. */
  truncated: boolean;
  /** A file written over one the computer could not compare it with: its old contents are unknown. */
  unknownBefore?: "too-large" | "unreadable";
}

/**
 * A finished tool row opened on the phone: its output (the end of a command's,
 * the start of a file's) or the change it made, fetched from the computer once.
 */
export type StepDetail =
  | { status: "loading" }
  | { status: "ready"; text?: string; diff?: Diff; truncated: boolean }
  | { status: "unavailable" };

/** The picks for one question, in the order asked; `text` is the typed "Other" answer. */
export interface QuestionAnswer {
  labels: string[];
  text?: string;
  notes?: string;
}

export interface DecisionAnswer {
  decisionId: string;
  choiceIds: string[];
  text?: string;
  answers?: QuestionAnswer[];
}

/** One setting the computer lets this phone change for a session (model, permission mode). */
/** One value of a settings row; `disabled` is why the computer will not take it from the phone. */
export interface RowChoice {
  value: string;
  disabled?: string;
  /** `computer`: once picked, the person at the computer approves it before it applies. */
  confirm?: string;
  /** The model id the choice runs on, as Claude Code reported it; for `default`, the one it resolves to. */
  model?: string;
  /** `more`: Claude Code lists it under "More models". */
  group?: string;
  /** The computer's own menu marks it "(Recommended)", as Claude Desktop does Auto. */
  recommended?: boolean;
}

export interface SettingRow {
  key: string;
  label: string;
  kind: string;
  value: string | number | boolean;
  /** A new session's row for one place it may start (`terminal`, `desktop`); none: the same everywhere. */
  environment?: string;
  /** The values the phone may pick. */
  options?: string[];
  /** Every value in the computer's order, greyed ones with their reason; a computer before them sends `options` alone. */
  choices?: RowChoice[];
  /** A value the phone asked for that waits on the computer's approval. */
  pending?: string;
  /** A value that waited on the computer and was not applied: declined there, or refused. */
  notApplied?: string;
}

export interface SessionSettings {
  status: "loading" | "ready" | "unavailable";
  rows: SettingRow[];
  usage?: SessionUsage;
  /** The computer lets the phone hide the session from the phones, as `/afar hide` does. */
  canHide?: boolean;
}

/** One plan-limit window: `five_hour`, `seven_day` or a gateway's `spend_limit`. */
export interface UsageLimit {
  kind: string;
  percentUsed: number;
  resetsAt?: number;
}

/** The session's context window and plan limits, as the computer's status line counts them. */
export interface SessionUsage {
  contextTokens?: number;
  contextWindow?: number;
  contextPercent?: number;
  limits: UsageLimit[];
}

export interface SlashCommand {
  name: string;
  description: string;
  source: "built-in" | "project" | "user" | "plugin";
  takesArgs: boolean;
}

/** The computer's plan windows that have not reset yet, in Claude's order (plan-limits.ts). */
export interface Usage {
  limits: UsageLimit[];
}

export type HandOffMode = "copy" | "move";

/** `isRestarted`: the computer opened it in a new terminal, as `newSessionId` (a new id where the original may still run). */
export type HandOffProgress =
  | { step: "copying" }
  | { step: "restarting" }
  | { step: "done"; newSessionId: string; isRestarted: boolean }
  | { step: "failed"; reason: string };

export interface Computer {
  name: string; // "DEV-LAPTOP"
  fingerprint: string; // "7F3A 91C2 0B4E"
}

export type PairingState =
  | { step: "connecting" }
  | { step: "confirm"; code: string; computer: string }
  | { step: "paired" }
  | { step: "expired" }
  | { step: "declined" }
  | { step: "failed"; reason: string };

/** A folder a Claude Code session can be opened in, or a new project folder made in. */
export interface Project {
  /** What goes back to the computer. */
  path: string;
  /** Display form, like a session's folder. */
  folder: string;
  name: string;
  usedAt?: number;
  isTrusted?: boolean;
  /** On the home folder: a session starts or continues there with no window, after the trust question each time. */
  canOpen?: boolean;
  /** How many conversations Claude Code keeps for it; absent from an older computer. */
  sessions?: number;
}

export interface ProjectsState {
  status: "idle" | "loading" | "ready" | "no-answer";
  projects: Project[];
  parents: Project[];
  /** The home folder, never listed as a project: sessions start there only where it says `canOpen`. */
  home?: Project;
  /** What a new session may start with (model, effort, permission mode); none from a computer that offers none. */
  settings?: SettingRow[];
  /** The computer takes photos and files with the ask itself, so its first message carries them (Claude Desktop needs one). */
  startsWithFiles?: boolean;
}

/** A Claude Code conversation on the computer: one a live session has open, or a closed one to read and resume in its folder. */
export interface Conversation {
  sessionId: string;
  /** Claude Code's title for it, or its first prompt; empty when the computer could not read it. */
  title: string;
  /** Display form of the folder it ran in, like a session's folder. */
  folder: string;
  /** The computer's own path of that folder, for grouping and new sessions. */
  path?: string;
  usedAt: number;
  isTrusted?: boolean;
  /** A live Afar session has it: the phone opens that session's thread. */
  isOpen?: boolean;
  /** No Afar session has it, and it changed in the last few minutes: a Claude Code without Afar may be running it. */
  isActive?: boolean;
  /** Claude Desktop ran it: the computer wakes it in Desktop, with no question asked here. */
  isDesktop?: boolean;
}

export interface ConversationsState {
  status: "idle" | "loading" | "ready" | "no-answer";
  conversations: Conversation[];
  /** Older ones are left on the computer, asked for a page at a time. */
  hasMore?: boolean;
}

/** The computer's answer to a search of its conversations, for the text in `query`. */
export interface ConversationSearch extends ConversationsState {
  query: string;
  /** Asked across all projects, ignoring the project filter ("Search all projects"). */
  isEverywhere?: boolean;
}

/** One level of the computer's folders, for picking any folder to start a session in. */
export interface FoldersState {
  status: "idle" | "loading" | "ready" | "unreadable" | "no-answer";
  /** The folder shown; absent at the start, where `places` are. */
  path?: string;
  /** Display form of `path`. */
  folder: string;
  folders: { name: string; path: string }[];
  /** The folder above; absent at a drive's or the file system's root. */
  parent?: string;
  isTrusted?: boolean;
  /** False where no session may start: a root, or a folder holding the home folder (an older computer: the home folder too). */
  canOpen: boolean;
  /** Where to start: the home folder, the folders projects are made in, the drives. */
  places: Project[];
  /** The computer listed only the first folders. */
  truncated: boolean;
}

/** A session the phone asked the computer to start, which is not in the session list yet. */
export interface OpeningSession {
  name: string;
  folder: string;
  /** When it was asked for (epoch ms). */
  at: number;
}

export type OpenResult = { sessionId: string } | { reason: string };
