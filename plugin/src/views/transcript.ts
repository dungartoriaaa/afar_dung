import type { ApiRow, Row } from '../compat/session'
import { typedWords } from './notes'

// A transcript file read as Claude Code reads a live session's: its rows
// (`$.session.messages()`) and their Messages API form (`{ as: 'api' }`), so
// a closed conversation's history page is made by the same code as a live
// one's (views/history.ts). The rows follow the conversation's own chain back
// from its newest message, as a resume does, so a branch left by a rewind is
// not shown. For display only, follow explicit links across compactions.

export type Entry = Record<string, unknown>
type Block = { type: string; [field: string]: unknown }

export type TranscriptMessages = {
  rows: Row[]
  messages: ApiRow[]
  /** The read reached the start of the linked conversation. */
  isWhole: boolean
  /** A `-p` run or an SDK script, which nobody sat at. */
  isScript: boolean
  /** A linked compaction in the selected branch, never a sibling branch. */
  compacted?: true
}

const record = (value: unknown): Entry => (value && typeof value === 'object' && !Array.isArray(value) ? value as Entry : {})
const blocksOf = (content: unknown): Block[] => (Array.isArray(content)
  ? content.filter((b): b is Block => !!b && typeof b === 'object' && typeof (b as Block).type === 'string') : [])
const textOf = (blocks: Block[]) => blocks.flatMap(b => (b.type === 'text' && typeof b.text === 'string' ? [b.text] : [])).join('')

/** What `$.session.messages()` lists: Claude's messages, and the person's that are not Claude Code's own notes. */
function isRow(e: Entry): boolean {
  if (e.isSidechain === true || !e.message || typeof e.message !== 'object') return false
  return e.type === 'assistant' || (e.type === 'user' && e.isMeta !== true && e.isVirtual !== true)
}

/** A slash command's output: no row, but the person's text in the API form, as the engine sends it to the model. */
function isCommandOutput(e: Entry): boolean {
  return e.type === 'system' && e.subtype === 'local_command' && e.isSidechain !== true && typeof e.content === 'string'
}

function isCompactBoundary(e: Entry): boolean {
  return e.type === 'system' && e.subtype === 'compact_boundary' && e.isSidechain !== true
}

/** Who sent the words of a prompt delivered mid-turn, by its origin; engine-made deliveries (a task's notice, a schedule) are no prompt. */
const NOT_PERSON = new Set(['task-notification', 'scheduled-trigger', 'peer', 'peer-send-message', 'projects-relay', 'channel',
  'coordinator', 'observer', 'observer-activity', 'auto-continuation', 'unclassified'])

/**
 * A prompt Claude Code took into a running turn: no user row, but a `queued_command` attachment with the
 * words as sent (2.1.337 on). The phone's own (`asUser` from Afar) or the person's at the computer; any
 * other sender's, a command's, or one with no words left past Desktop's reminders is none.
 */
function queuedPrompt(e: Entry): { from: 'phone' | 'computer'; text: string; images: Block[] } | undefined {
  const attachment = record(e.attachment)
  if (e.type !== 'attachment' || e.isSidechain === true || attachment.type !== 'queued_command') return undefined
  if (attachment.commandMode !== undefined && attachment.commandMode !== 'prompt') return undefined
  const origin = record(attachment.origin)
  const isPhone = origin.kind === 'plugin' && origin.name === 'afar' && origin.asUser === true
  if (!isPhone && (origin.kind === 'plugin' || NOT_PERSON.has(origin.kind as string))) return undefined
  const blocks = typeof attachment.prompt === 'string' ? [{ type: 'text', text: attachment.prompt }] : blocksOf(attachment.prompt)
  const text = typedWords(blocks.flatMap(b => (b.type === 'text' && typeof b.text === 'string' ? [b.text] : [])).join('\n')).trim()
  return text ? { from: isPhone ? 'phone' : 'computer', text, images: blocks.filter(b => b.type === 'image') } : undefined
}

