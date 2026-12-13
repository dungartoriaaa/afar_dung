// Hand-kept declarations for deps.js, self-contained so Claude Code's own
// checker (claude plugin validate) needs nothing outside the plugin folder.
// Keep in step with src/vendor/entry.ts and packages/protocol's exports
// (signatures from docs/codex/runs/T06-report.md).

/** Opaque key handles from the protocol's crypto backend. */
export interface PrivateKeyRef { readonly __afar: 'private-key' }
export interface PublicKeyRef { readonly __afar: 'public-key' }
export interface PairKey { readonly __afar: 'pair-key' }

export interface PrivateKeyJwk {
  kty?: string
  crv?: string
  d?: string
  x?: string
  y?: string
  use?: string
  alg?: string
  ext?: boolean
  key_ops?: string[]
}

export interface Ticket {
  v: 1
  relay: string
  room: string
  ticketId: string
  secret: string
  fp: string
  expiresAt: number
}

export interface Hello {
  v: 1
  kind: 'hello'
  devicePublicKey: string
  label: string
}

export interface Welcome {
  v: 1
  kind: 'welcome'
  deviceId: string
  deviceToken: string
  computer: string
}

export function b64urlEncode(bytes: Uint8Array): string
export function b64urlDecode(text: string): Uint8Array
export const p256: {
  utils: { randomSecretKey(): Uint8Array; isValidPublicKey(point: Uint8Array, compressed: boolean): boolean }
  getPublicKey(secret: Uint8Array, compressed: boolean): Uint8Array
  getSharedSecret(secret: Uint8Array, point: Uint8Array, compressed: boolean): Uint8Array
  sign(message: Uint8Array, secret: Uint8Array): Uint8Array
  verify(signature: Uint8Array, message: Uint8Array, point: Uint8Array): boolean
}
export function hkdf256(secret: Uint8Array, salt: Uint8Array, info: Uint8Array, length: number): Uint8Array
export function gcm(key: Uint8Array, nonce: Uint8Array): {
  encrypt(bytes: Uint8Array): Uint8Array
  decrypt(bytes: Uint8Array): Uint8Array
}
export function generateKeyPair(opts?: { extractable?: boolean }): Promise<{ publicKey: PublicKeyRef; privateKey: PrivateKeyRef }>
export function exportPublicKey(key: PublicKeyRef): Promise<string>
export function exportPrivateKeyJwk(key: PrivateKeyRef): Promise<PrivateKeyJwk>
export function importPrivateKeyJwk(jwk: PrivateKeyJwk, extractable?: boolean): Promise<PrivateKeyRef>
export function createTicket(input: {
  relay: string
  room: string
  machinePublicKey: string
  ttlMs?: number
}): Promise<Ticket>
export function ticketToUrl(appOrigin: string, ticket: Ticket): string
/** A relay address as written: https, or plain http with no ? # @ to a private-network host (packages/protocol/src/private-http.ts). */
export function isRelayAddress(address: string): boolean
/** Plain http to a private-network host that is not this computer, as written. */
export function isPrivateHttp(address: string): boolean
export function sealWithTicket(ticket: Pick<Ticket, 'secret' | 'ticketId'>, payload: unknown): Promise<string>
export function openWithTicket(ticket: Pick<Ticket, 'secret' | 'ticketId'>, sealed: string): Promise<unknown>
/** Sealed with the pair key and bound to the ticket id: the QR alone cannot open it. */
export function sealWelcome(key: PairKey, ticketId: string, welcome: Welcome): Promise<string>
/** Opens a welcome sealed for this pair key and ticket id; throws for any other. */
export function openWelcome(key: PairKey, ticketId: string, sealed: string): Promise<Welcome | undefined>
export function parseHello(value: unknown): Hello | undefined
export interface Envelope {
  v: 1
  room: string
  from: string
  to: string
  seq: number
  iv: string
  ct: string
}
export function seal(input: {
  key: PairKey; room: string; from: string; to: string; seq: number; payload: unknown
}): Promise<Envelope>
export function open(input: {
  key: PairKey; envelope: Envelope; expectedFrom: string; self: string; lastSeq?: number
}): Promise<unknown>
export interface ReplayState { floor: number; marks: [number, number][] }
export class ReplayGuard {
  constructor(state?: ReplayState, window?: number)
  accept(seq: number): boolean
  state(): ReplayState
}
export class SequenceSource {
  constructor(lease: () => Promise<number>, now?: () => number)
  next(): Promise<number>
}
/** A receiver's handled marks: the highest sequence number in each recent block (packages/protocol/src/direct.ts). */
export type Marks = [block: number, seq: number][]
export function recentMarks(state: ReplayState, n?: number): Marks
export class DirectPath<E extends { seq: number }> {
  constructor(now?: () => number, size?: (envelope: E) => number)
  set keepsTail(value: boolean)
  readonly current: string | undefined
  readonly waiting: number
  readonly waitedMs: number
  holds(seq: number): boolean
  acked(marks: Marks): E[]
  plan(open: string | undefined): { direct: boolean; resend: E[]; replay: E[]; close?: string }
  sent(envelope: E, direct: boolean): void
  fallback(): E[]
}

