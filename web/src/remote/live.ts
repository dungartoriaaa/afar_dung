import { createSignal } from "solid-js";
import { fingerprint, open, parseMessage, recentMarks, seal, SequenceSource, type Envelope } from "@afar/protocol";

import { photoParts, type PhotoDraft } from "../model/photos";
import type { FileDraft } from "../model/files";
import { filesControls, sendFileParts } from "./files";
import type { Computer, Connection, LinkTimes, Usage, UsageLimit } from "../model/types";
import { liveLimits } from "../model/plan-limits";
import { cacheWriter, threadCache } from "./cache";
import { sessionControls } from "./controls";
import { agentDetails } from "./agents";
import { backgroundControls } from "./background";
import { afarUpdateControls } from "./afar-update";
import { voiceControls } from "./voice";
import { mediaControls } from "./media";
import type { RemoteClient, SessionView } from "./client";
import type { PairedComputer } from "./device-store";
import { DirectLink, type LinkKind, type RtcOut } from "./direct";
import { isDirectOn, isTurnOn, lastLink } from "./direct-prefs";
import { LinkState, leaseBlock } from "./link-state";
import { forgetComputer, vapidKeyName } from "./forget";
import { revokeSelf } from "./self-revoke";
import { handOffControls } from "./hand-off";
import { phonesControls } from "./phones";
import { HistoryAsks } from "./history-asks";
import { LiveState, type HeldPrompt, type Snapshot } from "./live-state";
import { askPatiently } from "./patience";
import { firstPrompt, newSessionControls, type Attached } from "./new-session";
import { sessionActionControls } from "./session-actions";
import { Outbox } from "./outbox";
import { RelaySocket, type Inbound, type LinkStatus, type Outbound, type SocketHandlers } from "./relay-socket";
import { asOldCopy, probeRoom } from "./room-gone";
import { QuickPath } from "./quick-path";
import { RoundTrips, SLOW_MS, type Slowness } from "./round-trip";
import { closeNotices, settledDecisionTags } from "./settled-notices";
import { canReach, checkMove, dropMove, keepMove, moved, MoveRetry, pendingMove } from "./relay-move";
import { acknowledgeSweep, nextPaths, onPath, PathSwitch, pathsOf, sweep, SWITCH_AGAIN_MS, withoutPath, withPath, type PathView, type RelayPath } from "./relay-paths";
import { noteRelayLoad, noteRelayRestart, relayNotice } from "./relay-notice";
import { noteLinkPaired } from "./link-paired";
import { deviceStore } from "./device-store";
import type { Outgoing } from "./wire";
import { newId } from "../model/ids";
import { keepProjectFilter, readProjectFilter } from "../model/project-filter";
import { rowsFor, startChoices } from "../model/start-settings";

// The real client: one paired computer, reached through the relay. Everything
// the phone sends or reads is sealed with the pair key; the relay sees routing
// fields and ciphertext only.

const COMPUTER = "computer";
/**
 * What still goes if the app closes before the relay stored it: what the person
 * wrote or chose. Not a stop, which arriving late could end a later turn.
 */
const DURABLE = new Set<Outgoing["type"]>(["prompt.send", "command.run", "decision.answer"]);
const PING_MS = 30_000;
/** While the round trip shows slow, the other paths are timed at most this often (quick-path.ts). */
const SWEEP_SOON_MS = 20_000;
/** Parts of a file sent ahead of what the relay has stored, so a large file never waits whole in memory. */
const PARTS_AHEAD = 32;
/** What the computer sends to a ping, which says nothing of the threads: a link with only these is quiet. */
const PING_ANSWERS = new Set(["session.list", "plan.usage", "accounts.list", "relay.load", "push.key"]);

/**
 * The computer's usage meters: each plan window the account has that has not
 * reset yet, in Claude's order. None left, none shown.
 */
export function planUsage(limits: UsageLimit[], now = Date.now()): Usage | undefined {
  const live = liveLimits(limits, now);
  return live.length ? { limits: live } : undefined;
}

/** How long the phone waits for TURN credentials before dialling without them. */
const TURN_WAIT_MS = 5_000;

/**
 * TURN servers for the direct link, only when the person turned TURN on: the
 * relay mints short-lived ones where its operator set TURN up, and none
 * otherwise (any refusal leaves the link to STUN, then the relay).
 */
async function turnServers(paired: PairedComputer): Promise<RTCIceServer[]> {
  if (!isTurnOn()) return [];
  const response = await fetch(`${paired.relay}/v1/rooms/${paired.room}/turn`, {
    method: "POST",
    headers: { "x-afar-id": paired.deviceId, authorization: `Bearer ${paired.deviceToken}` },
    // A slow answer must not hold up the dial for long: it goes on without TURN.
    signal: AbortSignal.timeout(TURN_WAIT_MS),
  });
  if (!response.ok) return [];
  const { iceServers } = (await response.json()) as { iceServers?: unknown };
  if (!Array.isArray(iceServers)) return [];
  return iceServers.filter((server): server is RTCIceServer => {
    const s = server as { urls?: unknown; username?: unknown; credential?: unknown };
    return Array.isArray(s.urls) && s.urls.every(url => typeof url === "string" && /^turns?:/.test(url)) &&
      typeof s.username === "string" && typeof s.credential === "string";
  });
}