/** Follow only recorded ancestors in this file. A neighbouring line may belong to a discarded branch. */
function mainChain(entries: readonly Entry[]) {
  const byId = new Map(entries.flatMap((e, i) => (typeof e.uuid === 'string' ? [[e.uuid, i] as const] : [])))
  const chain = new Set<unknown>()
  let compacted = false
  // The boundary can already be on disk while the first post-compaction row is still pending.
  let index = entries.findLastIndex(e => (isRow(e) || isCommandOutput(e) || isCompactBoundary(e)) && typeof e.uuid === 'string')
  while (index >= 0) {
    const at = entries[index]!
    chain.add(at.uuid)
    const boundary = isCompactBoundary(at)
    const parent = boundary ? at.logicalParentUuid : at.parentUuid
    if (typeof parent !== 'string' || !parent) break
    let next = byId.get(parent)
    if (boundary && next === undefined) {
      // Desktop may keep the segment but omit the logical parent. A copied
      // segment after the boundary belongs to the new context, never follow it back.
      const tail = record(record(at.compactMetadata).preservedSegment).tailUuid
      if (typeof tail === 'string') next = byId.get(tail)
    }
    if (next === undefined) return { chain, isWhole: false, compacted }
    if (next >= index || entries[next]!.isSidechain === true) break
    if (boundary) compacted = true
    index = next
  }
  return { chain, isWhole: true, compacted }
}

function rowOf(e: Entry): Row {
  const uuid = typeof e.uuid === 'string' ? e.uuid : undefined
  const content = record(e.message).content
  if (e.type === 'assistant') {
    const blocks = blocksOf(content)
    const toolUses = blocks.filter(b => b.type === 'tool_use' && typeof b.id === 'string' && typeof b.name === 'string')
      .map(b => ({ tool_use_id: b.id as string, tool: b.name as string, input: record(b.input) }))
    return { role: 'assistant', text: textOf(blocks), toolUses, ...(uuid && { uuid }) }
  }
  if (typeof content === 'string') return { role: 'user', text: content, toolUses: [], ...(uuid && { uuid }) }
  const blocks = blocksOf(content)
  const toolResults = blocks.filter(b => b.type === 'tool_result' && typeof b.tool_use_id === 'string').map(b => ({
    tool_use_id: b.tool_use_id as string, text: typeof b.content === 'string' ? b.content : textOf(blocksOf(b.content)),
    isError: b.is_error === true, ...(e.toolUseResult !== undefined && { result: e.toolUseResult }),
  }))
  return { role: 'user', text: textOf(blocks), toolUses: [], ...(toolResults.length && { toolResults }), ...(uuid && { uuid }) }
}

/**
 * Adds, in file order, the rows parallel tool calls leave beside the chain: a
 * reply's other entries (each call is an entry of its own, and one may hang off
 * an earlier one) and the results that answer the chain's calls. Followed back
 * from the newest entry alone, the chain holds one branch of them, and a page
 * then lost calls or showed done ones as still running.
 */
function withParallelCalls(entries: readonly Entry[], kept: Entry[], chain: Set<unknown>) {
  const replies = new Set(kept.flatMap(e => (e.type === 'assistant' && record(e.message).id !== undefined ? [record(e.message).id] : [])))
  const calls = new Set<unknown>()
  const isSibling = (e: Entry) => e.type === 'assistant' && replies.has(record(e.message).id)
  for (const e of entries) if (chain.has(e.uuid) || isSibling(e)) for (const b of blocksOf(record(e.message).content)) if (b.type === 'tool_use') calls.add(b.id)
  const answers = (e: Entry) => e.type === 'user' && blocksOf(record(e.message).content).some(b => b.type === 'tool_result' && calls.has(b.tool_use_id))
  const added = entries.filter(e => !chain.has(e.uuid) && isRow(e) && (isSibling(e) || answers(e)))
  if (!added.length) return
  const order = new Map(entries.map((e, i) => [e, i]))
  kept.push(...added)
  kept.sort((a, b) => order.get(a)! - order.get(b)!)
}

