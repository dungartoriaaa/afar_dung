// The one boundary between the phone UI and everything behind it (pairing, relay,
// crypto). The lead owns this contract; the logic worker implements it on top of
// packages/protocol. A demo implementation drives the UI during development.
import type { Accessor } from "solid-js";

import type { AfarUpdate, UpdateProgress } from "../model/afar-update";
import type { FileDraft } from "../model/files";
import type { ProjectFilter } from "../model/project-filter";
import type { PhotoDraft } from "../model/photos";
import type { ArchivedState, ChangeProgress, SessionAction } from "../model/session-actions";
import type { StartSettings } from "../model/start-settings";
import type { Heard, VoiceOffer, VoiceSetup } from "../model/voice";
import type { PathView } from "./relay-paths";

/** What a first message carries: photos shrunk on this device, and files sent as they are. */
export interface Carried {
  photos: PhotoDraft[];
  files: FileDraft[];
}
import type {
  Account,
  AgentDetail,
  AgentSummary,
  BackgroundOutput,
  BackgroundStop,
  BackgroundTask,
  ChromeProfileOption,
  Computer,
  Connection,
  Conversation,
  ConversationSearch,
  ConversationsState,
  Decision,
  DecisionAnswer,
  FileDownload,
  FolderListing,
  FoldersState,
  HandOffMode,
  HandOffProgress,
  HistoryState,
  ImageRef,
  ImageState,
  LinkTimes,
  PairedPhone,
  OpenResult,
  OpeningSession,
  PairingState,
  ProjectsState,
  QueuedPrompt,
  Session,
  SessionSettings,
  SlashCommand,
  StartEnvironment,
  StartIn,
  StepDetail,
  TaskEntry,
  ThreadItem,
  Usage,
} from "../model/types";
import type { Slowness } from "./round-trip";

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface SessionView {
  items: Accessor<ThreadItem[]>;
  queue: Accessor<QueuedPrompt[]>;
  /** The queued message the computer last confirmed it took back, for "Message removed" and its Undo. */
  removed?: Accessor<QueuedPrompt | undefined>;
  decision: Accessor<Decision | undefined>;
  /** Claude Code's task list for the session, pinned under the thread's header. */
  tasks: Accessor<TaskEntry[]>;
  /** The subagents the session launched: those working, then the latest ended. */
  agents: Accessor<AgentSummary[]>;
  /** The commands it left running in the background, listed with the agents; none where the source keeps none. */
  background?: Accessor<BackgroundTask[]>;
  history: Accessor<HistoryState>;
  /** Asks the computer for a longer page of the transcript, swapped in whole when it has arrived. */
  loadEarlier(): void;
  /** Set while the computer is still starting this session: not in the session list yet. */
  opening: Accessor<OpeningSession | undefined>;
  /** Unsubscribe and drop the thread from memory. */
  close(): void;
}

export interface RemoteClient {
  connection: Accessor<Connection>;
  /** How messages travel while live: straight to the computer, or through the relay (remote/direct.ts). */
  linkKind: Accessor<"direct" | "relay">;
  /**
   * Why the computer said no to a direct link, until one opens: `unaccepted` while its helper waits to be accepted
   * there (Use it in /afar), else its reason (`off`, `unavailable`). None from a client with no direct link.
   */
  directOff?: Accessor<string | undefined>;
  /**
   * Set while the computer's answers take longer than a few seconds (remote/round-trip.ts), with which part is
   * slow: the link ("Slow link") or the computer behind it.
   */
  slowness: Accessor<Slowness>;
  linkTimes: Accessor<LinkTimes>;
  /** The relays this computer is reachable on, in order, and which carries the link now (remote/relay-paths.ts); empty with one. */
  paths?: Accessor<PathView[]>;
  /** Takes the link back into this tab once another tab of this browser took it (`connection` is `elsewhere`). */
  useHere?(): void;
  /** True once the computer removed this phone; the app shows the revoked screen. */
  revoked: Accessor<boolean>;
  computer: Accessor<Computer | undefined>;
  sessions: Accessor<Session[]>;
  accounts: Accessor<Account[]>;
  /** True when the computer starts a new session under any of `accounts` (openSession's `account`). */
  canStartOnAccount: Accessor<boolean>;
  /** Where the computer starts a new session (openSession's `environment`); empty from a computer that does not say. */
  environments: Accessor<StartEnvironment[]>;
  usage: Accessor<Usage | undefined>;
  /** Sessions with a decision waiting, newest first. */
  waiting: Accessor<Decision[]>;

  pairing: Accessor<PairingState | undefined>;
  /** Starts pairing from the values in the QR link fragment. */
  pair(fragment: string): void;
  unpair(): Promise<void>;
  /** Stops talking to the computer when the phone switches to another; what the phone keeps for it stays. */
  close(): void;