export function createLiveClient(pairing: PairedComputer, snapshot: Snapshot | undefined): RemoteClient {
  const { room, deviceId, pairKey } = pairing;
  const lifetime = new AbortController();
  const { signal } = lifetime;
  /** The pairing as it stands: a relay move changes its relay and token, nothing else. */
  let paired = pairing;
  const [connection, setConnection] = createSignal<Connection>("reconnecting");
  const [linkTimes, setLinkTimes] = createSignal<LinkTimes>(snapshot?.heardAt ? { heardAt: snapshot.heardAt } : {});
  const [usage, setUsage] = createSignal<Usage | undefined>();
  const [revoked, setRevoked] = createSignal(false);
  let unpairing: Promise<void> | undefined;
  let directRemoval: { seq: number; confirmed(): void } | undefined;
  const [linkKind, setLinkKind] = createSignal<LinkKind>("relay");
  /** Why the computer last said no to a direct link (remote/direct.ts refused), until one opens. */
  const [directOff, setDirectOff] = createSignal<string | undefined>();
  const [slowness, setSlowness] = createSignal<Slowness>();
  /** Each path's time, to keep the link on the quickest (quick-path.ts). */
  const quick = new QuickPath();
  /** The last whole round trip on the path in use. */
  let wholeMs: number | undefined;
  /** When the other paths were last read (sweepOthers), and whether a move for speed is under way (toQuicker). */
  let sweptAt = 0;
  const sweeping = new Map<string, { token: string; controller: AbortController }>();
  signal.addEventListener("abort", () => {
    for (const read of sweeping.values()) read.controller.abort();
    sweeping.clear();
  }, { once: true });
  let isQuickening = false;
  const roundTrips = new RoundTrips(onSlowness, undefined, (whole, linkMs) => {
    wholeMs = whole;
    if (linkMs === undefined) return;
    quick.answered(paired.relay, linkMs);
    void toQuicker();
  });
  /** Pulls to refresh waiting for the computer's answer: the next session list. */
  const refreshes: (() => void)[] = [];
  /** Each path's last answer (relay-paths.ts): true when it answered, false when it did not. */
  const [answered, setAnswered] = createSignal<Record<string, boolean>>({});
  const [computer, setComputer] = createSignal<Computer>({ name: paired.computer, fingerprint: "" });
  void fingerprint(paired.machinePublicKey).then(fp => setComputer({ name: paired.computer, fingerprint: fp }));

  const link = new LinkState(room, deviceId, paired.relay, snapshot?.replay?.deviceId === deviceId ? snapshot.replay.guard : undefined);
  const sequence = new SequenceSource(() => leaseBlock(room));
  /**
   * Signalling for the direct link always goes by the relay, under blocks of
   * its own: a link being restarted cannot carry its own offer, and a number
   * from the message stream's block sent by the relay behind later ones sent
   * on the link would be refused as a replay. The ping that says this phone
   * moved to another relay goes the same way (follow).
   */
  const signalling = new SequenceSource(() => leaseBlock(room));
  const latest = (): Snapshot => {
    const now = state.snapshot();
    return { ...now, replay: { deviceId, guard: link.guard.state() }, controls: controls.keep(new Set(now.sessions.map(s => s.id))), lists: newSession.keep(),
      ...(linkTimes().heardAt && { heardAt: linkTimes().heardAt }) };
  };
  /**
   * The relay's read position moves only with a saved snapshot that holds what
   * was read: acknowledged messages are gone from the relay, so a reload
   * before the save would lose them for good. `handled` is how far the relay's
   * inbox was handled in this page; each save carries it and the replay guard
   * as they were when the snapshot was taken.
   */
  let handled = link.cursor;
  let lastMark = 0;
  let marks = 0;
  const standbyHandled = new Map<RelayPath, number>();
  const cache = cacheWriter(room, latest, {
    mark: () => ({ id: ++marks, cursor: handled, guard: link.guard.state(), standby: [...standbyHandled] }),
    saved: mark => {
      if (signal.aborted || mark.id < lastMark) return;
      lastMark = mark.id;
      for (const [path, through] of mark.standby) {
        if (!standbyHandled.has(path)) continue;
        if (standbyHandled.get(path) === through) standbyHandled.delete(path);
        void acknowledgeSweep(pairing, path, through, signal);
      }
      try {
        link.saveAs(mark.cursor, mark.guard);
      } catch {
        // The active socket can retry its cursor on the next save.
        return;
      }
      socket.commit(mark.cursor);
    },
  });
  const state = new LiveState(snapshot, cache.save);
  // Kept apart in storage: the thread read with the record is saved already, the rest are read after the first paint.
  if (snapshot?.kept) {
    cache.known(snapshot.threads, snapshot.kept);
    requestAnimationFrame(() => setTimeout(() => void threadCache.threads(room).then(threads => cache.known(state.seed(threads)))));
  }
  // A prompt of this phone's still on its way stays in view under the page (live-state.ts).
  const historyAsks = new HistoryAsks((sessionId, reason) => {
    state.askedHistory(sessionId);
    void send({ type: "history.get", sessionId, ...(reason && { reason }) });
  }, sessionId => !state.isOpening(sessionId));
  // Out of step with the computer's revision: the thread is read again, and the computer counts it for its doctor.
  // Not while the relay is busy, which pauses live rows on purpose: its "ok" reads every thread on screen again.
  state.onStale = sessionId => { if (!relayNotice(room)) historyAsks.stale(sessionId); };
  const vapidKey = vapidKeyName(room);
  const [pushKey, setPushKey] = createSignal<string | undefined>(localStorage.getItem(vapidKey) ?? undefined);
  let pinger: ReturnType<typeof setInterval> | undefined;
  /** The newest activity this phone told the computer it showed, by session: each mark goes once. */
  const seenSent = new Map<string, number>();
  /** A second tap can arrive while the first answer is still being sealed for the outbox. */
  const answering = new Set<string>();

  /** Seals and queues a message; resolves to its sequence number. */
  async function send(message: Outgoing): Promise<number> {
    const envelope: Outbound = await seal({
      key: pairKey, room, from: deviceId, to: COMPUTER, seq: await sequence.next(), payload: { v: 1, ...message },
    });
    if (message.type === "decision.answer") envelope.k = "d";
    // On the direct link when it is open and may be used, else by the relay (direct.ts).
    direct.send([envelope], DURABLE.has(message.type));
    return envelope.seq;
  }
  /** A ping by the relay, under the signalling blocks: the computer hears this phone on the relay it moved to. */
  async function announce(): Promise<void> {
    const envelope: Outbound = await seal({
      key: pairKey, room, from: deviceId, to: COMPUTER, seq: await signalling.next(), payload: { v: 1, type: "ping" },
    });
    socket.send([envelope]);
  }
  async function sendSignal(message: RtcOut): Promise<void> {
    const envelope: Outbound = await seal({
      key: pairKey, room, from: deviceId, to: COMPUTER, seq: await signalling.next(), payload: { v: 1, ...message },
    });
    socket.send([envelope]);
  }
  /** The prompt behind a sequence number, to say plainly when one could not be sent. */
  const seqPrompts = new Map<number, { sessionId: string; promptId: string }>();

  /** When the computer last sent more than a ping's answer (catchUp). */
  let activeAt = 0;

  /** What arrives, from the relay or the direct link, is handled one item at a time in arrival order. */
  let inbound: Promise<unknown> = Promise.resolve();
  function inOrder<T>(work: () => Promise<T>): Promise<T> {
    const next = inbound.then(work);
    inbound = next.catch(() => undefined);
    return next;
  }

  function receive(batch: Inbound[]): Promise<void> {
    return inOrder(async () => {
      const listed = { isListed: false };
      for (const item of batch) {
        if ("evicted" in item) {
          // Older messages were dropped while the phone was away: ask for the present again.
          ping();
          historyAsks.resync();
          continue;
        }
        await handle(item.envelope, listed);
      }
      settle(listed.isListed);
      // The computer's writers move to the direct link once it confirms what the relay brought.
      direct.acknowledge();
    });
  }

  /** One envelope from the direct link; its guard state is saved with the next snapshot, which holds what it did. */
  function receiveDirect(envelope: Envelope): Promise<void> {
    return inOrder(async () => {
      const listed = { isListed: false };
      await handle(envelope, listed);
      cache.save();
      settle(listed.isListed);
    });
  }

  async function handle(envelope: Envelope, listed: { isListed: boolean }): Promise<void> {
    if (envelope.room !== room) return;
    let payload: unknown;
    try {
      payload = await open({ key: pairKey, envelope, expectedFrom: COMPUTER, self: deviceId });
    } catch {
      return;
    }
    if (signal.aborted) return;
    await link.handle(envelope.seq, () => applyPayload(payload, listed));
  }

  async function applyPayload(payload: unknown, listed: { isListed: boolean }): Promise<void> {
    const parsed = parseMessage(payload);
    if (!parsed.ok) return;
    setLinkTimes(times => ({ ...times, heardAt: Date.now() }));
    if (!PING_ANSWERS.has(parsed.message.type)) activeAt = Date.now();
    direct.heard();
    if (parsed.message.type === "rtc.answer" || parsed.message.type === "rtc.bye") return direct.signal(parsed.message);
    if (parsed.message.type === "history.start") historyAsks.started(parsed.message.sessionId);
    // Asked for by Settings or sent after a pairing by link: either may name a device to announce.
    if (parsed.message.type === "devices.list") noteLinkPaired(room, parsed.message.devices, deviceId, paired.pairedAt);
    // Hand-off answers first: a `session.refused` for anything else is the new-session ask's.
    if (controls.receive(parsed.message) || agents.receive(parsed.message) || backgroundTasks.receive(parsed.message) || media.receive(parsed.message) || files.receive(parsed.message) || handOff.receive(parsed.message) ||
      newSession.receive(parsed.message) || phones.receive(parsed.message) || sessionActions.receive(parsed.message) ||
      afarUpdate.receive(parsed.message) || voice.receive(parsed.message)) return;
    if (parsed.message.type === "session.list") {
      listed.isListed = true;
      roundTrips.answered();
      for (const answered of refreshes.splice(0)) answered();
    }
    if (parsed.message.type === "relay.load") {
      noteRelayLoad(room, parsed.message.level, parsed.message.shared);
      // Live rows paused while it was busy: the threads on screen are read again.
      if (parsed.message.level === "ok") historyAsks.resync();
    } else if (parsed.message.type === "relay.restart") {
      noteRelayRestart(room);
    } else if (parsed.message.type === "relay.move") {
      keepMove(room, parsed.message.relay, parsed.message.deviceToken);
      void follow(parsed.message.relay, parsed.message.deviceToken);
    } else if (parsed.message.type === "relay.path") {
      // Another address of a relay this phone has a path to (a second ts.net name): the token it has there.
      const told = parsed.message;
      const token = "sameAs" in told ? pathsOf(paired).find(path => path.relay === told.sameAs)?.deviceToken : told.deviceToken;
      if (token) await keepPaths(withPath(paired, { relay: told.relay, deviceToken: token }));
    } else if (parsed.message.type === "relay.path.drop") {
      const next = withoutPath(paired, parsed.message.relay);
      if (next && next.relay !== paired.relay) {
        // The pairing must commit now, but onRelay waits for this batch to finish.
        if (!(await switchTo({ relay: next.relay, deviceToken: next.deviceToken }, next, true))) throw new Error("Relay change was not saved");
      } else if (next) await keepPaths(next);
    } else if (parsed.message.type === "plan.usage") {
      setUsage(planUsage(parsed.message.limits));
    } else if (parsed.message.type === "push.key") {
      localStorage.setItem(vapidKey, parsed.message.publicKey);
      setPushKey(parsed.message.publicKey);
    } else {
      // A hidden session's thread is forgotten here; if it is shown again, its history is asked anew.
      if (parsed.message.type === "session.update" && parsed.message.session.status === "hidden") {
        historyAsks.forget(parsed.message.session.sessionId);
      }
      state.apply(parsed.message);
      // Answered elsewhere (the computer, another phone): its notification goes now, not with the next list.
      if (parsed.message.type === "decision.resolved") closeSettledNotices();
    }
  }

  function settle(isListed: boolean) {
    // A session started from this phone may be listed now, after time away too.
    historyAsks.recheck();
    // One another device started in a new folder: the projects are asked for again, so it is listed here too.
    newSession.noticeSessions(state.sessions());
    // The whole list answers a ping, after anything older: what it says no longer waits is settled.
    if (isListed) closeSettledNotices();
  }

  /** Decision notifications of sessions that wait on nothing close while Afar is on screen (settled-notices.ts). */
  function closeSettledNotices() {
    if (document.visibilityState !== "visible" || !("serviceWorker" in navigator)) return;
    const tags = settledDecisionTags(state.sessions(), state.waiting());
    void navigator.serviceWorker.getRegistration().then(registration => closeNotices(registration, tags)).catch(() => undefined);
  }

  /** What the socket said last, so a check of the other paths that ends after it moved on says nothing. */
  let socketStatus: LinkStatus | undefined;

  /**
   * The relay in use no longer knows the room. With other paths it is gone only once each of them says the same;
   * meanwhile it reads as down, and the path switch tries them as for any relay down.
   */
  function onGone(): LinkStatus {
    const others = pathsOf(paired).filter(path => path.relay !== paired.relay);
    if (!others.length || connection() === "gone") return "gone";
    void Promise.all(others.map(path => probeRoom({ relay: path.relay, room, deviceId, deviceToken: path.deviceToken }))).then(answers => {
      if (socketStatus === "gone" && answers.every(answer => answer === "absent")) setConnection("gone");
    });
    return "offline";
  }

  function onStatus(said: LinkStatus) {
    if (signal.aborted) return;
    socketStatus = said;
    const status = said === "gone" ? onGone() : said;
    // The tab that took the link over reads everything now, the direct link included.
    if (status === "elsewhere") direct.stop();
    if (status !== "live") {
      direct.relay(false);
      roundTrips.reset();
      moveRetry.stop();
    }
    // Down with another path to go to: the next that answers carries the link (relay-paths.ts).
    if (status !== "live") quick.failed(paired.relay);
    if (status === "live") pathSwitch.up();
    else if ((status === "reconnecting" || status === "offline") && pathsOf(paired).length > 1) pathSwitch.down();
    if (status !== "revoked") {
      // Up: since when. Down: since when it first went, kept through the retries.
      if (status === "live" && connection() !== "live") setLinkTimes(times => ({ ...times, liveSince: Date.now(), lostAt: undefined }));
      if (status !== "live" && linkTimes().lostAt === undefined) setLinkTimes(times => ({ ...times, lostAt: Date.now() }));
      return setConnection(status);
    }
    if (unpairing) {
      directRemoval?.confirmed();
      return;
    }
    setRevoked(true);
    void forget().catch(() => {});
  }

  const controls = sessionControls(send, snapshot?.controls, () => cache.save());
  const agents = agentDetails(send);
  const backgroundTasks = backgroundControls(send);
  const media = mediaControls(send);
  const files = filesControls(send);
  /** Waits while many parts are still on their way to the relay, as long as the link is up. */
  async function pace(): Promise<void> {
    while (socket.waiting > PARTS_AHEAD && connection() === "live") await new Promise(resolve => setTimeout(resolve, 50));
  }
  // A resumed conversation's thread was read from its transcript: it is read again once its session is listed.
  const newSession = newSessionControls(send, (sessionId, opening, prompt, hasPrompt) => {
    state.markOpening(sessionId, opening);
    if (prompt && hasPrompt) state.addStartingPrompt(sessionId, prompt);
    else if (prompt) {
      // Not taken (an older computer, one too long to start with, a resume already under way): it goes as a
      // message once the session is listed, now if it is.
      state.dropStartingPrompt(sessionId);
      if (state.isOpening(sessionId)) state.holdPrompt(sessionId, { id: newId(), text: prompt, photos: [] });
      else void deliver(sessionId, prompt, []);
    }
    historyAsks.reopen(sessionId);
  }, snapshot?.lists, () => cache.save(), readProjectFilter(room));
  // The resumed session shows as the one it came from until it is listed.
  const handOff = handOffControls(send, (sessionId, fromSessionId) => {
    const from = state.sessions().find(s => s.id === fromSessionId);
    state.markOpening(sessionId, { name: from?.title ?? "", folder: from?.folder ?? "", at: Date.now() });
  });

  const phones = phonesControls(send, paired.deviceId);
  // A session deleted on the computer leaves this device's state, lists and cache, also those saved before (after a reload).
  const sessionActions = sessionActionControls(send, paired.room, sessionId => {
    state.drop(sessionId);
    newSession.drop(sessionId);
  }, newSession.loadConversations);
  for (const sessionId of sessionActions.deleted()) state.drop(sessionId);
  const afarUpdate = afarUpdateControls(send);
  // Parts are kept by whichever process reads this device's mail, whatever session they name: a recording has none.
  const voice = voiceControls(send, parts => sendFileParts(send, newId(), parts, undefined, pace));

  const handlers: SocketHandlers = {
    receive,
    handled(through) {
      handled = Math.max(handled, through);
      cache.save();
    },
    status: onStatus,
    tooLarge(seq) {
      const prompt = seqPrompts.get(seq);
      if (prompt) state.apply({ v: 1, type: "prompt.failed", ...prompt, reason: "too-large" });
    },
    stored: seq => roundTrips.stored(seq),
    ready() {
      direct.relay(true);
      // A move that could not be checked before is tried again whenever the link comes up.
      const move = pendingMove(room);
      if (move) void follow(move.relay, move.deviceToken);
      greet();
      sweepOthers();
      clearInterval(pinger);
      let ticks = 0;
      pinger = setInterval(() => {
        if (document.visibilityState !== "visible") return;
        ping();
        // Every minute, the other paths' heartbeat: one read of what waits there (relay-paths.ts).
        if (++ticks % 2 === 0 && pathsOf(paired).length > 1) sweepOthers();
      }, PING_MS);
    },
    // Back after a while away with the socket still open: the computer hears this phone is open again now, not
    // at the next timed ping, and the ping's answer proves the socket alive.
    resumed: greet,
  };
  /** The ping first: the computer then sends the threads on screen again from the page on. */
  function greet() {
    const wasAway = historyAsks.isAway();
    ping();
    if (wasAway) historyAsks.resync();
  }
  // A kept move is tried again while this phone is still on the old relay.
  const moveRetry = new MoveRetry(() => {
    const move = pendingMove(room);
    if (move && connection() === "live") void follow(move.relay, move.deviceToken);
  });
  let socket = new RelaySocket(paired, link, handlers, new Outbox<Outbound>(room), seq => direct.holds(seq));
  // The same storage the socket keeps what the person sent in, for what the direct link took and has not confirmed.
  const kept = new Outbox<Outbound>(room);
  const direct = new DirectLink({
    signal: message => void sendSignal(message),
    receive: receiveDirect,
    marks: () => recentMarks(link.guard.state()),
    relay: (envelopes, isDurable) => socket.send(envelopes, isDurable),
    keep: envelope => kept.keep(envelope),
    drop: seq => {
      socket.drop(seq);
      if (directRemoval?.seq === seq) directRemoval.confirmed();
    },
    kind: setLinkKind,
    refused: why => setDirectOff(why),
  }, { isEnabled: isDirectOn, turnServers: () => turnServers(paired), lastLink: lastLink(room) });
  socket.start();
  direct.start();
  let isMoving = false;
  const pathSwitch = new PathSwitch(() => void failOver());

  const savePairing = (next: PairedComputer) =>
    deviceStore.save(next, signal).then(() => !signal.aborted, () => false);

  /** Saves the pairing with its paths as the computer last told them. */
  async function keepPaths(next: PairedComputer): Promise<void> {
    await deviceStore.save(next, signal);
    if (!signal.aborted) adoptPaths(next);
  }

  function adoptPaths(next: PairedComputer): void {
    paired = next;
    const paths = pathsOf(next);
    for (const [relay, { token, controller }] of sweeping) {
      if (relay !== next.relay && token !== next.deviceToken && paths.some(p => p.relay === relay && p.deviceToken === token)) continue;
      controller.abort();
      sweeping.delete(relay);
    }
  }

  /** The relay in use stopped answering: the next path that answers carries the link, the computer hears this phone there. */
  async function failOver(): Promise<void> {
    if (signal.aborted || isMoving || connection() === "live") return;
    const from = socket;
    for (const path of nextPaths(paired)) {
      const isUp = await checkMove(paired, path.relay, path.deviceToken, signal);
      // The original socket may have reconnected, moved, or yielded to another tab during the probe.
      if (signal.aborted || socket !== from || (connection() !== "reconnecting" && connection() !== "offline")) return;
      setAnswered(was => ({ ...was, [path.relay]: isUp }));
      if (!isUp) quick.failed(path.relay);
      if (isUp && await switchTo(path)) return;
    }
    // None answered: the link keeps redialling the relay in use, and the paths are tried again.
    if (!signal.aborted && connection() !== "live") pathSwitch.down(SWITCH_AGAIN_MS);
  }

  /** Reads each standby independently; a slow mailbox keeps only its own read in flight. */
  function sweepOthers(): void {
    if (signal.aborted) return;
    sweptAt = Date.now();
    for (const path of pathsOf(paired)) {
      if (path.relay === paired.relay || path.deviceToken === paired.deviceToken || sweeping.has(path.relay)) continue;
      const controller = new AbortController();
      sweeping.set(path.relay, { token: path.deviceToken, controller });
      void readStandby(path, controller.signal).finally(() => {
        if (sweeping.get(path.relay)?.controller === controller) sweeping.delete(path.relay);
      });
    }
  }

  async function readStandby(path: RelayPath, reading: AbortSignal): Promise<void> {
    const found = await sweep<Inbound>(paired, path, reading, ms => {
      if (!reading.aborted) quick.answered(path.relay, ms);
    });
    if (reading.aborted) return;
    setAnswered(was => ({ ...was, [path.relay]: found !== undefined }));
    if (found === undefined) quick.failed(path.relay);
    if (found?.length) {
      try {
        await receive(found);
      } catch {
        // The mailbox still holds this batch. Retry on the next sweep.
        return;
      }
      if (signal.aborted) return;
      const through = Math.max(0, ...found.map(item => item.rseq));
      if (through > 0) standbyHandled.set(path, Math.max(standbyHandled.get(path) ?? 0, through));
      cache.save();
      // Rows sent there came out of order with the ones here: the threads on screen are read again.
      historyAsks.resync();
    }
    void toQuicker(slowness() ? slowMs() : undefined);
  }

  /**
   * The hint holds its state (round-trip.ts). Slow with a path clearly quicker
   * than the whole trip: the slow part is the path, the phone moves and blames
   * nobody. Slow with none known yet: the other paths are timed now, not at the
   * next minute's read, at most every SWEEP_SOON_MS.
   */
  function onSlowness(said: Slowness) {
    if (said && pathsOf(paired).length > 1) {
      // toQuicker decides before its first wait: a move under way says the slow part is the path.
      void toQuicker(slowMs());
      if (isQuickening) return setSlowness(undefined);
      if (Date.now() - sweptAt >= SWEEP_SOON_MS) sweepOthers();
    }
    setSlowness(said);
  }
  const slowMs = () => Math.max(wholeMs ?? 0, SLOW_MS);

  /** Every path in the phone's order this page can reach, the one in use included. */
  function reachable(): string[] {
    return pathsOf(paired).map(path => path.relay).filter(relay => relay === paired.relay || canReach(relay));
  }

  /**
   * Moves the link to a path clearly quicker than the one in use, or back to
   * an earlier one as quick again (quick-path.ts), the way a failover moves
   * it: what is on screen, queued and asked stays. Never off a direct link,
   * which carries the traffic itself.
   */
  async function toQuicker(slow?: number): Promise<void> {
    if (signal.aborted || isMoving || isQuickening || connection() !== "live" || linkKind() === "direct") return;
    const choice = quick.pick(paired.relay, reachable(), slow);
    const path = choice && pathsOf(paired).find(p => p.relay === choice.relay);
    if (!choice || !path) return;
    const from = paired.relay;
    isQuickening = true;
    try {
      if (!(await switchTo(path))) return;
      if (choice.because === "quicker") quick.leftSlow(from);
    } finally {
      isQuickening = false;
    }
  }

  /**
   * The computer moved to another relay (plugin/src/own-relay/move.ts). Once
   * that relay answers with the new token, the pairing is saved with it and
   * the link starts there from its first message, taking along what the
   * person sent lately. Anything that fails leaves the phone where it was.
   */
  async function follow(relay: string, deviceToken: string) {
    if (relay === paired.relay && deviceToken === paired.deviceToken) {
      moveRetry.stop();
      return dropMove(room);
    }
    if (isMoving) return;
    isMoving = true;
    try {
      const reachable = await checkMove(paired, relay, deviceToken, signal);
      if (signal.aborted) return;
      if (!reachable) return moveRetry.failed();
      moveRetry.stop();
      const next = moved(paired, relay, deviceToken);
      if (!(await savePairing(next))) return;
      dropMove(room);
      await onRelay(next);
    } finally {
      isMoving = false;
    }
  }

  /** Switches to another of this computer's paths, saved with `next`, the pairing on it. */
  async function switchTo(path: RelayPath, next = onPath(paired, path), fromInbox = false): Promise<boolean> {
    if (isMoving) return false;
    isMoving = true;
    if (!(await savePairing(next))) {
      isMoving = false;
      return false;
    }
    const switching = onRelay(next).finally(() => { isMoving = false; });
    if (!fromInbox) await switching;
    return true;
  }

  /**
   * Starts the link on `next`'s relay from its first message, taking along
   * what the person sent lately. The computer moves this phone's route once
   * it hears it there, so it is told by the relay even with a direct link open.
   */
  async function onRelay(next: PairedComputer): Promise<void> {
    // Finish handling the old batch, then ignore any outstanding cache write for its mailbox.
    await socket.whenIdle();
    if (signal.aborted) return;
    const carried = socket.handOver();
    socket.stop();
    adoptPaths(next);
    quick.landed(paired.relay);
    wholeMs = undefined;
    lastMark = ++marks;
    link.switchRelay(paired.relay);
    handled = 0;
    cache.save();
    socket = new RelaySocket(paired, link, handlers, new Outbox<Outbound>(room), seq => direct.holds(seq));
    socket.start();
    socket.send(carried.durable, true);
    socket.send(carried.other);
    void announce();
    // What streamed on the old relay after the computer left it never arrived.
    historyAsks.resync();
  }

  function ping() {
    historyAsks.pinged(connection() === "live");
    roundTrips.pinged();
    void send({ type: "ping" }).then(seq => roundTrips.sealed(seq));
  }

  async function forget() {
    lifetime.abort();
    roundTrips.reset();
    moveRetry.stop();
    pathSwitch.up();
    direct.stop();
    socket.stop();
    clearInterval(pinger);
    // Before the wipe: a pending save, or the one when the page goes, would write the threads back.
    cache.dispose();
    await forgetComputer(paired, false);
  }

  /** Wait briefly for the computer's acknowledgement before falling back to its relay mailbox. */
  async function removeDirect(envelope: Envelope): Promise<boolean> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await new Promise<boolean>(resolve => {
        directRemoval = { seq: envelope.seq, confirmed: () => resolve(true) };
        timer = setTimeout(() => resolve(false), 1000);
        direct.send([envelope], true);
      });
    } finally {
      clearTimeout(timer);
      directRemoval = undefined;
    }
  }

  /**
   * Sends a prompt (its photos and files first) and shows it at once; `held`, one shown already while its
   * session started, goes under the id its row has.
   */
  async function deliver(sessionId: string, text: string, photos: PhotoDraft[], attached: FileDraft[] = [],
    progress?: (fileId: string, sent: number) => void, held?: string): Promise<void> {
    const promptId = held ?? newId();
    const mediaIds = photos.map(photo => photo.id);
    // One shown already while its session started (`held`) was not queued: the session had no turn yet.
    const isQueued = held ? false : state.addOwnPrompt(sessionId, promptId, text, mediaIds, attached.map(file => file.name), photos);
    // Each part waits in memory until the relay has it; the prompt after them also waits in storage.
    for (const photo of photos) {
      const parts = photoParts(photo.bytes);
      for (const [index, data] of parts.entries()) {
        await send({ type: "media.chunk", sessionId, mediaId: photo.id, index, total: parts.length, data });
      }
    }
    await sendFileParts(send, sessionId, attached, progress, pace);
    const uploads = attached.map(file => ({ fileId: file.id, name: file.name, size: file.size }));
    const seq = await send({ type: "prompt.send", sessionId, promptId, text, ...(mediaIds.length && { mediaIds }), ...(uploads.length && { files: uploads }),
      ...(isQueued && { isQueued: true }) });
    seqPrompts.set(seq, { sessionId, promptId });
  }
  /** A new session's photos and files, sent as parts before its ask, which names them (`session.new`). */
  async function sendStartParts(carried: { photos: PhotoDraft[]; files: FileDraft[] }): Promise<Attached> {
    // Parts are kept by whichever process reads this device's mail, whatever session they name: here, none yet.
    const sessionId = newId();
    for (const photo of carried.photos) {
      const parts = photoParts(photo.bytes);
      for (const [index, data] of parts.entries()) await send({ type: "media.chunk", sessionId, mediaId: photo.id, index, total: parts.length, data });
    }
    await sendFileParts(send, sessionId, carried.files, undefined, pace);
    return {
      ...(carried.photos.length && { mediaIds: carried.photos.map(photo => photo.id) }),
      ...(carried.files.length && { files: carried.files.map(file => ({ fileId: file.id, name: file.name, size: file.size })) }),
    };
  }
  // Prompts written while the computer was starting a session go in order once it is listed.
  state.onAppeared = (sessionId, prompts: HeldPrompt[]) => {
    void prompts.reduce((chain, p) => chain.then(() => deliver(sessionId, p.text, p.photos, p.files, undefined, p.id)), Promise.resolve());
  };

  return {
    // A fresh page is the newest tab: it takes the link back, the direct one included.
    useHere: () => location.reload(),
    connection,
    linkKind,
    directOff,
    slowness,
    linkTimes,
    paths: (): PathView[] => pathsOf(paired).length < 2 ? [] : pathsOf(paired).map(path => ({
      relay: path.relay,
      state: path.relay === paired.relay ? (connection() === "live" ? "inUse" : "down") : answered()[path.relay] === false ? "down" : "standby",
    })),
    revoked,
    computer,
    // Deleted sessions leave every list and renamed ones show their new name (session-actions.ts).
    // Once the computer no longer knows this device, its sessions are an old copy: none runs or waits for it.
    sessions: () => {
      const listed = sessionActions.sessions(state.sessions());
      return connection() === "gone" ? listed.map(asOldCopy) : listed;
    },
    accounts: handOff.accounts,
    canStartOnAccount: handOff.canStart,
    environments: handOff.environments,
    usage,
    waiting: () => (connection() === "gone" ? [] : state.waiting()),
    pairing: () => undefined,
    pair() {},

    unpair: () => unpairing ??= revokeSelf(paired, direct.kind === "direct" ? removeDirect : undefined)
      .then(forget).finally(() => { unpairing = undefined; }),
    /** Saves at once, so switching straight back loads all this client held. */
    close() {
      lifetime.abort();
      moveRetry.stop();
      roundTrips.reset();
      pathSwitch.up();
      direct.stop();
      socket.stop();
      clearInterval(pinger);
      cache.flush();
      cache.dispose();
    },

    projects: newSession.projects,
    loadProjects: newSession.load,
    folders: newSession.folders,
    browseFolders: newSession.browse,
    async openSession(path, name, trust, prompt, account, settings, carried, environment) {
      // A computer that takes them with the ask gets the photos and files first, as parts, and the ask names them: one
      // first message, which Claude Desktop needs to start at all. To an older one the prompt waits, and goes with
      // them once the session is listed (now, if it is).
      const isCarriedWithAsk = newSession.projects().startsWithFiles === true;
      const { withAsk, after } = firstPrompt(prompt, carried, isCarriedWithAsk);
      const attached = isCarriedWithAsk && carried ? await sendStartParts(carried) : {};
      // Only to a computer that offers it: an older one starts the session its own way.
      const where = handOff.environments().some(e => e.id === environment) ? environment : undefined;
      const offered = rowsFor(newSession.projects().settings ?? [], where);
      const choices = startChoices(offered, settings ?? {});
      if (settings?.permissionMode !== undefined && choices.permissionMode !== settings.permissionMode) return { reason: "bad-setting" };
      const result = await newSession.open(path, name?.trim(), trust, withAsk, handOff.canStart() ? account : undefined,
        choices, where, attached);
      if (after && "sessionId" in result) {
        if (state.isOpening(result.sessionId)) state.holdPrompt(result.sessionId, { id: newId(), ...after });
        else void deliver(result.sessionId, after.text, after.photos, after.files);
      }
      return result;
    },
    conversations: () => sessionActions.conversations(newSession.conversations()),
    loadConversations: newSession.loadConversations,
    loadOlderConversations: newSession.loadOlder,
    foundConversations: () => sessionActions.conversations(newSession.found()),
    searchConversations: newSession.search,
    projectFilter: newSession.filter,
    setProjectFilter(filter) {
      keepProjectFilter(room, filter);
      newSession.setFilter(filter);
    },
    /**
     * The prompt shows under the transcript at once, and goes if the computer refused it or never answered.
     * With photos or files it shows as on its way, and goes with them once the session is listed (now, if it is).
     */
    async resumeSession(conversation, trust, prompt, anyway, carried) {
      const { sessionId } = conversation;
      const { withAsk, after } = firstPrompt(prompt, carried);
      const held = after && { id: newId(), ...after };
      if (withAsk) state.addStartingPrompt(sessionId, withAsk);
      if (held) state.holdPrompt(sessionId, held);
      const result = await newSession.resume(conversation, trust, withAsk, anyway);
      if ("reason" in result) {
        if (withAsk) state.dropStartingPrompt(sessionId);
        if (held) state.dropHeld(sessionId, held.id);
      } else if (held && !state.isOpening(sessionId) && state.dropHeld(sessionId, held.id)) {
        // Listed before the answer came, and not handed on with an earlier wake's: it goes now.
        void deliver(sessionId, held.text, held.photos, held.files);
      }
      return result;
    },

    open(sessionId): SessionView {
      const [items] = state.thread(sessionId);
      const [queue] = state.queue(sessionId);
      // Once per run and after time away, even over rows that came live or from the cache, and
      // mid-turn: the transcript also holds what came before them, and says whether there is more.
      const close = historyAsks.open(sessionId);
      cache.touch(sessionId);
      return {
        opening: state.opening(sessionId)[0],
        items,
        queue,
        removed: state.removed(sessionId)[0],
        decision: () => (connection() === "gone" ? undefined : state.waiting().find(d => d.sessionId === sessionId)),
        tasks: state.tasks(sessionId)[0],
        agents: state.agents(sessionId)[0],
        background: state.background(sessionId)[0],
        history: state.history(sessionId)[0],
        loadEarlier() {
          const asked = state.askEarlier(sessionId);
          if (!asked) return;
          // Asked again while the longer page has not started to come; a page that comes twice replaces itself, row by row id.
          const isWaiting = () => state.waitingForEarlier(sessionId, asked.ask);
          const ask = asked.before !== undefined ? { before: asked.before } : { last: asked.depth };
          askPatiently(() => void send({ type: "history.get", sessionId, ...ask }), isWaiting,
            () => state.earlierGaveUp(sessionId, asked.ask));
        },
        close,
      };
    },

    async sendPrompt(sessionId, text, photos = [], attached = [], progress) {
      if (state.isOpening(sessionId)) return state.holdPrompt(sessionId, { id: newId(), text, photos, files: attached });
      await deliver(sessionId, text, photos, attached, progress);
    },
    async cancelQueued(sessionId, promptId) {
      // Kept on this phone while its session starts, it never goes.
      if (state.dropHeld(sessionId, promptId)) return;
      // Offered only once the computer said it holds it: the bubble stays until the computer says it took it back
      // ("Message removed"), or that Claude Code has it after all, so no removal shows that did not happen.
      state.markRemoving(sessionId, promptId);
      await send({ type: "prompt.cancel", sessionId, promptId });
    },
    async sendQueuedNow(sessionId, promptId) {
        // The computer stops the current turn so this message goes next.
      state.markNow(sessionId, promptId);
      await send({ type: "prompt.now", sessionId, promptId });
    },
    async stopTurn(sessionId) {
      // Named, so a stop that arrives after that turn ended leaves the next one (a queued prompt's) alone.
      const turnId = state.shownTurn(sessionId);
      await send({ type: "turn.stop", sessionId, ...(turnId && { turnId }) });
    },
    markSeen(sessionId, activeAt) {
      if ((seenSent.get(sessionId) ?? 0) >= activeAt) return;
      seenSent.set(sessionId, activeAt);
      // Not sent (no link yet): asked again the next time the thread shows newer activity.
      void send({ type: "session.seen", sessionId, seenAt: activeAt }).catch(() => seenSent.delete(sessionId));
    },
    async answer(sessionId, answer) {
      const { decisionId } = answer;
      if (answering.has(decisionId) || !state.waiting().some(d => d.id === decisionId && d.sessionId === sessionId)) return;
      answering.add(decisionId);
      try {
        await send({
          type: "decision.answer", sessionId, decisionId, choiceIds: answer.choiceIds,
          ...(answer.text && { text: answer.text }),
          ...(answer.answers && { answers: answer.answers }),
        });
        state.resolveDecision(sessionId, decisionId);
        closeSettledNotices();
      } finally {
        answering.delete(decisionId);
      }
    },

    commands: controls.commands,
    knownCommands: controls.knownCommands,
    settings: controls.settingsOf,
    /** Shown at once like a prompt; a refusal comes back as prompt.failed. */
    async runCommand(sessionId, name, args) {
      const promptId = newId();
      const trimmed = args?.trim();
      state.addOwnPrompt(sessionId, promptId, `/${name}${trimmed ? ` ${trimmed}` : ""}`);
      await send({ type: "command.run", sessionId, name, ...(trimmed && { args: trimmed }), promptId });
    },
    setConfig: controls.setSetting,
    stepDetail: controls.stepDetail,
    agent: agents.open,
    refreshAgent: agents.refresh,
    backgroundOutput: backgroundTasks.output,
    stopBackground: backgroundTasks.stop,
    image: media.image,
    listFiles: files.list,
    searchFiles: files.search,
    fileDownload: files.download,
    changedFiles: files.changed,
    async chooseChromeProfile() {},
    pushKey,
    async sendPush(target, kinds) {
      await send(target ? { type: "push.subscribe", ...target, kinds: [...kinds] } : { type: "push.unsubscribe" });
    },
    loadAccounts: handOff.loadAccounts,
    /**
     * A healthy link is kept and only asked again; a quiet one proves itself
     * with the ping, and one down dials now and asks once up (relay-socket.ts).
     * Resolves at the computer's answer, the session list.
     */
    refresh() {
      const answered = new Promise<void>(resolve => refreshes.push(resolve));
      socket.refresh(ping);
      historyAsks.resync();
      return answered;
    },
    catchUp(quietMs) {
      if (connection() !== "live" || Date.now() - activeAt < quietMs) return;
      ping();
      historyAsks.resync();
    },
    handOff: handOff.handOff,
    pins: sessionActions.pins,
    setPinned: sessionActions.setPinned,
    canChangeSessions: sessionActions.canChange,
    changeSession: sessionActions.change,
    canArchiveSessions: sessionActions.canArchive,
    archivedSessions: sessionActions.archived,
    loadArchived: sessionActions.loadArchived,
    phones: phones.phones,
    loadPhones: phones.load,
    removePhone: phones.remove,
    afarUpdate: afarUpdate.offer,
    afarUpdating: afarUpdate.progress,
    updateAfar: afarUpdate.update,
    voice: voice.offer,
    voiceSetup: voice.setup,
    turnOnVoice: voice.turnOn,
    hearRecording: voice.hear,
  };
}
