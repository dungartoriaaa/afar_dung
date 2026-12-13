import { createEffect, createMemo, createSignal, onCleanup, type Accessor } from "solid-js";

import { remote } from "../../app/remote";
import { sessionName } from "../../model/folder-name";
import { canContinueHere, isInHomeFolder, resumeOutcome } from "../../model/resume";
import type { FileDraft } from "../../model/files";
import type { PhotoDraft } from "../../model/photos";
import type { Conversation, OpenResult, OpeningSession, Session } from "../../model/types";
import type { Carried } from "../../remote/client";

/** Reasons the person answers on the phone (the trust question, the yes to one that may still run): a wake leaves them to the send. */
const ASKED_ON_SEND: readonly string[] = ["not-trusted", "running"];

/**
 * A thread whose session is not running (a closed conversation, or a session
 * whose process ended): read from its transcript, with the composer of any
 * thread. The first keystroke or attachment wakes it on the computer (`wake`),
 * once per view; what is sent goes with the ask to wake it, or once it is
 * listed, photos and files too. Claude Code's trust question comes first where
 * needed (in the home folder every time, where it then runs with no window),
 * and the person's yes when it may still run outside Afar.
 */
export function resumeControls(props: {
  sessionId: string;
  session: Accessor<Session | undefined>;
  /** Set once the computer opened it, until it is listed. */
  opening: Accessor<OpeningSession | undefined>;
  /** A prompt that did not go: back into the field. */
  onGiveBack: (text: string) => void;
}) {
  const conversation = createMemo(() => [...remote.conversations().conversations, ...remote.foundConversations().conversations]
    .find(c => c.sessionId === props.sessionId));
  const isLive = () => {
    const s = props.session();
    return s !== undefined && s.state !== "ended";
  };
  /** When this view first asked the computer to wake it, until its session runs or the computer refuses. */
  const [startedAt, setStartedAt] = createSignal<number>();
  /** The prompt waiting on the trust question. */
  const [asking, setAsking] = createSignal<string>();
  /** The prompt waiting on the person's yes to a conversation that may still run outside Afar, and the trust given. */
  const [running, setRunning] = createSignal<{ text: string; trust?: boolean }>();
  const [refusal, setRefusal] = createSignal<string>();
  /** The photos and files of the prompt a question holds. */
  let heldCarried: Carried | undefined;
  /** Asks sent and not answered yet: the wake and a send may overlap. */
  let unanswered = 0;
  /** A send is waiting on its answer: one at a time. */
  let isSending = false;
  /** This view asked to wake it already. */
  let hasWoken = false;
  let isGone = false;
  onCleanup(() => (isGone = true));

  createEffect(() => {
    if (isLive()) setStartedAt(undefined);
  });
  // Opened straight from a link or a reload: the computer's list names it and its folder.
  if (!props.session() && remote.conversations().status === "idle") remote.loadConversations();
  // And whether it opens the home folder from the phone.
  if (!props.session() && remote.projects().status === "idle") remote.loadProjects();

  const isClosed = () => !isLive() && !props.opening() && startedAt() === undefined && !conversation()?.isOpen;
  /** In the home folder, which Claude Code asks about at every start: the phone asks each time too. */
  const isHome = () => isInHomeFolder(source(), remote.projects().home);
  /** Claude Desktop's: woken in Desktop, whatever its folder, with no trust question (Desktop asks its own). */
  const isDesktop = () => conversation()?.isDesktop === true;
  /** What it resumes from: the listed conversation, else what the phone knows of the session. */
  const source = (): Conversation => conversation() ?? {
    sessionId: props.sessionId, title: props.session()?.title ?? "", folder: props.session()?.folder ?? "",
    usedAt: props.session()?.activeAt ?? props.session()?.updatedAt ?? 0,
  };

  /** One ask to the computer: the starting mark shows from the first until the last answers, and goes on a refusal. */
  async function ask(from: Conversation, trust?: boolean, text?: string, anyway?: boolean,
    carried?: Carried): Promise<OpenResult> {
    unanswered += 1;
    setStartedAt(at => at ?? Date.now());
    const result = await remote.resumeSession(from, trust, text, anyway, carried);
    unanswered -= 1;
    if (!isGone && unanswered === 0 && "reason" in result && !props.opening()) setStartedAt(undefined);
    return result;
  }

  /**
   * The person started on a message (a keystroke or an attachment): the computer wakes the session now, so it
   * runs by the time the message goes. Once per view, and only where no question comes first: merely opening
   * the thread asks nothing, which would switch the computer's window at every browse.
   */
  function wake() {
    if (hasWoken || !isClosed() || remote.connection() !== "live") return;
    const from = source();
    if (!isDesktop() && (from.isTrusted === false || isHome() || conversation()?.isActive === true)) return;
    hasWoken = true;
    setRefusal(undefined);
    void ask(from).then(result => {
      if (isGone || "sessionId" in result || isSending || ASKED_ON_SEND.includes(result.reason)) return;
      setRefusal(result.reason);
    });
  }

  async function send(text: string, photos: PhotoDraft[] = [], files: FileDraft[] = [], trust?: boolean, anyway?: boolean) {
    // Sent already, with no answer yet: one at a time. A wake under way does not stop it: the computer starts it once.
    if (isSending) return props.onGiveBack(text);
    const from = source();
    const carried = photos.length || files.length ? { photos, files } : undefined;
    setRefusal(undefined);
    setAsking(undefined);
    setRunning(undefined);
    heldCarried = undefined;
    if (!isDesktop() && (from.isTrusted === false || isHome()) && !trust) {
      heldCarried = carried;
      return setAsking(text);
    }
    // Listed as open, yet this phone has no such session: the list may be stale, so it is asked again.
    if (conversation()?.isOpen) remote.loadConversations();
    isSending = true;
    const result = await ask(from, trust, text, anyway, carried).finally(() => (isSending = false));
    if (isGone) return;
    const outcome = resumeOutcome(result, { trust, anyway });
    if (outcome === "opened" || "sessionId" in result) return;
    heldCarried = carried;
    if (outcome === "ask-trust") return setAsking(text);
    if (outcome === "ask-running") return setRunning({ text, ...(trust && { trust }) });
    heldCarried = undefined;
    setRefusal(result.reason);
    props.onGiveBack(text);
  }

  return {
    /** Not running, and not being woken: its first keystroke wakes it. */
    isClosed,
    /** Not running here: being woken, opening, or closed. What it is sent goes once it is listed. */
    isAsleep: () => !isLive(),
    /** Since when this view has asked the computer to wake it, while it does not run yet. */
    wakingSince: startedAt,
    /**
     * Closed in the home folder, on a computer that opens no session there: no composer, a note that it continues
     * on the computer. Until the computer says, the composer shows; an older one refuses with that reason.
     */
    isReadOnly: () => isClosed() && !isDesktop() && remote.projects().status === "ready" &&
      !canContinueHere(source(), remote.projects().home),
    /** Closed here, while a Claude Code without Afar may run it on the computer: readable, controlled only from there. */
    isActive: () => isClosed() && !isDesktop() && conversation()?.isActive === true,
    /** The trust question is about the home folder, for this session only. */
    isHome,
    /**
     * Its prompts go to the resume: not running in this phone's list (one the computer's list says is open
     * included, which the computer then hands them to), and not already started.
     */
    takesPrompt: () => !isLive() && !props.opening(),
    /** Since when it is starting, while it is. */
    startingAt: () => props.opening()?.at ?? startedAt(),
    title: () => sessionName(source()),
    folder: () => source().folder,
    asking,
    running: () => running() !== undefined,
    refusal,
    wake,
    send,
    trust: () => void send(asking() ?? "", heldCarried?.photos, heldCarried?.files, true),
    cancel: () => {
      const text = asking();
      setAsking(undefined);
      heldCarried = undefined;
      if (text) props.onGiveBack(text);
    },
    /** The person's yes: resumed though it may still run outside Afar. */
    resumeAnyway: () => {
      const held = running();
      if (held) void send(held.text, heldCarried?.photos, heldCarried?.files, held.trust, true);
    },
    cancelRunning: () => {
      const held = running();
      setRunning(undefined);
      heldCarried = undefined;
      if (held) props.onGiveBack(held.text);
    },
  };
}

export type ResumeControls = ReturnType<typeof resumeControls>;