type Summary = { sessionId: string; title: string; status: string; folder?: string; surface?: string; lastReply?: string
  changes?: { files: number; added: number; removed: number }; limitStop?: { kind: string; resetsAt: number }; waitsForTurn?: boolean
  account?: string; email?: string; chrome?: { profile: string; isConnected: boolean }; alsoVisible?: boolean; hasFiles?: boolean; agents?: number
  background?: number; compacting?: boolean; rev?: number; activeAt?: number; seenAt?: number }
type Choice = { choiceId: string; label: string; asksForText?: boolean; isLasting?: boolean }
/** A subagent in the phone's list of the session's agents (packages/protocol `agents.update`). */
type AgentEntry = { agentId: string; stepId: string; description: string; status: string; startedAt: number; uses: number
  subagentType?: string; line?: string; isBackground?: boolean; endedAt?: number; totals?: string }
/** A command the main conversation left running in the background, in the same list (packages/protocol `agents.update`). */
type BackgroundEntry = { taskId: string; label: string; kind: string; status: string; startedAt: number; endedAt?: number }
/** One tool call of a subagent, as `agent.detail` carries it. */
type AgentStep = { stepId: string; status: string; text: string; tool?: string; detail?: string
  change?: { file: string; added: number; removed: number }; agentId?: string; seq?: number; command?: string }
/** What a subagent said, thought or was sent between its steps, as `agent.detail` carries it. */
type AgentBlock = { blockId: string; kind: string; text: string; seq: number; at?: number; from?: string; isCut?: boolean }
type Scoped<T extends string> = { v: 1; type: T; sessionId: string }
type DiffLine = { kind: string; text: string; line?: number }
type Diff = { file: string; added: number; removed: number; lines: DiffLine[]; isNew?: boolean; truncated?: boolean;
  unknownBefore?: string }
type Question = { header: string; question: string; multiSelect: boolean; acceptsNotes?: boolean;
  options: { label: string; description?: string; preview?: string }[] }
/**
 * `options`: what a phone may pick; `choices`: every value in order, a greyed one with its reason, one the
 * computer confirms with `confirm`; `pending`: the value a phone asked for that waits on the computer.
 */