  /** Folders a new session can open in, and where a new project folder may be made. */
  projects: Accessor<ProjectsState>;
  /** Asks the computer for the lists: "loading" until they arrive, "no-answer" after 10 s. The last lists stay meanwhile. */
  loadProjects(): void;
  /** One level of the computer's folders, for picking any folder: "loading" until it arrives, "no-answer" after 10 s. */
  folders: Accessor<FoldersState>;
  /** Asks for the folders inside `path`, or without it where to start; `folder` shows as its name meanwhile. */
  browseFolders(path?: string, folder?: string): void;
  /**
   * Starts a Claude Code session in the folder `path`; with `name`, in a new folder of that
   * name inside `path`. It runs `prompt` as soon as Claude Code starts, and shows in the
   * session list a few seconds later. `trust`: the person said yes on the phone to trusting
   * the folder, as Claude Code would ask on the computer. Resolves with the computer's answer,
   * a late one too (an idle computer reads asks once a minute), or "no-answer" after 140 s.
   * `account`: the computer's account it starts under, by id, while `canStartOnAccount`.
   * `settings`: the model, effort and permission mode it starts with, of those `projects().settings` offers.
   * `carried`: photos and files for the first prompt. The ask carries text only, so with them the session
   * opens with no prompt and the prompt goes as its first message, with them, once it is listed.
   * `environment`: Claude Desktop or a terminal, one of `environments`; Desktop starts it under its own sign-in, with no `account`.
   */
  openSession(path: string, name?: string, trust?: boolean, prompt?: string, account?: string, settings?: StartSettings,
    carried?: Carried, environment?: StartIn): Promise<OpenResult>;
  /** The computer's conversations, live and closed, newest first. */
  conversations: Accessor<ConversationsState>;
  /** Asks the computer for them: "loading" until they arrive, "no-answer" after 10 s. The last list stays meanwhile. */
  loadConversations(): void;
  /** Asks for the page of conversations older than those listed, while the computer says there are more. */
  loadOlderConversations(): void;
  /** The computer's conversations matching the last search asked for. */
  foundConversations: Accessor<ConversationSearch>;
  /**
   * Asks the computer for its conversations whose title or folder holds `query`; an empty one clears the search.
   * `isEverywhere`: across all projects, ignoring the filter ("Search all projects").
   */
  searchConversations(query: string, isEverywhere?: boolean): void;
  /** The projects this phone narrows its lists to on this computer; empty for All. Kept per computer on this device. */
  projectFilter: Accessor<ProjectFilter>;
  /** Narrows the conversations (and searches) to these projects, asking the computer again; empty for All. */
  setProjectFilter(filter: ProjectFilter): void;
  /**
   * Wakes the conversation on its computer under its own id (Claude Desktop opens it, else a terminal in its folder), running `prompt`
   * once it starts (shown in its thread meanwhile); `trust` and the answer as for `openSession`.
   * `anyway`: the person chose to go on with one the computer said may still run outside Afar. With no prompt it
   * only wakes it. With photos or files (`carried`) the prompt goes with them once the session is listed.
   */
  resumeSession(conversation: Conversation, trust?: boolean, prompt?: string, anyway?: boolean, carried?: Carried): Promise<OpenResult>;

  open(sessionId: string): SessionView;
  /**
   * Photos and files go first, in parts; the prompt names them and the computer refuses it if one is missing.
   * Files go only to a session that says `hasFiles`; `progress` hears each file's bytes sent so far.
   */
  sendPrompt(sessionId: string, text: string, photos?: PhotoDraft[], files?: FileDraft[], progress?: (fileId: string, sent: number) => void): Promise<void>;
  cancelQueued(sessionId: string, promptId: string): Promise<void>;
  /** A queued message into the running turn at Claude's next step, without stopping it. */
  sendQueuedNow(sessionId: string, promptId: string): Promise<void>;
  stopTurn(sessionId: string): Promise<void>;
  /** The thread was shown with the session's activity up to `activeAt`: the session reads as seen on every device. */
  markSeen(sessionId: string, activeAt: number): void;
  answer(sessionId: string, answer: DecisionAnswer): Promise<void>;

