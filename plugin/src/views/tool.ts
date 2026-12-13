import type { Message } from '../vendor/deps.js'
import { browserText, browserTool } from './browser'
import { editDiff, lineCount, patchCounts, patchOf, writeDiff } from './diff'
import { SEND_TOOL, fileName, namedFiles, sentOf } from '../files/sent'

type Step = Extract<Message, { type: 'step.update' }>
type Change = NonNullable<Step['change']>
type Status = 'running' | 'done' | 'failed'

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {}
}

function line(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.trim().split(/[\r\n]/, 1)[0]?.slice(0, 160) ?? ''
}

/**
 * Lines a finished Edit or Write changed, from the engine's own patch. Where
 * the record was stored without it (headless), an Edit compares its two
 * strings and a new file counts its lines.
 */
function changeOf(tool: string, args: Record<string, unknown>, output: Record<string, unknown>): Change | undefined {
  if (tool !== 'Edit' && tool !== 'Write') return undefined
  // Held for the machine owner to review: the file is unchanged.
  if (output.staged === true) return undefined
  const file = typeof args.file_path === 'string' ? args.file_path : ''
  if (!file) return undefined
  const patch = patchOf(output.structuredPatch)
  if (tool === 'Write') {
    // What was written: the person may have edited the model's text in the dialog.
    const written = typeof output.content === 'string' ? output.content : args.content
    const content = typeof written === 'string' ? written : ''
    if (output.type === 'create') return { file, added: lineCount(content), removed: 0 }
    if (patch?.length) return { file, ...patchCounts(patch) }
    // An empty patch means nothing changed, or the diff timed out: the old text tells which.
    if (typeof output.originalFile !== 'string') return undefined
    const { added, removed } = writeDiff(file, content, output.originalFile)
    return added || removed ? { file, added, removed } : undefined
  }
  if (patch?.length) return { file, ...patchCounts(patch) }
  if (tool === 'Edit' && typeof args.old_string === 'string' && typeof args.new_string === 'string') {
    const { added, removed } = editDiff(file, args.old_string, args.new_string, false)
    return { file, added, removed }
  }
  return undefined
}

/**
 * An MCP tool's name in words, as a row reads it: `mcp__planner__update_plan` is
 * "planner · Update plan". Keep the server id intact to distinguish tools.
 */
export function mcpWords(tool: string): string | undefined {
  const match = /^mcp__(.+?)__(.+)$/.exec(tool)
  if (!match) return undefined
  const [, server, name] = match
  const words = name!.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase()
  return words ? server + ' · ' + words[0]!.toUpperCase() + words.slice(1) : undefined
}

/** Tools that run a subagent: the row shows its type and task, then its totals. */
export const AGENT_TOOLS = new Set(['Agent', 'Task'])

const whole = (value: unknown) => (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined)

/** 34.2k, 1.2M: the way Claude Code writes token counts. */
function tokens(count: number) {
  if (count >= 1_000_000) return `${Number((count / 1_000_000).toFixed(1))}M`
  if (count >= 1_000) return `${Number((count / 1_000).toFixed(1))}k`
  return String(count)
}

function duration(ms: number) {
  const seconds = Math.round(ms / 1000)
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`
}

/** "12 tool uses · 34.2k tokens · 1m 5s", as Claude Code closes an agent's row. */
export function agentTotals(output: Record<string, unknown>): string | undefined {
  const uses = whole(output.totalToolUseCount)
  if (uses === undefined) return undefined
  const spent = whole(output.totalTokens), took = whole(output.totalDurationMs)
  return [uses === 1 ? '1 tool use' : `${uses} tool uses`, ...(spent !== undefined ? [`${tokens(spent)} tokens`] : []),
    ...(took !== undefined ? [duration(took)] : [])].join(' · ')
}

export function toolStep(sessionId: string, stepId: string, tool: string, status: Status,
  input?: unknown, result?: unknown): Step {
  const args = record(input)
  const output = record(result)
  let title = tool
  let subject = ''
  switch (tool) {
    case 'Read': case 'Edit': case 'Write':
      subject = line(args.file_path)
      if (status === 'done' && tool === 'Edit') title = 'Edited'
      if (status === 'done' && tool === 'Write') title = 'Wrote'
      break
    case 'Bash':
      title = status === 'done' ? 'Ran' : 'Run'
      subject = line(args.command)
      break
    case 'Glob': case 'Grep':
      title = status === 'done' ? 'Searched' : 'Search'
      subject = line(args.pattern)
      break
    case 'Agent': case 'Task':
      title = (line(args.subagent_type) || 'Agent') + ':'
      subject = line(args.description)
      break
    case SEND_TOOL: {
      const files = namedFiles(args)
      title = status === 'done' ? 'Sent' : 'Send'
      subject = files.length === 1 ? line(fileName(files[0]!)) : files.length ? `${files.length} files` : ''
      break
    }
  }
  // Only counts from known result schemas stream to the phone. stdout, file
  // contents, diffs and error bodies go only to a phone that opens the row
  // (step.get, views/step-detail.ts); unknown tools' payloads never do.
  const files = (tool === 'Grep' || tool === 'Glob') && status === 'done' ? output.numFiles : undefined
  const change = status === 'done' ? changeOf(tool, args, output) : undefined
  const detail = typeof files === 'number' && Number.isSafeInteger(files) && files >= 0
    ? files + (files === 1 ? ' file' : ' files')
    : change ? `+${change.added} −${change.removed}`
    : AGENT_TOOLS.has(tool) && status === 'done' ? agentTotals(output) : undefined
  // Afar's own browser tools read as a sentence, even before their input arrives.
  const browser = browserTool(tool)
  const text = browser ? browserText(browser, status, args, stepId) : subject ? title + ' ' + subject : mcpWords(tool) ?? tool
  // The subagent it started, as its result names it (a background launch's too), so a phone can open it.
  const agentId = AGENT_TOOLS.has(tool) && typeof output.agentId === 'string' && output.agentId ? output.agentId : undefined
  // Files Claude sent the person, once delivered: a phone draws them as a card (paths made absolute in files/sent.ts).
  const sent = tool === SEND_TOOL && status === 'done' ? sentOf(args) : undefined
  return { v: 1, type: 'step.update', sessionId, stepId, tool, status,
    text, ...(detail !== undefined && { detail }), ...(change && { change }), ...(agentId && { agentId }), ...(sent && { sent }) }
}