type ConfigRow = {
  key: string; label: string; kind: string; value: string | number | boolean; options?: string[]
  choices?: { value: string; disabled?: string; confirm?: string; recommended?: boolean }[]; pending?: string
  environment?: string
}
export type Message =
  | { v: 1; type: 'ping' }
  | { v: 1; type: 'push.key'; publicKey: string }
  | { v: 1; type: 'plan.usage'; limits: { kind: string; percentUsed: number; resetsAt?: number }[] }
  | { v: 1; type: 'push.subscribe'; endpoint: string; p256dh: string; auth: string; kinds: string[] }
  | { v: 1; type: 'push.unsubscribe' }
  | { v: 1; type: 'relay.load'; level: string; shared: boolean }
  | { v: 1; type: 'relay.move'; relay: string; deviceToken: string }
  | { v: 1; type: 'relay.restart' }
  | { v: 1; type: 'relay.path'; relay: string; deviceToken: string }
  | { v: 1; type: 'relay.path'; relay: string; sameAs: string }
  | { v: 1; type: 'relay.path.drop'; relay: string }
  | { v: 1; type: 'rtc.offer'; linkId: string; sdp: string }
  | { v: 1; type: 'rtc.answer'; linkId: string; sdp: string }
  | { v: 1; type: 'rtc.ice'; linkId: string; candidates: string[] }
  | { v: 1; type: 'rtc.bye'; linkId?: string; reason: string }
  | (Scoped<'push.note'> & { kind: string; title: string; text: string })
  | { v: 1; type: 'session.list'; sessions: Summary[]; canManage?: boolean; canArchive?: boolean
      update?: { running: string; latest: string }; voice?: { isOn: boolean; download?: number } }
  | { v: 1; type: 'afar.update'; requestId: string }
  | { v: 1; type: 'afar.updating'; requestId: string; step: string; reason?: string; version?: string }
  | { v: 1; type: 'voice.on'; requestId: string }
  | { v: 1; type: 'voice.step'; requestId: string; step: string; received?: number; total?: number; reason?: string }
  | { v: 1; type: 'voice.send'; requestId: string; files: { fileId: string; size: number }[] }
  | { v: 1; type: 'voice.text'; requestId: string; text?: string; reason?: string }
  | { v: 1; type: 'session.update'; session: Summary }
  | { v: 1; type: 'device.revoked'; deviceId: string }
  | { v: 1; type: 'devices.get' }
  | { v: 1; type: 'devices.list'; devices: { deviceId: string; label: string; addedAt: number; lastSeen?: number }[] }
  | { v: 1; type: 'device.revoke'; deviceId: string }
  | (Scoped<'turn.start'> & { turnId: string; text: string; from: string; isCommand?: boolean; rev?: number })
  | (Scoped<'turn.note'> & { rowId: string; kind: string; text: string; from?: string; detail?: string; status?: string; agentId?: string; rev?: number })
  | (Scoped<'turn.delta'> & { rowId: string; text: string; kind?: string; rev?: number })
  | (Scoped<'step.update'> & { stepId: string; status: string; text: string; tool?: string; detail?: string;
      change?: { file: string; added: number; removed: number }
      edits?: { stepId: string; file: string; added: number; removed: number }[]; agentId?: string; rev?: number
      sent?: { caption?: string; files: { path: string; name: string; size?: number }[] } })
  | (Scoped<'tasks.update'> & { tasks: { taskId: string; text: string; status: string }[]; rev?: number })
  | (Scoped<'agents.update'> & { agents: AgentEntry[]; background?: BackgroundEntry[] })
  | (Scoped<'agent.get'> & { agentId: string; since?: number; isFull?: boolean })
  | (Scoped<'background.get'> & { taskId: string })
  | (Scoped<'background.output'> & { taskId: string; text: string; isCut?: boolean; reason?: string })
  | (Scoped<'background.stop'> & { taskId: string })
  | (Scoped<'background.stopped'> & { taskId: string; result: string; reason?: string })
  | (Scoped<'agent.detail'> & { agentId: string; rev: number; status: string; steps: AgentStep[]; description?: string
      subagentType?: string; model?: string; prompt?: string; text?: string; report?: string; totals?: string; startedAt?: number
      endedAt?: number; cut?: string[]; blocks?: AgentBlock[] })
  | (Scoped<'media.chunk'> & { mediaId: string; index: number; total: number; data: string })
  | (Scoped<'media.ref'> & { rowId: string; mediaId: string; mediaType: string; size: number; width?: number; height?: number; rev?: number })
  | (Scoped<'media.get'> & { mediaId: string })
  | (Scoped<'media.refused'> & { mediaId: string; reason: string })
  | (Scoped<'decision.request'> & { decisionId: string; kind: string; text: string; choices: Choice[]; tool?: string; detail?: string;
      diff?: Diff; questions?: Question[]; askedAt?: number; isComputerOnly?: boolean })
  | (Scoped<'decision.resolved'> & { decisionId: string; answeredBy: string })
  | (Scoped<'usage.update'> & { inputTokens: number; outputTokens: number; resetsAt?: number })
  | (Scoped<'prompt.send'> & { promptId: string; text: string; mediaIds?: string[]; files?: { fileId: string; name: string; size: number }[]; isQueued?: boolean })
  | (Scoped<'prompt.now'> & { promptId: string }) | (Scoped<'prompt.cancel'> & { promptId: string })
  | (Scoped<'files.get'> & { requestId: string; path?: string; query?: string; showHidden?: boolean })
  | (Scoped<'files.list'> & { requestId: string; path: string; query?: string; changed?: string[]; truncated?: boolean; reason?: string; isHome?: boolean
    entries: { name: string; path: string; kind: string; size?: number; mtimeMs?: number; isChanged?: boolean; isHidden?: boolean }[] })
  | (Scoped<'file.get'> & { fileId: string; path: string })
  | (Scoped<'file.chunk'> & { fileId: string; index: number; total: number; data: string })
  | (Scoped<'file.refused'> & { fileId: string; reason: string })
  | (Scoped<'history.start'> & { hasMore?: boolean; rev?: number; before?: string; olderFrom?: string })
  | (Scoped<'prompt.failed'> & { promptId: string; reason: 'refused' | 'session-gone' | 'photo-missing' | 'file-missing' | 'file-not-saved' | 'uploads-full' | 'file-name' })
  | (Scoped<'prompt.queued'> & { promptId: string; position: number; reason?: string })
  | (Scoped<'decision.answer'> & { decisionId: string; choiceIds: string[]; text?: string;
      answers?: { labels: string[]; text?: string; notes?: string }[] })
  | (Scoped<'turn.stop'> & { turnId?: string }) | Scoped<'commands.get'> | Scoped<'config.get'>
  | (Scoped<'history.get'> & { afterRowId?: string; last?: number; reason?: string; before?: string })
  | (Scoped<'session.seen'> & { seenAt: number })
  | (Scoped<'command.run'> & { name: string; args?: string; promptId?: string })
  | (Scoped<'config.set'> & { key: string; value: string | number | boolean })
  | (Scoped<'commands.list'> & { commands: { name: string; description: string; source: string }[] })
  | (Scoped<'config.state'> & { rows: ConfigRow[]; usage?: {
      contextTokens?: number; contextWindow?: number; contextPercent?: number
      limits: { kind: string; percentUsed: number; resetsAt?: number }[] }; canHide?: boolean })
  | (Scoped<'step.get'> & { stepId: string; agentId?: string })
  | (Scoped<'step.detail'> & { stepId: string; text?: string; diff?: Diff; truncated?: boolean })
  | { v: 1; type: 'projects.get' }
  | { v: 1; type: 'projects.list'; projects: Project[]; parents?: Project[]; home?: Project; settings?: ConfigRow[]; startsWithFiles?: boolean }
  | { v: 1; type: 'conversations.get'; paths?: string[]; query?: string; before?: number; beforeId?: string; limit?: number }
  | { v: 1; type: 'conversations.list'; conversations: RecentConversation[]; hasMore?: boolean; paths?: string[]; query?: string
      before?: number; beforeId?: string }
  | { v: 1; type: 'folders.get'; requestId: string; path?: string }
  | { v: 1; type: 'folders.list'; requestId: string; path: string; folder: string; folders: { name: string; path: string }[]
      parent?: string; isTrusted?: boolean; canOpen?: boolean; places?: Project[]; truncated?: boolean; reason?: string }
  | { v: 1; type: 'session.new'; requestId: string; path: string; name?: string; trust?: boolean; prompt?: string; account?: string
      environment?: string; model?: string; effort?: string; permissionMode?: string; mediaIds?: string[]
      files?: { fileId: string; name: string; size: number }[] }
  | { v: 1; type: 'session.resume'; requestId: string; sessionId: string; trust?: boolean; prompt?: string; anyway?: boolean }
  | { v: 1; type: 'session.opened'; requestId: string; sessionId: string; hasPrompt?: boolean }
  | { v: 1; type: 'session.refused'; requestId: string; reason: string }
  | { v: 1; type: 'accounts.get' }
  | { v: 1; type: 'accounts.list'; accounts: Account[]; canStart?: boolean; environments?: Environment[] }
  | { v: 1; type: 'session.handoff'; requestId: string; sessionId: string; accountId: string; mode: string; restart: boolean
      confirmed?: boolean }
  | { v: 1; type: 'session.continued'; requestId: string; sessionId: string; accountId: string; isRestarted?: boolean }
  | (Scoped<'session.change'> & { requestId: string; action: string; title?: string })
  | (Scoped<'session.changed'> & { action: string; result: string; requestId?: string; reason?: string; title?: string; restoredIds?: string[] })
  | { v: 1; type: 'archived.get'; requestId: string }
  | { v: 1; type: 'archived.list'; requestId: string; sessions: ArchivedSession[]; reason?: string }
