import type { EngineInterface, SessionMessage, ToolUseSummary } from 'claude-code'
import { recentRows } from '../compat/session'
import { agentOf, blockFromApi, heldBlock, type ApiTurn } from '../mirror/agents'
import type { Message } from '../vendor/deps.js'
import { cellDiff, editDiff, patchDiff, patchOf, writeDiff } from './diff'

type Detail = Omit<Extract<Message, { type: 'step.detail' }>, 'v' | 'type' | 'sessionId' | 'stepId'>

/** What one opened row carries; the terminal keeps the rest. */
const TEXT_CHARS = 16_000
/** Rows searched for the call, newest first. */
const ROWS = 400
const FILE_BYTES = 2_000_000
/** Commands keep their end (where results and errors are); files and lists their start. */
const TAIL_TOOLS = new Set(['Bash', 'PowerShell'])

const string = (value: unknown) => (typeof value === 'string' ? value : undefined)
const record = (value: unknown) => (value && typeof value === 'object' ? value as Record<string, unknown> : {})

function clip(tool: string, text: string): Detail {
  if (text.length <= TEXT_CHARS) return { text, truncated: false }
  const kept = TAIL_TOOLS.has(tool) ? text.slice(-TEXT_CHARS) : text.slice(0, TEXT_CHARS)
  return { text: kept, truncated: true }
}

/**
 * An Edit after the fact: the file now holds `new_string`. Putting the old text
 * back where the new one stands gives the file as it was, so the diff shows
 * real line numbers; without the file, the two strings are compared alone.
 */
function editedDiff(input: Record<string, unknown>, current: string | undefined) {
  const file = string(input.file_path) ?? ''
  const before = string(input.old_string) ?? '', after = string(input.new_string) ?? ''
  const at = current === undefined || !after ? -1 : current.indexOf(after)
  // Only where the new text stands once: elsewhere the old place is a guess.
  const placed = at >= 0 && current!.indexOf(after, at + 1) < 0
  if (!placed || input.replace_all === true) return editDiff(file, before, after, false)
  // Compared whole, so the numbers are where the change stands, not where the old text first occurs.
  const original = current!.slice(0, at) + before + current!.slice(at + after.length)
  return writeDiff(file, current!, original)
}

/**
 * The output or the change of one finished tool call, built when a phone asks
 * for it. A change shows the engine's own patch where the record kept it;
 * otherwise it is rebuilt from the call's input.
 */
export function stepDetail(use: ToolUseSummary, current?: string): Detail {
  const input = use.input
  // A refused or failed change changed nothing: its error is the detail.
  if (use.isError) return clip(use.tool, use.text ?? '')
  const stored = record(use.result)
  // Held for review instead of written: what the tool said is all there is.
  if (stored.staged === true) return clip(use.tool, use.text ?? '')
  const patch = patchOf(stored.structuredPatch)
  const file = string(input.file_path) ?? ''
  switch (use.tool) {
    case 'Edit':
      return { diff: patch?.length ? patchDiff(file, patch) : editedDiff(input, current) }
    case 'Write': {
      // What was written, which differs from the model's text when the person edited it in the dialog.
      const content = string(stored.content) ?? string(input.content) ?? ''
      if (stored.type === 'create') return { diff: writeDiff(file, content, undefined) }
      if (patch?.length) return { diff: patchDiff(file, patch) }
      // An empty patch: the old text, where kept, shows whether anything changed.
      if (typeof stored.originalFile === 'string') {
        const diff = writeDiff(file, content, stored.originalFile)
        return diff.added || diff.removed ? { diff } : {}
      }
      return stored.type === 'update' ? clip(use.tool, use.text ?? '') : { diff: cellDiff(file, content) }
    }
    case 'NotebookEdit':
      return { diff: cellDiff(string(input.notebook_path) ?? '', string(input.new_source) ?? '') }
  }
  return clip(use.tool, use.text ?? '')
}

/**
 * Details of edits made by subagents, which the main transcript does not
 * hold. Kept per session while this process runs, newest last, so their rows
 * in a turn's Changes card open.
 */
const kept = new Map<string, Detail>()
const KEPT_MAX = 50

export function keepDetail(sessionId: string, stepId: string, detail: Detail) {
  const key = sessionId + '/' + stepId
  kept.delete(key)
  kept.set(key, detail)
  if (kept.size > KEPT_MAX) kept.delete(kept.keys().next().value!)
}

/** A session that stops mirroring (ended or hidden) leaves nothing here for another to serve. */
export function forgetDetails(sessionId: string) {
  for (const key of kept.keys()) if (key.startsWith(sessionId + '/')) kept.delete(key)
}

/** A subagent's own transcript, which the main one does not hold; none where the read is refused. */
export async function agentRows($: EngineInterface, agentId: string): Promise<SessionMessage[]> {
  const rows = await $.session.messages({ agentId })
  return Array.isArray(rows) ? rows : []
}

/** A subagent's conversation in the Messages API form, blocks intact; none where the read is refused. */
export async function agentApi($: EngineInterface, agentId: string): Promise<ApiTurn[] | undefined> {
  const messages = await $.session.messages({ agentId, as: 'api' })
  return Array.isArray(messages) ? messages as ApiTurn[] : undefined
}

/**
 * One of a subagent's blocks (what it said, thought or was sent) whole: as this process holds it, else read
 * from its transcript by the place its id names. Undefined for an id that names no block.
 */
export async function findBlockDetail($: EngineInterface, sessionId: string, agentId: string, blockId: string): Promise<Detail | undefined> {
  const agent = agentOf(sessionId, agentId)
  const held = agent && heldBlock(agent, blockId)
  if (held || agent || !blockId.startsWith('h:')) return held
  const api = await agentApi($, agentId)
  return api && blockFromApi(api, blockId)
}

/**
 * Finds the call by its id among the newest rows (a subagent's, given `agentId`)
 * and builds its detail; undefined when it is not there.
 */
export async function findStepDetail($: EngineInterface, sessionId: string, stepId: string, agentId?: string): Promise<Detail | undefined> {
  const held = kept.get(sessionId + '/' + stepId)
  if (held) return held
  const rows = agentId ? (await agentRows($, agentId)).slice(-ROWS) : await recentRows($, ROWS)
  for (let r = rows.length - 1; r >= 0; r--) {
    const use = rows[r]!.toolUses.find(u => u.tool_use_id === stepId)
    // Not here, or a copy without its answer: an older row may hold the answered one.
    if (!use || (use.text === undefined && use.result === undefined)) continue
    // Only an Edit without its stored patch needs the file to place the change.
    const isPlaced = use.tool !== 'Edit' || use.isError || patchOf(record(use.result).structuredPatch)?.length
    const path = isPlaced ? undefined : string(use.input.file_path)
    const current = path
      ? await $.fs.read(path, { length: FILE_BYTES + 1 }).then(t => (t.length > FILE_BYTES ? undefined : t), () => undefined)
      : undefined
    return stepDetail(use, current)
  }
  return undefined
}