/** The text of a transcript (whole, or its end cut at a line) as a live session's rows and API messages. */
export function transcriptMessages(text: string): TranscriptMessages {
  return entriesMessages(transcriptEntries(text))
}

/** A transcript's lines as entries, in file order: parsed once, so a longer read adds only its own lines (views/closed.ts). */
export function transcriptEntries(text: string): Entry[] {
  const entries: Entry[] = []
  for (const line of text.split('\n')) {
    try {
      const entry: unknown = JSON.parse(line)
      if (entry && typeof entry === 'object' && !Array.isArray(entry)) entries.push(entry as Entry)
    } catch { /* A blank line, or the one a ranged read cut. */ }
  }
  return entries
}

/** Entries read from a transcript (its end, or all of it) as a live session's rows and API messages. */
export function entriesMessages(entries: readonly Entry[]): TranscriptMessages {
  const isScript = entries.some(e => typeof e.entrypoint === 'string' && e.entrypoint.startsWith('sdk-'))
  const { chain, isWhole, compacted } = mainChain(entries)
  const kept = entries.filter(e => chain.has(e.uuid) && isRow(e))
  withParallelCalls(entries, kept, chain)
  const rows = kept.map(rowOf)
  // Each call shows its outcome, as the engine joins a tool's result to its call.
  const results = new Map(rows.flatMap(row => (row.toolResults ?? []).map(r => [r.tool_use_id, r] as const)))
  for (const row of rows) {
    row.toolUses = row.toolUses.map(use => {
      const outcome = results.get(use.tool_use_id)
      return outcome ? { ...use, text: outcome.text, ...(outcome.isError && { isError: true as const }),
        ...(outcome.result !== undefined && { result: outcome.result }) } : use
    })
  }
  // The API form: a user message's blocks, and one assistant reply's blocks (kept one per entry) joined;
  // a command's output is the person's text there too, as the engine sends it.
  const sent = new Set(kept)
  const messages: ApiRow[] = []
  let replyId: unknown
  // Deliveries can hang off the chain and then off each other before Claude writes the next reply.
  const deliveries = new Set<unknown>()
  for (const e of entries) {
    if (e.type === 'attachment') {
      if (e.isSidechain === true || !(chain.has(e.uuid) || chain.has(e.parentUuid) || deliveries.has(e.parentUuid))) continue
      if (typeof e.uuid === 'string') deliveries.add(e.uuid)
    } else if (!sent.has(e) && !(chain.has(e.uuid) && isCommandOutput(e))) continue
    const message = record(e.message)
    const role = e.type === 'assistant' ? 'assistant' : 'user'
    const queued = e.type === 'attachment' ? queuedPrompt(e) : undefined
    if (e.type === 'attachment' && !queued) continue
    const body = isCommandOutput(e) ? e.content : message.content
    // Marked as such for the history page (views/history.ts), under the id its row had live.
    const content = queued
      ? [{ type: 'text', text: queued.text, queuedFrom: queued.from, ...(typeof e.uuid === 'string' && { queuedId: e.uuid }) }, ...queued.images]
      : typeof body === 'string' ? [{ type: 'text', text: body }] : blocksOf(body)
    const previous = messages.at(-1)
    const id = role === 'assistant' ? message.id : undefined
    if (previous?.role === 'user' && role === 'user') joinUser(previous.content, content)
    else if (previous?.role === role && id !== undefined && id === replyId) previous.content.push(...content)
    else messages.push({ role, content: [...content] })
    replyId = id
  }
  return { rows, messages, isWhole, isScript, ...(compacted && { compacted: true as const }) }
}

/** A user row's blocks after a message's, as the engine joins them: a line break where two texts meet. */
function joinUser(blocks: Block[], next: Block[]) {
  const tail = blocks.at(-1)
  if (tail?.type === 'text' && typeof tail.text === 'string' && next[0]?.type === 'text') blocks[blocks.length - 1] = { ...tail, text: tail.text + '\n' }
  blocks.push(...next)
}