/** A Claude Desktop session archived on the computer, by Desktop's id (packages/protocol `archived.list`). */
export type ArchivedSession = { sessionId: string; title: string; path?: string; activeAt?: number }
/** Where a new session may start (packages/protocol `accounts.list` `environments`). */
export type Environment = { id: string; canStart: boolean; reason?: string; isDefault?: boolean }
export type Account = { accountId: string; label: string; email?: string; organization?: string; isOrganization?: boolean
  isDefault?: boolean; isPreferred?: boolean }
export type Project = { path: string; folder: string; name: string; usedAt?: number; isTrusted?: boolean; canOpen?: boolean
  sessions?: number }
export type RecentConversation = { sessionId: string; title: string; folder: string; usedAt: number; path?: string; isTrusted?: boolean
  isOpen?: boolean; isActive?: boolean; isDesktop?: boolean }
export function parseMessage(value: unknown): { ok: true; message: Message } | { ok: false; error: Error & { code: string } }
export function derivePairing(input: {
  ownPrivateKey: PrivateKeyRef
  ownPublicKey: string
  peerPublicKey: string
  role: 'computer' | 'device'
  ticketId: string
  ticketSecret: string
}): Promise<{ key: PairKey; confirmCode: string }>

export function encode(
  data: string,
  options?: { ecc?: 'L' | 'M' | 'Q' | 'H'; border?: number },
): { version: number; size: number; data: boolean[][] }
export function renderUnicodeCompact(data: string, options?: { border?: number }): string
export function renderSVG(data: string, options?: { ecc?: 'L' | 'M' | 'Q' | 'H'; border?: number; pixelSize?: number }): string