  commands(sessionId: string): Promise<SlashCommand[]>;
  /** The commands last listed for the session (else another of the computer's), to show while `commands` asks again. */
  knownCommands(sessionId: string): SlashCommand[] | undefined;
  /** The settings this phone may change for the session; asks the computer on first read. */
  settings(sessionId: string): Accessor<SessionSettings>;
  runCommand(sessionId: string, name: string, args?: string): Promise<void>;
  setConfig(sessionId: string, key: string, value: string | boolean | number): Promise<void>;
  /** A finished tool row's output or change; asks the computer on first read. `agentId`: a subagent's step. */
  stepDetail(sessionId: string, stepId: string, agentId?: string): Accessor<StepDetail>;
  /** One subagent opened: asked for on first read, and again after an ask that went unanswered. */
  agent(sessionId: string, agentId: string): Accessor<AgentDetail>;
  /** Asks what changed in an opened agent; `isFull` for its whole prompt, text and report. */
  refreshAgent(sessionId: string, agentId: string, isFull?: boolean): void;
  /** A background command's output, asked for now (again at each call); none where the source keeps none. */
  backgroundOutput?(sessionId: string, taskId: string): Accessor<BackgroundOutput>;
  /** Stops a background command as Claude Code's TaskStop does; its progress follows. */
  stopBackground?(sessionId: string, taskId: string): Accessor<BackgroundStop>;
  /** An image of the computer's session; asks for it on first read, and again after it failed or was let go. */
  image(sessionId: string, ref: ImageRef): Accessor<ImageState>;
  /** One folder of the session's project folder ('' for the folder itself), asked for now. */
  listFiles(sessionId: string, path: string, showHidden: boolean): Accessor<FolderListing>;
  /** Files and folders anywhere in the session's project whose name holds `query`. */
  searchFiles(sessionId: string, query: string, showHidden: boolean): Accessor<FolderListing>;
  /** A file of the session's project, in parts; asked once while kept, again after it failed. */
  fileDownload(sessionId: string, path: string, size?: number): Accessor<FileDownload>;
  /** Paths of the files Claude changed in the session, as the computer last listed them. */
  changedFiles(sessionId: string): string[];

  chooseChromeProfile(sessionId: string, decisionId: string, profile: ChromeProfileOption): Promise<void>;

  /** The computer's VAPID public key, once it has sent one. */
  pushKey: Accessor<string | undefined>;
  /** Tells the computer where to push and which kinds, or to stop (undefined). */
  sendPush(subscription: PushTarget | undefined, kinds: readonly string[]): Promise<void>;
  /** The phones paired with the computer, this one marked; undefined until a computer that lists them answers. */
  phones: Accessor<PairedPhone[] | undefined>;
  loadPhones(): void;
  /** Asks the computer to remove a paired phone, as its own Revoke does. */
  removePhone(deviceId: string): Promise<void>;
  /** Asks the computer for its accounts again; they also come with each ping while it has more than one. */
  loadAccounts(): void;
  /**
   * Pulled to refresh: dials now if the link is down, then asks for the sessions and the threads on screen again.
   * Resolves at the computer's first answer, which may never come.
   */
  refresh(): Promise<void>;
  /** Asks for the sessions and the threads on screen again while the link is up, unless rows came within `quietMs`. */
  catchUp(quietMs: number): void;
  /**
   * Copies or moves the session to another account, resumed there when `restart`. `confirmed`: the person
   * said yes to taking it out of an organization's account, which the computer refuses without.
   */
  handOff(sessionId: string, accountId: string, mode: HandOffMode, restart: boolean, confirmed?: boolean): Accessor<HandOffProgress>;
  /** The sessions pinned on this device for this computer, newest pin first: the device's own, never sent. */
  pins: Accessor<string[]>;
  /** Pins or unpins a session on this device. */
  setPinned(sessionId: string, isPinned: boolean): void;
  /** The computer renames and deletes sessions (its session list says `canManage`); an older Afar does not. */
  canChangeSessions: Accessor<boolean>;
  /**
   * Renames (to `title`) or deletes a session on the computer, as Claude Code or Claude Desktop would. A name shows
   * at once and goes back if it is refused; a deleted session leaves the lists, and its pin, once it is done.
   */
  changeSession(sessionId: string, action: SessionAction, title?: string): Accessor<ChangeProgress>;
  /** The computer archives and restores Claude Desktop sessions and lists the archived ones; an older Afar does not. */
  canArchiveSessions: Accessor<boolean>;
  /** The archived Claude Desktop sessions as last asked (loadArchived); restoring one is `changeSession(id, "unarchive")`. */
  archivedSessions: Accessor<ArchivedState>;
  loadArchived(): void;
  /**
   * A newer Afar the computer installs in one step when asked, as its last session list said; undefined when it is up
   * to date, was installed another way, or its Afar is older.
   */
  afarUpdate: Accessor<AfarUpdate | undefined>;
  /** How the update this device asked for goes; undefined until one is asked, and once a later list leaves it behind. */
  afarUpdating: Accessor<UpdateProgress | undefined>;
  /** Asks the computer to update Afar now, as `/afar update` does there; only while `afarUpdate` offers a release. */
  updateAfar(): void;
  /** The computer turns speech into text itself, or can once it is turned on; undefined from an older Afar. */
  voice: Accessor<VoiceOffer | undefined>;
  /** How turning voice typing on goes, asked from this device; undefined until it is. */
  voiceSetup: Accessor<VoiceSetup | undefined>;
  /** Asks the computer to fetch what voice typing needs, after the person read what that is. */
  turnOnVoice(): void;
  /** Sends a recording's files to the computer and resolves with what was said, which is never sent on by itself. */
  hearRecording(files: readonly Blob[]): Promise<Heard>;
}
