import type { EngineInterface, SessionMessage } from 'claude-code'

import { features } from './features'

// The session as Afar reads it, on every build from 2.1.287. 2.1.328 added
// `$.session.info()` and ranged transcript reads (`last`, `after`), whose rows
// carry `uuid`. Before it `$.session.messages` takes `{ agentId, as }` alone,
// refuses `last`, and returns its newest 4096 rows without `uuid`; their
// `text`, `toolUses` and `toolResults` are as 2.1.335 has them. Callers read
// 2.1.335's shape and these helpers hand it over whatever the build.
//
// The engine scans the module before loading it: a call must be spelled
// `$.session.<call>(...)`, and naming one as a value (`typeof`, `?.()`) stops
// the module loading on every build. So the build is told by its version
// (features), and the casts below only let this compile against declarations
// that lack the calls.

/** A transcript row in 2.1.335's shape: `uuid` as a ranged read stamps it, or derived (withRowIds). */
export type Row = SessionMessage & { uuid?: string }

/** One message in the Messages API form (`{ as: 'api' }`), blocks intact. */
export type ApiRow = { role: 'user' | 'assistant'; content: { type: string; [field: string]: unknown }[] }

/** What Afar reads of `$.session.info()`; each field absent where the build does not give it. */
export type SessionFacts = {
  isHosted?: boolean
  isWorkspaceRemote?: boolean
  state?: { status: 'busy' | 'waiting' | 'idle'; waitingFor?: string }
}

/** The calls as 2.1.335 declares them, so this compiles against any build's declarations. */
type RangedSession = {
  info(): Promise<SessionFacts>
  messages(args: { last: number }): Promise<Row[] | { deny: string }>
  messages(args: { as: 'api'; last: number }): Promise<ApiRow[] | { deny: string }>
}

/**
 * All a build before `$.session.info()` can say: not hosted, not a client of a
 * session elsewhere, no state (read as idle, no prompt waiting). A cloud
 * session still shows by its `session_` id, which the mirror checks on every build.
 */
const UNSAID: SessionFacts = {}

/** 2.1.328 on: `$.session.info()` and `last` on transcript reads. */
async function isRanged($: EngineInterface): Promise<boolean> {
  return (await features($)).sessionInfo
}

/** The session's hosting and state, or UNSAID on a build too old to tell. */
export async function sessionFacts($: EngineInterface): Promise<SessionFacts> {
  if (!(await isRanged($))) return UNSAID
  return ($.session as unknown as RangedSession).info()
}

/** The newest `last` transcript rows, each with a `uuid`; none where the read is refused. */
export async function recentRows($: EngineInterface, last: number): Promise<Row[]> {
  if (await isRanged($)) {
    const rows = await ($.session as unknown as RangedSession).messages({ last })
    return 'deny' in rows ? [] : rows
  }
  // Ids are derived over the whole read, then cut, so a row keeps its id whatever page holds it.
  return withRowIds(await $.session.messages()).slice(-last)
}

/** The Messages API form of the newest `last` messages and back to the turn's prompt; none where refused. */
export async function recentApi($: EngineInterface, last: number): Promise<ApiRow[]> {
  if (await isRanged($)) {
    const messages = await ($.session as unknown as RangedSession).messages({ as: 'api', last })
    return 'deny' in messages ? [] : messages
  }
  return cutApi(await $.session.messages({ as: 'api' }), last)
}

/**
 * The cut 2.1.335 makes for `{ as: 'api', last }`: the newest `last` messages,
 * walked back to the nearest user message that answers no tool call, so the
 * range opens on a prompt. With none before the cut, the whole read: more
 * than asked costs only time, as the history walks back over a longer prefix.
 */
export function cutApi(messages: ApiRow[], last: number): ApiRow[] {
  for (let i = messages.length - last; i > 0; i--) {
    const message = messages[i]!
    if (message.role === 'user' && !message.content.some(block => block.type === 'tool_result')) return messages.slice(i)
  }
  return messages
}

/**
 * The rows with a `uuid` where the read gave none (every read before 2.1.328):
 * one made from the row's content and how many rows before it in the read
 * have the same content. Reading the same rows again gives the same ids, so a
 * phone that loads a page twice, across a reconnect, keeps one copy.
 *
 * Limits: the count starts at the read's oldest row, so when that row moves (a
 * compaction, or more than 4096 rows) a row repeated word for word (the same
 * prompt twice) can get another id; a row whose content is its own keeps it.
 * A derived id never matches the `uuid` the live row had from `session.append`;
 * history.ts gives prompts seen live their live ids back, matched by text.
 */
const DERIVED = 'row-'

export function withRowIds(rows: readonly SessionMessage[]): Row[] {
  const seen = new Map<string, number>()
  return rows.map(row => {
    if ((row as Row).uuid) return row
    const key = rowKey(row)
    const count = (seen.get(key) ?? 0) + 1
    seen.set(key, count)
    return { ...row, uuid: DERIVED + key + '-' + count }
  })
}

/** Whether an id was made here (a build before 2.1.328) rather than given by Claude Code. */
export function isDerivedId(uuid: string): boolean {
  return uuid.startsWith(DERIVED)
}

/** What tells a row from its neighbours: who wrote it, the tool calls it makes or answers, its text. */
function rowKey(row: SessionMessage): string {
  const calls = row.toolUses.map(use => use.tool_use_id).concat((row.toolResults ?? []).map(result => result.tool_use_id))
  return contentHash(row.role + '\n' + calls.join(',') + '\n' + row.text)
}

/** A 53-bit string hash (cyrb53), in base 36. Two contents that collide still get distinct counts. */
export function contentHash(text: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    a = Math.imul(a ^ code, 2654435761)
    b = Math.imul(b ^ code, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}
