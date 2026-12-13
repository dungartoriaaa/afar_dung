import { b64urlDecode } from './encoding.js';
import { AfarError, requireValid } from './errors.js';
import { isRelayAddress } from './private-http.js';

type Fields = Record<string, unknown>;

function record(value: unknown): Fields {
  requireValid(value !== null && typeof value === 'object' && !Array.isArray(value));
  return value as Fields;
}

function text(value: unknown): string {
  requireValid(typeof value === 'string');
  return value;
}

function id(value: unknown): string {
  requireValid(typeof value === 'string' && value.length > 0);
  return value;
}

function count(value: unknown): number {
  requireValid(typeof value === 'number' && Number.isSafeInteger(value) && value >= 0);
  return value;
}

function flag(value: unknown): boolean {
  requireValid(typeof value === 'boolean');
  return value;
}

/** Canonical unpadded base64url bytes: a public key or an auth secret. */
function key(value: unknown): string {
  const encoded = id(value);
  b64urlDecode(encoded);
  return encoded;
}

function httpsUrl(value: unknown): string {
  const url = id(value);
  // A pattern, not URL: the mod's runtime has no web APIs beyond what Claude Code gives it.
  requireValid(/^https:\/\/[^\s/?#@]+(?:[/?#]\S*)?$/.test(url) && url.length <= 2048);
  return url;
}

/** A relay's address: https, or plain http on a private network (private-http.ts). The phone checks it can reach it. */
function relayUrl(value: unknown): string {
  const url = id(value);
  if (url.startsWith('https:')) return httpsUrl(url);
  requireValid(/^http:\/\/[^\s/?#@]+(?:\/\S*)?$/.test(url) && isRelayAddress(url) && url.length <= 2048);
  return url;
}

/** The most project folders one ask for conversations narrows to. */
export const PATHS_MOST = 64;

function list<T>(value: unknown, read: (entry: unknown) => T): T[] {
  requireValid(Array.isArray(value));
  return Array.from(value, read);
}

function session(value: unknown) {
  const s = record(value);
  return {
    sessionId: id(s.sessionId), title: text(s.title), status: id(s.status),
    ...(s.folder !== undefined && { folder: text(s.folder) }),
    // Where it runs: `desktop` (Claude Desktop), `cli` (a terminal), `vscode` (the VS Code extension), `background`
    // (started by Afar with no window). A phone shows any other word as `cli`.
    ...(s.surface !== undefined && { surface: id(s.surface) }),
    ...(s.lastReply !== undefined && { lastReply: text(s.lastReply) }),
    ...(s.changes !== undefined && { changes: changeTotals(s.changes) }),
    ...(s.limitStop !== undefined && { limitStop: limitStop(s.limitStop) }),
    // Its Claude Code (before 2.1.335) runs a queued message when the turn ends, not after the step under way.
    ...(s.waitsForTurn !== undefined && { waitsForTurn: flag(s.waitsForTurn) }),
    // The Claude Code profile it runs under, by its `accountId` in `accounts.list`.
    ...(s.account !== undefined && { account: id(s.account) }),
    // The email of the Claude account it runs on, as Claude Code recorded it; absent where the computer cannot tell
    // (a Claude Desktop session, signed in by Desktop itself, unless its engine says).
    ...(s.email !== undefined && { email: text(s.email) }),
    // The Chrome profile its browser tools use, once the person picked one.
    ...(s.chrome !== undefined && { chrome: chromeLink(s.chrome) }),
    // Claude Code's Remote Control also shows it on the person's Claude account, as far as the computer can tell.
    ...(s.alsoVisible !== undefined && { alsoVisible: flag(s.alsoVisible) }),
    // The computer shows this session's project folder (`files.get`, `file.get`) and saves any file a prompt carries.
    ...(s.hasFiles !== undefined && { hasFiles: flag(s.hasFiles) }),
    // How many of its subagents are working now, in the background too after the turn that launched them.
    ...(s.agents !== undefined && { agents: count(s.agents) }),
    // How many commands it left running in the background (a Bash `run_in_background`, a Monitor) still run.
    ...(s.background !== undefined && { background: count(s.background) }),
    // Claude Code is compacting the main conversation now (`/compact`, or at its threshold); absent once it is done.
    ...(s.compacting !== undefined && { compacting: flag(s.compacting) }),
    // The thread's revision when this was sent: the `rev` of the newest thread message its mirror sent (revision()).
    ...(s.rev !== undefined && { rev: count(s.rev) }),
    // When the conversation last had real activity, by the computer's clock (epoch ms): its newest prompt or answer in
    // the transcript, or its live turn's start or end. Never a restart, a resync or the summary's own sending.
    ...(s.activeAt !== undefined && { activeAt: count(s.activeAt) }),
    // The newest `activeAt` a device opened the session at (`session.seen`): only activity after it is unread, on every device.
    ...(s.seenAt !== undefined && { seenAt: count(s.seenAt) }),
  };
}

/**
 * A thread message's revision: one more than the one its session's mirror sent
 * before it, counted from the mirror's start time in ms, so a mirror that
 * starts again counts on above the last. A phone that sees one skipped (a row
 * lost on the way, or not sent while it looked closed) reads the thread again.
 */
function revision(m: Fields) {
  return m.rev !== undefined ? { rev: count(m.rev) } : {};
}

/** A session's Chrome profile, by the name Chrome shows, and whether its helper answers now. */
function chromeLink(value: unknown) {
  const c = record(value);
  return { profile: id(c.profile), isConnected: flag(c.isConnected) };
}

/** The full plan window the session's last turn stopped on, and when it resets (epoch ms). */
function limitStop(value: unknown) {
  const l = record(value);
  return { kind: id(l.kind), resetsAt: count(l.resetsAt) };
}

/** What the session's last turn changed in all, for the session list's "+42 −7". */
function changeTotals(value: unknown) {
  const c = record(value);
  return { files: count(c.files), added: count(c.added), removed: count(c.removed) };
}

/** A released Afar newer than the one the computer runs: both as plugin.json versions, short and plain. */
function afarUpdate(value: unknown) {
  const u = record(value);
  return { running: version(u.running), latest: version(u.latest) };
}

function version(value: unknown): string {
  const v = id(value);
  requireValid(/^[0-9A-Za-z.+-]{1,32}$/.test(v));
  return v;
}

/** Turning speech into text on the computer itself: `isOn` once its model is there, else `download`, the bytes turning it on fetches once. */
function voiceOffer(value: unknown) {
  const v = record(value);
  return { isOn: flag(v.isOn), ...(v.download !== undefined && { download: count(v.download) }) };
}

/** One piece of a recording: sent before its ask in `file.chunk` parts under `fileId`. */
function recordedPiece(value: unknown) {
  const p = record(value);
  return { fileId: id(p.fileId), size: count(p.size) };
}

function task(value: unknown) {
  const t = record(value);
  return { taskId: id(t.taskId), text: text(t.text), status: id(t.status) };
}

/** What a finished edit changed in one file, for the turn's Changes card. */
function change(value: unknown) {
  const c = record(value);
  return { file: text(c.file), added: count(c.added), removed: count(c.removed) };
}

/**
 * One subagent the main conversation launched, for the phone's list of the session's agents. `stepId` is its
 * Agent row; `status` is `running`, `done`, `failed` or `stopped`; `line` what it does now (`Read src/a.ts`);
 * `uses` its tool calls so far; `totals` the line Claude Code closes its row with; times in epoch ms.
 */
function agentEntry(value: unknown) {
  const a = record(value);
  return {
    agentId: id(a.agentId), stepId: id(a.stepId), description: text(a.description), status: id(a.status),
    startedAt: count(a.startedAt), uses: count(a.uses),
    ...(a.subagentType !== undefined && { subagentType: text(a.subagentType) }),
    ...(a.line !== undefined && { line: text(a.line) }),
    ...(a.isBackground !== undefined && { isBackground: flag(a.isBackground) }),
    ...(a.endedAt !== undefined && { endedAt: count(a.endedAt) }),
    ...(a.totals !== undefined && { totals: text(a.totals) }),
  };
}

/**
 * A command the main conversation left running in the background, in the same list: `kind` is `command` or
 * `monitor`, `label` its description (else its command's first line), `status` as an agent's; times in epoch ms.
 */
function backgroundEntry(value: unknown) {
  const b = record(value);
  return {
    taskId: id(b.taskId), label: text(b.label), kind: id(b.kind), status: id(b.status), startedAt: count(b.startedAt),
    ...(b.endedAt !== undefined && { endedAt: count(b.endedAt) }),
  };
}

/**
 * One tool call of a subagent, as a step row reads it; `agentId` on an Agent call names the agent it started.
 * `seq`: its place among the agent's steps and blocks (`agent.detail` `blocks`), counted as each first came.
 * `command`: a command's own line (head), where `text` reads as its description.
 */
function agentStep(value: unknown) {
  const s = record(value);
  return {
    stepId: id(s.stepId), status: id(s.status), text: text(s.text),
    ...(s.tool !== undefined && { tool: id(s.tool) }),
    ...(s.detail !== undefined && { detail: text(s.detail) }),
    ...(s.change !== undefined && { change: change(s.change) }),
    ...(s.agentId !== undefined && { agentId: id(s.agentId) }),
    ...(s.seq !== undefined && { seq: count(s.seq) }),
    ...(s.command !== undefined && { command: text(s.command) }),
  };
}

/**
 * What a subagent said between its steps, in order by `seq` with them: `kind` `text` (its words, markdown),
 * `thinking`, or `message` (sent to it while it worked; `from` `main` for the main conversation, `peer` for
 * another agent; `at` when it came, epoch ms, where known). `isCut`: only the head came; `step.get` with the
 * block's id and the agent's id brings the whole. A phone draws a kind it does not know as nothing.
 */
function agentBlock(value: unknown) {
  const b = record(value);
  return {
    blockId: id(b.blockId), kind: id(b.kind), text: text(b.text), seq: count(b.seq),
    ...(b.at !== undefined && { at: count(b.at) }),
    ...(b.from !== undefined && { from: id(b.from) }),
    ...(b.isCut !== undefined && { isCut: flag(b.isCut) }),
  };
}

/**
 * Files Claude sent the person (Claude Desktop's SendUserFile tool), on its finished row: the words it sent them with,
 * and each file by the path `file.get` takes for it (absolute), its name, and its size where the computer read one.
 */
function sentFiles(value: unknown) {
  const s = record(value);
  return { files: list(s.files, sentFile), ...(s.caption !== undefined && { caption: text(s.caption) }) };
}

function sentFile(value: unknown) {
  const f = record(value);
  return { path: id(f.path), name: id(f.name), ...(f.size !== undefined && { size: count(f.size) }) };
}

/** An edit a subagent made, under the Agent row that launched it: its own `stepId` opens its diff. */
function edit(value: unknown) {
  const e = record(value);
  return { stepId: id(e.stepId), ...change(e) };
}

/**
 * `asksForText`: an optional sentence may go with it. `isLasting`: it writes a rule into Claude Code's settings
 * that outlives the session (the phone asks for a hold before it).
 */
function choice(value: unknown) {
  const c = record(value);
  return {
    choiceId: id(c.choiceId), label: text(c.label),
    ...(c.asksForText !== undefined && { asksForText: flag(c.asksForText) }),
    ...(c.isLasting !== undefined && { isLasting: flag(c.isLasting) }),
  };
}

/** One line of an edit's diff: `kind` is add, del, ctx or gap (lines left out between hunks). */
function diffLine(value: unknown) {
  const l = record(value);
  return { kind: id(l.kind), text: text(l.text), ...(l.line !== undefined && { line: count(l.line) }) };
}

function diff(value: unknown) {
  const d = record(value);
  return {
    file: text(d.file), added: count(d.added), removed: count(d.removed), lines: list(d.lines, diffLine),
    ...(d.isNew !== undefined && { isNew: flag(d.isNew) }),
    ...(d.truncated !== undefined && { truncated: flag(d.truncated) }),
    // A file written whole over one the computer could not compare it with: `too-large` or `unreadable`.
    ...(d.unknownBefore !== undefined && { unknownBefore: id(d.unknownBefore) }),
  };
}

function questionOption(value: unknown) {
  const o = record(value);
  return { label: text(o.label), ...(o.description !== undefined && { description: text(o.description) }),
    ...(o.preview !== undefined && { preview: text(o.preview) }) };
}

function question(value: unknown) {
  const q = record(value);
  return {
    header: text(q.header), question: text(q.question), multiSelect: flag(q.multiSelect),
    options: list(q.options, questionOption), ...(q.acceptsNotes !== undefined && { acceptsNotes: flag(q.acceptsNotes) }),
  };
}

/** The phone's answer to one question, in the order asked: picked labels and any typed answer. */
function questionAnswer(value: unknown) {
  const a = record(value);
  return { labels: list(a.labels, text), ...(a.text !== undefined && { text: text(a.text) }),
    ...(a.notes !== undefined && { notes: text(a.notes) }) };
}

function command(value: unknown) {
  const c = record(value);
  return { name: id(c.name), description: text(c.description), source: id(c.source) };
}

/**
 * One value of a settings row in the computer's order; `disabled` names why the
 * phone may not pick it, `confirm` who confirms it once picked (`computer`: a
 * person at the computer, as Claude Desktop asks before a mode that does more).
 */
function configChoice(value: unknown) {
  const c = record(value);
  return {
    value: id(c.value),
    ...(c.disabled !== undefined && { disabled: id(c.disabled) }),
    ...(c.confirm !== undefined && { confirm: id(c.confirm) }),
    // The model id the choice runs on as Claude Code reported it here (`claude-opus-5-5`); for `default`, the one it
    // resolves to. Absent where the computer has not seen it: the phone then names the choice by its value.
    ...(c.model !== undefined && { model: id(c.model) }),
    // `more`: Claude Code's own menu lists it under "More models" (a variant such as `opus[1m]` or `opusplan`).
    ...(c.group !== undefined && { group: id(c.group) }),
    // The computer's own menu marks it so, as Claude Desktop's "Auto (Recommended)".
    ...(c.recommended !== undefined && { recommended: flag(c.recommended) }),
  };
}

/**
 * `options` are the values a phone may pick, all an older phone reads.
 * `choices`, where sent, list every value in order, greyed ones included.
 * `pending`: the value a phone asked for that waits on the computer's confirmation.
 * `environment`: a new session's row for one place it may start (`terminal`, `desktop`), where they differ; a phone
 * that reads none takes the first row of a key.
 */
function configRow(value: unknown) {
  const r = record(value);
  return {
    key: id(r.key), label: text(r.label), kind: id(r.kind), value: configValue(r.value),
    ...(r.options !== undefined && { options: list(r.options, id) }),
    ...(r.choices !== undefined && { choices: list(r.choices, configChoice) }),
    ...(r.pending !== undefined && { pending: id(r.pending) }),
    ...(r.environment !== undefined && { environment: id(r.environment) }),
  };
}

/** One rate-limit window: `five_hour`, `seven_day` or a gateway's `spend_limit`, in whole percent. */
function limit(value: unknown) {
  const l = record(value);
  return {
    kind: id(l.kind), percentUsed: count(l.percentUsed),
    ...(l.resetsAt !== undefined && { resetsAt: count(l.resetsAt) }),
  };
}

/** The session's context window and plan limits, as the computer's status line counts them. */
function sessionUsage(value: unknown) {
  const u = record(value);
  return {
    ...(u.contextTokens !== undefined && { contextTokens: count(u.contextTokens) }),
    ...(u.contextWindow !== undefined && { contextWindow: count(u.contextWindow) }),
    ...(u.contextPercent !== undefined && { contextPercent: count(u.contextPercent) }),
    limits: list(u.limits, limit),
  };
}

/**
 * A folder the phone may open a new session in: a project Claude Code has run
 * in on this computer, or a folder that holds them. `path` names it to the
 * computer; `folder` is how the session list shows it. `canOpen` on the home
 * folder: a session may start or continue there from the phone, with no window
 * (Claude Code asks about the home folder at every start, so the phone asks).
 */
function project(value: unknown) {
  const p = record(value);
  return {
    path: id(p.path), folder: text(p.folder), name: text(p.name),
    ...(p.usedAt !== undefined && { usedAt: count(p.usedAt) }),
    ...(p.isTrusted !== undefined && { isTrusted: flag(p.isTrusted) }),
    ...(p.canOpen !== undefined && { canOpen: flag(p.canOpen) }),
    // How many conversations Claude Code keeps for it, for the phone's project filter.
    ...(p.sessions !== undefined && { sessions: count(p.sessions) }),
  };
}

/** The project folders a phone's lists are narrowed to, by the paths the computer named them by. */
function projectPaths(value: unknown): string[] {
  const paths = list(value, id);
  requireValid(paths.length > 0 && paths.length <= PATHS_MOST);
  return paths;
}

/**
 * A Claude Code conversation on the computer: what it is called (its title or
 * first prompt, empty when unread), the folder it ran in as the session list
 * shows one, and when it was last written. `path` is the computer's own path of
 * that folder, for grouping and new sessions; `isOpen` is set while a live Afar
 * session has it, `isActive` while a Claude Code without Afar may run it (no
 * Afar session holds it, and it was written in the last few minutes).
 * `isDesktop` marks one Claude Desktop ran, which the computer wakes in
 * Desktop with no question asked. The phone resumes it by `sessionId` alone;
 * the computer finds its folder again.
 */
function conversation(value: unknown) {
  const c = record(value);
  return {
    sessionId: id(c.sessionId), title: text(c.title), folder: text(c.folder), usedAt: count(c.usedAt),
    ...(c.path !== undefined && { path: id(c.path) }),
    ...(c.isTrusted !== undefined && { isTrusted: flag(c.isTrusted) }),
    ...(c.isOpen !== undefined && { isOpen: flag(c.isOpen) }),
    ...(c.isActive !== undefined && { isActive: flag(c.isActive) }),
    ...(c.isDesktop !== undefined && { isDesktop: flag(c.isDesktop) }),
  };
}

/** An archived Claude Desktop session (`archived.list`). */
function archivedSession(value: unknown) {
  const a = record(value);
  return {
    sessionId: id(a.sessionId), title: text(a.title),
    ...(a.path !== undefined && { path: id(a.path) }),
    ...(a.activeAt !== undefined && { activeAt: count(a.activeAt) }),
  };
}

/** A folder inside the one listed: its name, and the path that names it to the computer. */
function subFolder(value: unknown) {
  const f = record(value);
  return { name: id(f.name), path: id(f.path) };
}

/**
 * A Claude Code profile on the computer: the label the person gave it, and the
 * email and organization Claude Code recorded at its sign-in. `isOrganization`
 * marks a Team, Enterprise or Console organization, which a conversation is
 * moved or copied out of only after the person confirms. `isPreferred`: new sessions from a phone start under it
 * until the person picks another, as set in the computer's dashboard (New sessions use).
 */
function account(value: unknown) {
  const a = record(value);
  return {
    accountId: id(a.accountId), label: text(a.label),
    ...(a.email !== undefined && { email: text(a.email) }),
    ...(a.organization !== undefined && { organization: text(a.organization) }),
    ...(a.isOrganization !== undefined && { isOrganization: flag(a.isOrganization) }),
    ...(a.isDefault !== undefined && { isDefault: flag(a.isDefault) }),
    ...(a.isPreferred !== undefined && { isPreferred: flag(a.isPreferred) }),
  };
}

/**
 * A way a new session can start on the computer: `desktop` (Claude Desktop, under its own sign-in), `terminal` (the
 * Claude Code CLI, under any account of `accounts.list`) or `vscode` (listed so the phone can say why not). `canStart`:
 * a session of it is live to start one now; else `reason` says why not (`no-desktop`, `no-cli`, `vscode`).
 * `isDefault`: the one to preselect, the one last started from a phone on this computer.
 */
function environment(value: unknown) {
  const e = record(value);
  return {
    id: id(e.id), canStart: flag(e.canStart),
    ...(e.reason !== undefined && { reason: id(e.reason) }),
    ...(e.isDefault !== undefined && { isDefault: flag(e.isDefault) }),
  };
}

/**
 * A phone paired with the computer: the name it was paired under, when, and when it last opened Afar (epoch ms);
 * `byLink` when it was paired by opening a pairing link, with no code typed on the computer.
 */
function pairedPhone(value: unknown) {
  const p = record(value);
  return {
    deviceId: id(p.deviceId), label: text(p.label), addedAt: count(p.addedAt),
    ...(p.lastSeen !== undefined && { lastSeen: count(p.lastSeen) }),
    ...(p.byLink === true && { byLink: true as const }),
  };
}

/**
 * One name in the session's project folder: `path` is relative to that folder,
 * `/`-separated. `isChanged`: Claude changed this file in the session, or a
 * file inside this folder. `isHidden`: shown only with `showHidden` (`.git`,
 * `node_modules`).
 */
function fileEntry(value: unknown) {
  const e = record(value);
  return {
    name: id(e.name), path: id(e.path), kind: id(e.kind),
    ...(e.size !== undefined && { size: count(e.size) }),
    ...(e.mtimeMs !== undefined && { mtimeMs: count(e.mtimeMs) }),
    ...(e.isChanged !== undefined && { isChanged: flag(e.isChanged) }),
    ...(e.isHidden !== undefined && { isHidden: flag(e.isHidden) }),
  };
}

/** A file a prompt carries: sent before it in `file.chunk` parts under `fileId`, saved under `name`. */
function upload(value: unknown) {
  const u = record(value);
  return { fileId: id(u.fileId), name: id(u.name), size: count(u.size) };
}

/** A part of a file or photo: base64url bytes, `index` of `total`. */
function part(m: Fields) {
  const index = count(m.index);
  const total = count(m.total);
  requireValid(index < total);
  const data = text(m.data);
  b64urlDecode(data);
  return { index, total, data };
}

/** A session description for the direct link, as the browser or the helper wrote it. */
function sdp(value: unknown): string {
  const description = text(value);
  requireValid(description.startsWith('v=0') && description.length <= 32 * 1024);
  return description;
}

/** One trickled ICE candidate line, `candidate:...` as `RTCIceCandidate.candidate` gives it. */
function iceCandidate(value: unknown): string {
  const line = text(value);
  requireValid(line.startsWith('candidate:') && line.length <= 1024 && !/[\r\n]/.test(line));
  return line;
}

function configValue(value: unknown): string | number | boolean {
  requireValid(typeof value === 'string' || typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value)));
  return value;
}

// Each reader constructs the public variant and projects away extension fields.
function variant<T extends string, F>(type: T, fields: (m: Fields) => F) {
  return (m: Fields) => ({ v: 1 as const, type, ...fields(m) });
}

const scope = (m: Fields) => ({ sessionId: id(m.sessionId) });
const decision = (m: Fields) => ({ ...scope(m), decisionId: id(m.decisionId) });

const readers = {
  // `canManage`: the computer renames and deletes sessions from a device (`session.change`); an older one sends none.
  // `canArchive`: it also archives and restores Claude Desktop sessions and lists the archived ones (`archived.get`).
  // `update`: a newer Afar is released and this computer updates itself in one step when a device asks (`afar.update`);
  // `running` is the Afar it runs now, `latest` the newest released. Absent when it is up to date, or installed another way.
  // `voice`: this computer can turn a recording into text (`voice.send`), or be made ready to (`voice.on`). Absent where it cannot.
  'session.list': variant('session.list', m => ({
    sessions: list(m.sessions, session), ...(m.canManage !== undefined && { canManage: flag(m.canManage) }),
    ...(m.canArchive !== undefined && { canArchive: flag(m.canArchive) }),
    ...(m.update !== undefined && { update: afarUpdate(m.update) }),
    ...(m.voice !== undefined && { voice: voiceOffer(m.voice) }),
  })),
  'session.update': variant('session.update', m => ({ session: session(m.session) })),
  // `isCommand`: the text is a slash command as typed (`/review src`), drawn in the command's face.
  'turn.start': variant('turn.start', m => ({
    ...scope(m), turnId: id(m.turnId), text: text(m.text), from: id(m.from),
    ...(m.isCommand !== undefined && { isCommand: flag(m.isCommand) }), ...revision(m),
  })),
  'turn.delta': variant('turn.delta', m => ({
    ...scope(m), rowId: id(m.rowId), text: text(m.text), ...(m.kind !== undefined && { kind: id(m.kind) }), ...revision(m),
  })),
  // A line of the thread that is neither a prompt nor Claude's words, as Claude Code's own transcript shows it.
  // `kind`: `interrupted`, `command` (a slash command run on the computer, `text` as typed), `output` (a command's
  // local output), `message` (from another session or agent; `from` names it), `notice` (a plugin's line; `from`
  // names the plugin) or `compacted`. A phone draws a kind it does not know as nothing.
  // `agent`: a background subagent ended (`text` its description, `status` `done`, `failed` or `stopped`, `detail`
  // its totals, `agentId` opens it).
  // `error`: an API error ended the turn (`detail` its kind as Claude Code names it, `text` the engine's details, empty
  // until they come); `refusal`: the model refused it (`text` the API's explanation, `detail` its category).
  'turn.note': variant('turn.note', m => ({
    ...scope(m), rowId: id(m.rowId), kind: id(m.kind), text: text(m.text),
    ...(m.from !== undefined && { from: text(m.from) }),
    ...(m.detail !== undefined && { detail: text(m.detail) }),
    ...(m.status !== undefined && { status: id(m.status) }),
    ...(m.agentId !== undefined && { agentId: id(m.agentId) }), ...revision(m),
  })),
  'step.update': variant('step.update', m => ({
    ...scope(m), stepId: id(m.stepId), status: id(m.status), text: text(m.text),
    ...(m.tool !== undefined && { tool: id(m.tool) }),
    ...(m.detail !== undefined && { detail: text(m.detail) }),
    ...(m.change !== undefined && { change: change(m.change) }),
    ...(m.edits !== undefined && { edits: list(m.edits, edit) }),
    // On an Agent row: the subagent it started, which `agent.get` opens.
    ...(m.agentId !== undefined && { agentId: id(m.agentId) }),
    // On a finished SendUserFile row: the files it sent, drawn as a card an older phone shows as the row alone.
    ...(m.sent !== undefined && { sent: sentFiles(m.sent) }), ...revision(m),
  })),
  'tasks.update': variant('tasks.update', m => ({ ...scope(m), tasks: list(m.tasks, task), ...revision(m) })),
  // The session's subagents the main conversation launched, running and lately ended, sent whole at each change,
  // and the commands it left running in the background (none when left out).
  'agents.update': variant('agents.update', m => ({
    ...scope(m), agents: list(m.agents, agentEntry),
    ...(m.background !== undefined && { background: list(m.background, backgroundEntry) }),
  })),
  // The phone opens a subagent. `since`: the `rev` of the answer it holds, so only what changed comes back.
  // `isFull`: the longer prompt, text and report, up to what the computer keeps.
  'agent.get': variant('agent.get', m => ({
    ...scope(m), agentId: id(m.agentId),
    ...(m.since !== undefined && { since: count(m.since) }),
    ...(m.isFull !== undefined && { isFull: flag(m.isFull) }),
  })),
  // A subagent as the computer holds it: `steps` changed after `since` (the newest ones, at most 200), the
  // words it streams now (`text`), its final `report`, each sent only when changed and cut where `cut` names it
  // (`prompt`, `text`, `report`). `status` is `unknown` for an agent the computer cannot find. `blocks`: what it said,
  // thought and was sent between its steps (agentBlock), those changed after `since`; left out by an older computer.
  'agent.detail': variant('agent.detail', m => ({
    ...scope(m), agentId: id(m.agentId), rev: count(m.rev), status: id(m.status), steps: list(m.steps, agentStep),
    ...(m.description !== undefined && { description: text(m.description) }),
    ...(m.subagentType !== undefined && { subagentType: text(m.subagentType) }),
    ...(m.model !== undefined && { model: text(m.model) }),
    ...(m.prompt !== undefined && { prompt: text(m.prompt) }),
    ...(m.text !== undefined && { text: text(m.text) }),
    ...(m.report !== undefined && { report: text(m.report) }),
    ...(m.totals !== undefined && { totals: text(m.totals) }),
    ...(m.startedAt !== undefined && { startedAt: count(m.startedAt) }),
    ...(m.endedAt !== undefined && { endedAt: count(m.endedAt) }),
    ...(m.cut !== undefined && { cut: list(m.cut, id) }),
    ...(m.blocks !== undefined && { blocks: list(m.blocks, agentBlock) }),
  })),
  // The phone opens a command the session left running in the background: the end of its output as the computer
  // reads it now. `isCut`: older output was left out; `reason` with no text: `unknown` task, `no-file` (the engine named
  // no output file for it) or `unreadable`.
  'background.get': variant('background.get', m => ({ ...scope(m), taskId: id(m.taskId) })),
  'background.output': variant('background.output', m => ({
    ...scope(m), taskId: id(m.taskId), text: text(m.text),
    ...(m.isCut !== undefined && { isCut: flag(m.isCut) }),
    ...(m.reason !== undefined && { reason: id(m.reason) }),
  })),
  // The phone stops one, as TaskStop would; the answer to it: `stopped`, `ended` (it had ended already), `refused` (a
  // permission rule denies TaskStop here, `reason` the engine's words) or `failed`.
  'background.stop': variant('background.stop', m => ({ ...scope(m), taskId: id(m.taskId) })),
  'background.stopped': variant('background.stopped', m => ({
    ...scope(m), taskId: id(m.taskId), result: id(m.result),
    ...(m.reason !== undefined && { reason: text(m.reason) }),
  })),
  'media.chunk': variant('media.chunk', m => ({ ...scope(m), mediaId: id(m.mediaId), ...part(m) })),
  // An image the session holds (a tool's result, a pasted one), under the row it belongs to; its bytes come on `media.get`.
  'media.ref': variant('media.ref', m => ({
    ...scope(m), rowId: id(m.rowId), mediaId: id(m.mediaId), mediaType: id(m.mediaType), size: count(m.size),
    ...(m.width !== undefined && { width: count(m.width) }),
    ...(m.height !== undefined && { height: count(m.height) }), ...revision(m),
  })),
  // The phone asks for one announced image; the computer answers in `media.chunk` parts or `media.refused`.
  'media.get': variant('media.get', m => ({ ...scope(m), mediaId: id(m.mediaId) })),
  // `reason`: `too-large`, or `unknown` for an id the session does not hold.
  'media.refused': variant('media.refused', m => ({ ...scope(m), mediaId: id(m.mediaId), reason: id(m.reason) })),
  // The session's project folder (docs/phone-app.md), asked only of a session that says `hasFiles`. `path`: a
  // folder in it, relative and `/`-separated, the folder itself when absent; with `query`, files and folders
  // anywhere in it whose name holds `query`. Answered by `files.list` with the same `requestId`.
  'files.get': variant('files.get', m => ({
    ...scope(m), requestId: id(m.requestId),
    ...(m.path !== undefined && { path: text(m.path) }),
    ...(m.query !== undefined && { query: text(m.query) }),
    ...(m.showHidden !== undefined && { showHidden: flag(m.showHidden) }),
  })),
  // `changed`: files Claude changed in the session, as paths in the folder. `truncated`: more were there than sent.
  // `isHome`: the folder is the home folder, where dot folders show only with `showHidden`.
  // `reason` says why nothing was listed (`outside`, `denied`, `missing`, `unreadable`), with an empty list.
  'files.list': variant('files.list', m => ({
    ...scope(m), requestId: id(m.requestId), path: text(m.path), entries: list(m.entries, fileEntry),
    ...(m.query !== undefined && { query: text(m.query) }),
    ...(m.changed !== undefined && { changed: list(m.changed, id) }),
    ...(m.isHome !== undefined && { isHome: flag(m.isHome) }),
    ...(m.truncated !== undefined && { truncated: flag(m.truncated) }),
    ...(m.reason !== undefined && { reason: id(m.reason) }),
  })),
  // One file of the project folder, by its path there, or one the session sent (`sent` on a step) by the absolute path
  // the step names: answered in `file.chunk` parts under `fileId`, or `file.refused`.
  'file.get': variant('file.get', m => ({ ...scope(m), fileId: id(m.fileId), path: id(m.path) })),
  // A part of a file: the phone's upload before the prompt that names it, or the computer's answer to `file.get`.
  // An empty file is one empty part.
  'file.chunk': variant('file.chunk', m => ({ ...scope(m), fileId: id(m.fileId), ...part(m) })),
  // `reason`: `too-large`, `denied` (Claude Code's rules refuse Read), `asks` (they would ask first), `outside`, `missing`, `unreadable`, `changed` (it changed while being read) or `busy` (two files already on their way to this device, or a busy relay).
  'file.refused': variant('file.refused', m => ({ ...scope(m), fileId: id(m.fileId), reason: id(m.reason) })),
  'decision.request': variant('decision.request', m => ({
    ...decision(m), kind: id(m.kind), text: text(m.text), choices: list(m.choices, choice),
    ...(m.tool !== undefined && { tool: id(m.tool) }),
    ...(m.detail !== undefined && { detail: text(m.detail) }),
    ...(m.diff !== undefined && { diff: diff(m.diff) }),
    ...(m.questions !== undefined && { questions: list(m.questions, question) }),
    ...(m.askedAt !== undefined && { askedAt: count(m.askedAt) }),
    // Shown on the phone to be answered on the computer only: it offers no choice, and the computer takes no phone's answer.
    ...(m.isComputerOnly !== undefined && { isComputerOnly: flag(m.isComputerOnly) }),
  })),
  'decision.resolved': variant('decision.resolved', m => ({ ...decision(m), answeredBy: id(m.answeredBy) })),
  'usage.update': variant('usage.update', m => ({
    ...scope(m), inputTokens: count(m.inputTokens), outputTokens: count(m.outputTokens),
    ...(m.resetsAt !== undefined && { resetsAt: count(m.resetsAt) }),
  })),
  // `files`: sent first in `file.chunk` parts, only to a computer whose session says `hasFiles`.
  'prompt.send': variant('prompt.send', m => ({
    ...scope(m), promptId: id(m.promptId), text: text(m.text),
    ...(m.mediaIds !== undefined && { mediaIds: list(m.mediaIds, id) }),
    ...(m.files !== undefined && { files: list(m.files, upload) }),
    ...(m.isQueued !== undefined && { isQueued: flag(m.isQueued) }),
  })),
  // A prompt sent with `isQueued` that the computer still holds: into the running turn now, or taken back.
  'prompt.now': variant('prompt.now', m => ({ ...scope(m), promptId: id(m.promptId) })),
  'prompt.cancel': variant('prompt.cancel', m => ({ ...scope(m), promptId: id(m.promptId) })),
  // `reason`: `held`, kept by the computer until the turn ends or Send now; `dialog`, kept while one of its questions has the
  // prompt box; `step`, Claude Code has it for the running turn and reads it after the step under way; `cancelled`, taken
  // back at the phone's `prompt.cancel`. None: Claude Code has it, the answer to a cancel that came too late included.
  'prompt.queued': variant('prompt.queued', m => ({
    ...scope(m), promptId: id(m.promptId), position: count(m.position),
    ...(m.reason !== undefined && { reason: id(m.reason) }),
  })),
  'prompt.failed': variant('prompt.failed', m => ({ ...scope(m), promptId: id(m.promptId), reason: id(m.reason) })),
  // `rev`: the thread's revision before the page was read; what was sent since follows the page. `before`: this page
  // answers a `history.get` naming that row, and goes above it, its rows older than it. `olderFrom`: a row of the
  // page an older page may be asked from (`history.get` `before`); a computer that sends none takes `last` alone.
  'history.start': variant('history.start', m => ({
    ...scope(m), ...(m.hasMore !== undefined && { hasMore: flag(m.hasMore) }), ...revision(m),
    ...(m.before !== undefined && { before: id(m.before) }),
    ...(m.olderFrom !== undefined && { olderFrom: id(m.olderFrom) }),
  })),
  'decision.answer': variant('decision.answer', m => ({
    ...decision(m), choiceIds: list(m.choiceIds, id),
    ...(m.text !== undefined && { text: text(m.text) }),
    ...(m.answers !== undefined && { answers: list(m.answers, questionAnswer) }),
  })),
  // `turnId` names the turn the phone showed running (its prompt row); without it, whatever runs stops.
  'turn.stop': variant('turn.stop', m => ({ ...scope(m), ...(m.turnId !== undefined && { turnId: id(m.turnId) }) })),
  // `reason`: `resync` when the phone found its thread out of step with the computer's revision (doctor counts them).
  // `before`: a row a page named as `olderFrom`; the rows older than it, a page of them, are asked for.
  'history.get': variant('history.get', m => ({
    ...scope(m), ...(m.afterRowId !== undefined && { afterRowId: id(m.afterRowId) }),
    ...(m.last !== undefined && { last: count(m.last) }),
    ...(m.reason !== undefined && { reason: id(m.reason) }),
    ...(m.before !== undefined && { before: id(m.before) }),
  })),
  // The phone showed the session's thread with its activity up to `seenAt` (the summary's `activeAt` it held): the
  // computer keeps the newest on the summary, so the session reads as seen on every device.
  'session.seen': variant('session.seen', m => ({ ...scope(m), seenAt: count(m.seenAt) })),
  // `agentId`: a subagent's step, read from that agent's own transcript; or one of its blocks (`agent.detail`), whole.
  'step.get': variant('step.get', m => ({
    ...scope(m), stepId: id(m.stepId), ...(m.agentId !== undefined && { agentId: id(m.agentId) }),
  })),
  'step.detail': variant('step.detail', m => ({
    ...scope(m), stepId: id(m.stepId),
    ...(m.text !== undefined && { text: text(m.text) }),
    ...(m.diff !== undefined && { diff: diff(m.diff) }),
    ...(m.truncated !== undefined && { truncated: flag(m.truncated) }),
  })),
  'commands.get': variant('commands.get', scope),
  'command.run': variant('command.run', m => ({
    ...scope(m), name: id(m.name), ...(m.args !== undefined && { args: text(m.args) }),
    ...(m.promptId !== undefined && { promptId: id(m.promptId) }),
  })),
  'config.get': variant('config.get', scope),
  'commands.list': variant('commands.list', m => ({ ...scope(m), commands: list(m.commands, command) })),
  // `canHide`: the phone may take the session off the phones (`config.set` of `hidden` to true), as `/afar hide` does.
  'config.state': variant('config.state', m => ({
    ...scope(m), rows: list(m.rows, configRow),
    ...(m.usage !== undefined && { usage: sessionUsage(m.usage) }),
    ...(m.canHide !== undefined && { canHide: flag(m.canHide) }),
  })),
  'config.set': variant('config.set', m => ({ ...scope(m), key: id(m.key), value: configValue(m.value) })),
  'device.revoked': variant('device.revoked', m => ({ deviceId: id(m.deviceId) })),
  // The phones paired with the computer, asked by a phone's `devices.get` and answered by `devices.list`. A computer
  // that predates them never answers, and the phone offers no list.
  'devices.get': variant('devices.get', () => ({})),
  'devices.list': variant('devices.list', m => ({ devices: list(m.devices, pairedPhone) })),
  // A phone removes another phone of the same computer (a lost one, architecture.md). The computer removes it as
  // its own Revoke does, only among the phones it paired, and answers with `devices.list`.
  'device.revoke': variant('device.revoke', m => ({ deviceId: id(m.deviceId) })),
  'push.key': variant('push.key', m => ({ publicKey: key(m.publicKey) })),
  'plan.usage': variant('plan.usage', m => ({ limits: list(m.limits, limit) })),
  'push.subscribe': variant('push.subscribe', m => ({
    endpoint: httpsUrl(m.endpoint), p256dh: key(m.p256dh), auth: key(m.auth), kinds: list(m.kinds, id),
  })),
  'push.unsubscribe': variant('push.unsubscribe', () => ({})),
  // How full the relay's day is for this computer: `busy` from 80%, `full` past it, when live rows pause.
  // `shared`: the relay is Afar's shared one, so the phone can offer a relay of the person's own.
  'relay.load': variant('relay.load', m => ({ level: id(m.level), shared: flag(m.shared) })),
  // The computer moved to another relay and registered this phone there with a new token; the phone
  // checks it answers, then talks to the computer there. Sent over the old relay, end-to-end encrypted.
  'relay.move': variant('relay.move', m => ({ relay: relayUrl(m.relay), deviceToken: key(m.deviceToken) })),
  // The computer is about to start the relay on it again with a newer program (docs/no-server.md, Updates): the
  // phone says it is back in a few seconds while it reconnects.
  'relay.restart': variant('relay.restart', () => ({})),
  // The computer is also reachable on another relay, where it registered this phone with a token of its own
  // (docs/relay-paths.md): the phone keeps it as a path and switches to it when the relay in use stops
  // answering. Only the computer adds one, end-to-end encrypted, never a phone. With `sameAs`, another address
  // of the relay that path reaches (a second ts.net name of the computer's own): the phone uses that path's token.
  'relay.path': variant('relay.path', m => m.sameAs === undefined
    ? { relay: relayUrl(m.relay), deviceToken: key(m.deviceToken) }
    : { relay: relayUrl(m.relay), sameAs: relayUrl(m.sameAs) }),
  // The computer no longer listens on that relay: the phone forgets the path, leaving it first if it is on it.
  'relay.path.drop': variant('relay.path.drop', m => ({ relay: relayUrl(m.relay) })),
  // A device asks the computer to update Afar now, as `/afar update` does there (docs/updating.md). Sent only to a
  // computer whose `session.list` offered `update`; it answers with `afar.updating` to the asking device.
  'afar.update': variant('afar.update', m => ({ requestId: id(m.requestId) })),
  // How that update goes: `updating`, then `reloading` (the sessions pick up the new code as each goes idle) or `failed`
  // with a `reason` (`no-claude`, `not-github`, `busy`, `failed`), or `current` when nothing newer was found. `version` is
  // the Afar it updates to.
  'afar.updating': variant('afar.updating', m => ({
    requestId: id(m.requestId), step: id(m.step),
    ...(m.reason !== undefined && { reason: id(m.reason) }),
    ...(m.version !== undefined && { version: id(m.version) }),
  })),
  // Voice typing (docs/phone-app.md), only for a computer whose `session.list` offers `voice`. The person turned it on
  // on a device: the computer fetches its program and model and says how it goes with `voice.step`, every few seconds.
  'voice.on': variant('voice.on', m => ({ requestId: id(m.requestId) })),
  // `getting` (`received` of `total` bytes), `unpacking`, `ready`, or `failed` with a `reason`: `unsupported`,
  // `no-unpacker` (no tar or bzip2 there), `no-space`, `offline`, `failed`. Asked again, it goes on from where it stopped.
  'voice.step': variant('voice.step', m => ({
    requestId: id(m.requestId), step: id(m.step),
    ...(m.received !== undefined && { received: count(m.received) }),
    ...(m.total !== undefined && { total: count(m.total) }),
    ...(m.reason !== undefined && { reason: id(m.reason) }),
  })),
  // A recording to turn into text: its pieces in order, each a 16 kHz mono 16-bit WAV of half a minute or so, cut where
  // the person paused and sent before this in `file.chunk` parts. The computer deletes them whatever comes of it.
  'voice.send': variant('voice.send', m => ({ requestId: id(m.requestId), files: list(m.files, recordedPiece) })),
  // What was said, for the person to read and send: empty when nothing was heard. Or `reason` without it: `off`,
  // `busy` (others wait already), `missing` (a piece did not arrive whole) or `failed`.
  'voice.text': variant('voice.text', m => ({
    requestId: id(m.requestId), ...(m.text !== undefined && { text: text(m.text) }), ...(m.reason !== undefined && { reason: id(m.reason) }),
  })),
  'push.note': variant('push.note', m => ({ ...scope(m), kind: id(m.kind), title: text(m.title), text: text(m.text) })),
  'ping': variant('ping', () => ({})),
  // The direct link (docs/direct-link.md): the phone offers a WebRTC data channel and the computer answers, both
  // sealed like every other message, so the DTLS fingerprints in the SDP are vouched for by the pair key and the
  // relay cannot sit in the middle. `linkId` names one RTCPeerConnection: an offer under the same id is an ICE
  // restart, under a new id it replaces the old link.
  'rtc.offer': variant('rtc.offer', m => ({ linkId: id(m.linkId), sdp: sdp(m.sdp) })),
  'rtc.answer': variant('rtc.answer', m => ({ linkId: id(m.linkId), sdp: sdp(m.sdp) })),
  // Candidates the phone found after its offer (trickle ICE), at most 32 at a time.
  'rtc.ice': variant('rtc.ice', m => {
    const candidates = list(m.candidates, iceCandidate);
    requireValid(candidates.length > 0 && candidates.length <= 32);
    return { linkId: id(m.linkId), candidates };
  }),
  // The link ended or will not start. `reason`: `off` (direct links are off on the computer), `unavailable` (the
  // computer cannot run its helper), `failed`, `closed`. Without `linkId` it ends any link of this phone.
  // `detail`: why the computer cannot, beside a `reason` every phone knows (`unaccepted`: its helper waits to be accepted there).
  'rtc.bye': variant('rtc.bye', m => ({ ...(m.linkId !== undefined && { linkId: id(m.linkId) }), reason: id(m.reason),
    ...(m.detail !== undefined && { detail: id(m.detail) }) })),
  'projects.get': variant('projects.get', () => ({})),
  // `parents` are where a new project folder may be made, the likeliest first. `home` is the home folder, never
  // listed as a project: with `canOpen` a session starts there with no window, without it a phone says why none can.
  // `settings`: what a new session may start with (`model`, `effort`, `permissionMode` rows, `options` the values a
  // phone may pick and `value` the computer's default), as `session.new` takes them. A computer that sends none
  // starts every session with its own defaults. `startsWithFiles`: it takes photos and files with `session.new`.
  'projects.list': variant('projects.list', m => ({
    projects: list(m.projects, project),
    ...(m.parents !== undefined && { parents: list(m.parents, project) }),
    ...(m.home !== undefined && { home: project(m.home) }),
    ...(m.settings !== undefined && { settings: list(m.settings, configRow) }),
    ...(m.startsWithFiles !== undefined && { startsWithFiles: flag(m.startsWithFiles) }),
  })),
  // Without `query`, every conversation of the current profile newest first, `limit` of them (200 by default),
  // older pages with `before` = the oldest `usedAt` seen. With `query`, those whose title or folder match.
  // `beforeId`: the `sessionId` of the last one seen, so a page may end between conversations of one millisecond
  // (newest first, then by `sessionId`); an older computer pages by `before` alone. `paths`: only the conversations
  // of these project folders, read and sent; an older computer ignores it and sends every one.
  'conversations.get': variant('conversations.get', m => ({
    ...(m.paths !== undefined && { paths: projectPaths(m.paths) }),
    ...(m.query !== undefined && { query: text(m.query) }),
    ...(m.before !== undefined && { before: count(m.before) }),
    ...(m.beforeId !== undefined && { beforeId: id(m.beforeId) }),
    ...(m.limit !== undefined && { limit: count(m.limit) }),
  })),
  // The computer's conversations, newest first; `hasMore` when older ones are left, `paths`, `query`, `before` and
  // `beforeId` echoing the ask it answers.
  'conversations.list': variant('conversations.list', m => ({
    conversations: list(m.conversations, conversation),
    ...(m.hasMore !== undefined && { hasMore: flag(m.hasMore) }),
    ...(m.paths !== undefined && { paths: projectPaths(m.paths) }),
    ...(m.query !== undefined && { query: text(m.query) }),
    ...(m.before !== undefined && { before: count(m.before) }),
    ...(m.beforeId !== undefined && { beforeId: id(m.beforeId) }),
  })),
  // The folders inside `path`, for picking any folder on the computer; without `path`, where to start.
  'folders.get': variant('folders.get', m => ({
    requestId: id(m.requestId), ...(m.path !== undefined && { path: id(m.path) }),
  })),
  // `places` (home, likely parents, drives) answer a `folders.get` without `path`, with an empty `path` and list.
  // `parent` is absent at a root; `canOpen` is false where no session may start (a root, the home folder);
  // `reason` says why the folder could not be listed (`unreadable`, `bad-path`), with an empty list.
  'folders.list': variant('folders.list', m => ({
    requestId: id(m.requestId), path: text(m.path), folder: text(m.folder), folders: list(m.folders, subFolder),
    ...(m.parent !== undefined && { parent: id(m.parent) }),
    ...(m.isTrusted !== undefined && { isTrusted: flag(m.isTrusted) }),
    ...(m.canOpen !== undefined && { canOpen: flag(m.canOpen) }),
    ...(m.places !== undefined && { places: list(m.places, project) }),
    ...(m.truncated !== undefined && { truncated: flag(m.truncated) }),
    ...(m.reason !== undefined && { reason: id(m.reason) }),
  })),
  // A new session in `path`, a folder on the computer; with `name`, in a new folder of that name inside `path`.
  // `trust`: the person answered yes on the phone to Claude Code's question whether to trust the folder.
  // `prompt`: the first prompt, run as soon as Claude Code starts. `account`: the profile it starts under, by its
  // `accountId` in `accounts.list`, sent only to a computer that lists them with `canStart`; without it, this one's.
  // `environment`: `desktop` or `terminal`, one `accounts.list` offers in `environments`; the computer starts it there
  // or refuses (`no-desktop`, `no-cli`), never elsewhere. Without it, the way the computer picks itself.
  // `model`, `effort` and `permissionMode`: values of the `settings` rows of `projects.list`, sent only to a computer
  // that offers them; one it no longer offers is refused as `bad-setting`.
  // `mediaIds` and `files`: photos and files sent as parts before the ask, as for `prompt.send`, sent only to a computer
  // whose `projects.list` says `startsWithFiles`: it saves them in the new session's folder and names them in `prompt`.
  'session.new': variant('session.new', m => ({
    requestId: id(m.requestId), path: id(m.path), ...(m.name !== undefined && { name: id(m.name) }),
    ...(m.trust !== undefined && { trust: flag(m.trust) }),
    ...(m.prompt !== undefined && { prompt: text(m.prompt) }),
    ...(m.account !== undefined && { account: id(m.account) }),
    ...(m.environment !== undefined && { environment: id(m.environment) }),
    ...(m.model !== undefined && { model: id(m.model) }),
    ...(m.effort !== undefined && { effort: id(m.effort) }),
    ...(m.permissionMode !== undefined && { permissionMode: id(m.permissionMode) }),
    ...(m.mediaIds !== undefined && { mediaIds: list(m.mediaIds, id) }),
    ...(m.files !== undefined && { files: list(m.files, upload) }),
  })),
  // Resumes the conversation `sessionId` in a new terminal in the folder it ran in, under its own id; `trust` and
  // `prompt` as for `session.new`. `anyway`: the person chose to go on with it though it changed lately with no
  // Afar session on it, so a Claude Code outside Afar may still run it (refused as `running` without).
  // Answered by `session.opened` or `session.refused`.
  'session.resume': variant('session.resume', m => ({
    requestId: id(m.requestId), sessionId: id(m.sessionId), ...(m.trust !== undefined && { trust: flag(m.trust) }),
    ...(m.prompt !== undefined && { prompt: text(m.prompt) }),
    ...(m.anyway !== undefined && { anyway: flag(m.anyway) }),
  })),
  // `hasPrompt`: the session runs the prompt sent with the ask (one open already got it as a message). Without it,
  // the phone sends that prompt itself once the session is listed: an older computer, or one too long to start with.
  'session.opened': variant('session.opened', m => ({
    requestId: id(m.requestId), sessionId: id(m.sessionId), ...(m.hasPrompt !== undefined && { hasPrompt: flag(m.hasPrompt) }),
  })),
  'session.refused': variant('session.refused', m => ({ requestId: id(m.requestId), reason: id(m.reason) })),
  'accounts.get': variant('accounts.get', () => ({})),
  // `canStart`: a new session from the phone may start under any of them (`session.new` with `account`).
  // `environments`: where a new session may start (environment()), sent by a computer that takes `environment`.
  'accounts.list': variant('accounts.list', m => ({
    accounts: list(m.accounts, account), ...(m.canStart !== undefined && { canStart: flag(m.canStart) }),
    ...(m.environments !== undefined && { environments: list(m.environments, environment) }),
  })),
  // Continue `sessionId` on the profile `accountId`: `mode` is `copy` (the original stays) or `move` (removed once
  // the copy is verified, a backup kept); `restart` resumes it there in a new terminal. `confirmed`: the person said
  // yes to taking it out of an organization account. Answered by `session.continued` or `session.refused`.
  'session.handoff': variant('session.handoff', m => ({
    requestId: id(m.requestId), sessionId: id(m.sessionId), accountId: id(m.accountId), mode: id(m.mode), restart: flag(m.restart),
    ...(m.confirmed !== undefined && { confirmed: flag(m.confirmed) }),
  })),
  // The person renamed or deleted a session on a device (plugin/src/manage), sent only to a computer whose
  // `session.list` says `canManage`. `action`: `rename` (with `title`, its new name, one line) or `delete` (the device
  // asked the person first: it cannot be undone); where it says `canArchive` also `archive` (a Claude Desktop session
  // leaves Desktop's list, kept to restore) and `unarchive` (`sessionId` is then Desktop's id from `archived.list`).
  // The computer does it as Claude Code or Claude Desktop would and answers `session.changed`. Pins are the device's
  // own and never sent.
  'session.change': variant('session.change', m => ({
    ...scope(m), requestId: id(m.requestId), action: id(m.action), ...(m.title !== undefined && { title: text(m.title) }),
  })),
  // What became of a change: `result` `done`, `waiting` (the person at the computer has to confirm it first: a final
  // answer follows), `unknown` (the computer could not confirm a terminal exit or a Desktop restore),
  // `archived` (Claude Desktop could not delete it and archived it instead) or `refused` with a
  // `reason` (`running`, `bad-request`, `missing`, `unsafe`, `no-desktop`, `desktop-unmatched` (a Claude Desktop session
  // Desktop lists no one entry for: nothing was touched), `no-answer`, `desktop-refused`, `failed`, `no-archive` (a
  // terminal session: Claude Code has no archive)).
  // Sent to the asking device with its `requestId`, and a `done` or `archived` one to every device without it, so
  // each list shows the new name or drops the session; `title` is the name it now has.
  'session.changed': variant('session.changed', m => ({
    ...scope(m), action: id(m.action), result: id(m.result),
    // A restore names Desktop's id. These are the corresponding transcripts that return to the conversation list.
    ...(m.restoredIds !== undefined && { restoredIds: list(m.restoredIds, id) }),
    ...(m.requestId !== undefined && { requestId: id(m.requestId) }),
    ...(m.reason !== undefined && { reason: id(m.reason) }),
    ...(m.title !== undefined && { title: text(m.title) }),
  })),
  // The Claude Desktop sessions archived on the computer, asked where `session.list` says `canArchive`.
  'archived.get': variant('archived.get', m => ({ requestId: id(m.requestId) })),
  // Newest first, each by Desktop's own id (`local_<uuid>`, not Claude Code's) with its title, folder path and last
  // activity (epoch ms). `reason` when they could not be read: `no-desktop` (no session here runs in Claude Desktop to
  // ask it) or `failed`, with an empty list.
  'archived.list': variant('archived.list', m => ({
    requestId: id(m.requestId), sessions: list(m.sessions, archivedSession),
    ...(m.reason !== undefined && { reason: id(m.reason) }),
  })),
  // `sessionId` is the conversation's id on `accountId`: a restarted one runs under it (a new id where the
  // original may still run, so two sessions never share one). `isRestarted` once its terminal opened.
  'session.continued': variant('session.continued', m => ({
    requestId: id(m.requestId), sessionId: id(m.sessionId), accountId: id(m.accountId),
    ...(m.isRestarted !== undefined && { isRestarted: flag(m.isRestarted) }),
  })),
};

export type Message = ReturnType<(typeof readers)[keyof typeof readers]>;

export function parseMessage(value: unknown): { ok: true; message: Message } | { ok: false; error: AfarError } {
  try {
    const m = record(value);
    requireValid(Object.hasOwn(m, 'v'));
    if (m.v !== 1) throw new AfarError('version');
    requireValid(typeof m.type === 'string');
    if (!Object.hasOwn(readers, m.type)) throw new AfarError('unknown-type');
    return { ok: true, message: readers[m.type as keyof typeof readers](m) };
  } catch (error) {
    return { ok: false, error: error instanceof AfarError ? error : new AfarError('malformed') };
  }
}
