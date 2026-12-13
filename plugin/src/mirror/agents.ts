import type { Message } from '../vendor/deps.js'
import { userPieces } from '../views/notes'
import { withoutEngineBlocks } from '../views/task-notices'
import { agentTotals, toolStep } from '../views/tool'

// What the mirror keeps of each subagent the main conversation launched, and of
// the agents those launch: its task, its steps, what it says now and its report.
// Kept per session while this process runs, from its start until it ends and a
// while after, across the turns that follow: a background agent outlives the
// turn that launched it. Phones get the list (`agents.update`) and open one
// agent at a time (`agent.get`), so the steps go out only to a phone that looks.

type Detail = Extract<Message, { type: 'agent.detail' }>
type Entry = Extract<Message, { type: 'agents.update' }>['agents'][number]
type Step = Detail['steps'][number]
type Block = NonNullable<Detail['blocks']>[number]
export type AgentStatus = 'running' | 'done' | 'failed' | 'stopped'

/** Steps kept per agent for a phone to open: the newest. */
export const STEPS_KEPT = 200
/** The most of a prompt, the text streaming now and a report kept here; the terminal keeps the rest. */
export const TEXT_KEPT = 16_000
/** What an answer carries unless the phone asks for the whole (`isFull`): the head of a prompt and a report, the end of the text. */
export const SHORT = { prompt: 1_200, text: 1_200, report: 3_000 } as const
/** Blocks kept per agent (what it said, thought and was sent between its steps): the newest. */
export const BLOCKS_KEPT = 120
/** The head of a block an answer carries; the whole comes when a phone opens it (`step.get`). */
export const BLOCK_SHORT = { thinking: 280, text: 2_000, message: 2_000 } as const
/** The head of a command kept beside its description. */
const COMMAND_KEPT = 1_000
/** Tools whose `description` reads better than their command, as Claude Desktop shows them. */
const DESCRIBED = new Set(['Bash', 'PowerShell'])
/** Ended agents kept per session, the newest; the list shows fewer. */
const ENDED_KEPT = 30
const LISTED_ENDED = 8
const LISTED_MOST = 20

type Row = Extract<Message, { type: 'step.update' }>
type Kept = Step & { rev: number }
type KeptBlock = Block & { rev: number }
export type AgentRecord = {
  agentId: string
  /** The Agent call that started it (its row on the phones for one the main loop started). */
  stepId: string
  /** The main conversation's Agent row it reports under. */
  rowId: string
  parentAgentId?: string
  description: string
  subagentType?: string
  model?: string
  prompt: string
  isBackground: boolean
  startedAt: number
  endedAt?: number
  status: AgentStatus
  uses: number
  line?: string
  durationMs?: number
  /** Claude Code's own totals, from the Agent call's result, where it gave them. */
  totals?: string
  steps: Map<string, Kept>
  /** The block it streams now: a new block starts it over. */
  text: string
  textBlock?: string
  report?: string
  /**
   * Its Agent row as phones last got it, for one launched in the background: the transcript shows that call
   * answered at once, so a history page is followed by this.
   */
  row?: Row
  /** What it said, thought and was sent, by id, in the order each began. */
  blocks: Map<string, KeptBlock>
  /** The place the next step or block takes (`seq`). */
  seq: number
  /** Counts every change; a phone asks for what changed after the `rev` it holds. */
  rev: number
  textRev: number
  reportRev: number
}

const books = new Map<string, Map<string, AgentRecord>>()

function book(sessionId: string) {
  let agents = books.get(sessionId)
  if (!agents) books.set(sessionId, agents = new Map())
  return agents
}

export function agentOf(sessionId: string, agentId: string): AgentRecord | undefined {
  return books.get(sessionId)?.get(agentId)
}

/** A mirror that closes (hidden, ended) keeps nothing of its agents. */
export function forgetAgents(sessionId: string) {
  books.delete(sessionId)
}

const head = (text: string, most: number) => (text.length > most ? text.slice(0, most) : text)
const tail = (text: string, most: number) => (text.length > most ? text.slice(-most) : text)

/** An agent started (or a resting one resumed under its id). */
export function agentSpawned(sessionId: string, spawn: Pick<AgentRecord, 'agentId' | 'stepId' | 'rowId' | 'parentAgentId' |
  'description' | 'subagentType' | 'model' | 'prompt' | 'isBackground' | 'startedAt'>): AgentRecord {
  const agents = book(sessionId)
  const known = agents.get(spawn.agentId)
  if (known) {
    // Woken again: it runs, keeping what it did.
    known.status = 'running'
    known.endedAt = undefined
    known.rev++
    return known
  }
  const made: AgentRecord = {
    ...spawn, prompt: head(spawn.prompt, TEXT_KEPT), status: 'running', uses: 0, steps: new Map(), text: '',
    blocks: new Map(), seq: 0, rev: 1, textRev: 0, reportRev: 0,
  }
  agents.set(spawn.agentId, made)
  prune(agents)
  return made
}

/**
 * An agent the mirror's start found in the engine and not here (mirror/recover.ts): a reload of the mod starts this
 * module empty while the session's agents work on. Kept as if watched since its spawn, unless a live event already
 * brought it back. False when it was known.
 */
export function agentRecovered(sessionId: string, agent: AgentRecord): boolean {
  const agents = book(sessionId)
  if (agents.has(agent.agentId)) return false
  agents.set(agent.agentId, agent)
  prune(agents)
  return true
}

/** The agent the main conversation launched that `agent` reports under: itself, or for a nested one its top. */
export function topAgentOf(sessionId: string, agent: AgentRecord): AgentRecord | undefined {
  if (!agent.parentAgentId) return agent
  for (const other of books.get(sessionId)?.values() ?? []) if (!other.parentAgentId && other.rowId === agent.rowId) return other
  return undefined
}

/** A run of a known agent starts again (a message woke it): it is running. */
export function agentResumed(sessionId: string, agentId: string) {
  const agent = agentOf(sessionId, agentId)
  if (!agent || agent.status === 'running') return false
  agent.status = 'running'
  agent.endedAt = undefined
  agent.rev++
  return true
}

/**
 * One of its tool calls, opened or answered: kept by id in the order they started (an answer keeps its
 * place, as phones show it), the newest STEPS_KEPT, each opened one counted once.
 */
export function agentStep(agent: AgentRecord, step: Step) {
  const rev = ++agent.rev
  const previous = agent.steps.get(step.stepId)
  if (!previous) agent.uses++
  const { rev: _rev, ...before } = previous ?? { rev: 0 }
  agent.steps.set(step.stepId, { ...before, ...step, seq: previous?.seq ?? agent.seq++, rev })
  if (agent.steps.size > STEPS_KEPT) agent.steps.delete(agent.steps.keys().next().value!)
}

/** Text it streams; `block` tells one block from the next, which starts the text over. */
export function agentText(agent: AgentRecord, block: string, text: string) {
  if (agent.textBlock !== block) {
    agent.textBlock = block
    agent.text = ''
  }
  agent.text = tail(agent.text + text, TEXT_KEPT)
  agentWords(agent, block, 'text', text)
  agent.textRev = agent.rev
}

/** Words or thinking it streams, kept as a block in its place among the steps: a new id starts the next block. */
export function agentWords(agent: AgentRecord, blockId: string, kind: 'text' | 'thinking', text: string) {
  const rev = ++agent.rev
  const held = agent.blocks.get(blockId)
  if (held) {
    held.text = head(held.text + text, TEXT_KEPT)
    held.rev = rev
    return
  }
  keepBlock(agent, { blockId, kind, text: head(text, TEXT_KEPT), seq: agent.seq++, rev })
}

/** A message sent to it while it worked: from the main conversation, or another agent. */
export function agentMessage(agent: AgentRecord, blockId: string, text: string, from: 'main' | 'peer', at: number) {
  if (!text || agent.blocks.has(blockId)) return
  keepBlock(agent, { blockId, kind: 'message', text: head(text, TEXT_KEPT), seq: agent.seq++, at, from, rev: ++agent.rev })
}

function keepBlock(agent: AgentRecord, block: KeptBlock) {
  agent.blocks.set(block.blockId, block)
  if (agent.blocks.size > BLOCKS_KEPT) agent.blocks.delete(agent.blocks.keys().next().value!)
}

// How the engine hands a running agent what was sent to it (2.1.335): who sent it, the words, then its advice.
const SENT = /^The (coordinator|user|[\w -]{1,40}?) sent (?:a|a new) message while you were working:\n([\s\S]*?)(?:\n\n(?:Address this before completing your current task\.|This is how Claude Code surfaces[^\n]*))?$/
const REMINDER_TAGS = /<\/?system-reminder\b[^>]*>/g

/** The words of a message delivered to a running agent, without the engine's wrapper; who sent it where the frame says. */
export function sentWords(raw: string): { text: string; from?: 'main' | 'peer' } {
  const inner = raw.replace(REMINDER_TAGS, '').trim()
  const framed = SENT.exec(inner)
  if (!framed) return { text: inner }
  return { text: framed[2]!.trim(), from: framed[1] === 'coordinator' || framed[1] === 'user' ? 'main' : 'peer' }
}

/**
 * A command's step as Claude Desktop reads it: its description, the command itself kept to open on a tap.
 * Other tools, and a command with no description, read as before.
 */
export function describedStep(step: Step, tool: string, input: unknown): Step {
  const args = input && typeof input === 'object' ? input as Record<string, unknown> : {}
  const said = typeof args.description === 'string' ? args.description.trim().split(/\r?\n/, 1)[0]!.slice(0, 200) : ''
  if (!DESCRIBED.has(tool) || !said || typeof args.command !== 'string') return step
  return { ...step, text: said, command: head(args.command, COMMAND_KEPT) }
}

/** Its run ended: how, what it reported, and what it took. */
export function agentEnded(agent: AgentRecord, end: { reason: string; answer: string; durationMs: number }, at: number) {
  agent.status = end.reason === 'answer' ? 'done' : end.reason === 'aborted' ? 'stopped' : 'failed'
  agent.endedAt = at
  if (end.answer) {
    agent.report = head(end.answer, TEXT_KEPT)
    agent.reportRev = agent.rev + 1
  }
  agent.durationMs = (agent.durationMs ?? 0) + end.durationMs
  agent.rev++
}

/**
 * "12 tool uses · 34.2k tokens · 3m 5s": Claude Code's own where its Agent call gave them, else counted here,
 * without tokens: a turn's usage sums every request, which is not the figure Claude Code shows.
 */
export function totalsOf(agent: AgentRecord): string | undefined {
  return agent.totals ?? agentTotals({ totalToolUseCount: agent.uses, totalDurationMs: agent.durationMs })
}

/** Ended agents past ENDED_KEPT go, the oldest first, with the agents they started. */
function prune(agents: Map<string, AgentRecord>) {
  const ended = [...agents.values()].filter(a => a.status !== 'running' && !a.parentAgentId)
    .sort((a, b) => (a.endedAt ?? 0) - (b.endedAt ?? 0))
  for (const old of ended.slice(0, Math.max(0, ended.length - ENDED_KEPT))) {
    for (const [id, agent] of agents) if (agent.rowId === old.rowId) agents.delete(id)
  }
}

/** The rows of agents launched in the background, as phones last got them. */
export function launchedRows(sessionId: string): Row[] {
  return [...books.get(sessionId)?.values() ?? []].flatMap(agent => (agent.row ? [agent.row] : []))
}

/** Agents the main conversation launched that still work. */
export function workingAgents(sessionId: string): number {
  let count = 0
  for (const agent of books.get(sessionId)?.values() ?? []) if (!agent.parentAgentId && agent.status === 'running') count++
  return count
}

/** The list phones show: every working agent the main conversation launched, then the latest ended ones. */
export function agentsList(sessionId: string): Entry[] {
  const top = [...books.get(sessionId)?.values() ?? []].filter(a => !a.parentAgentId)
  const running = top.filter(a => a.status === 'running').sort((a, b) => a.startedAt - b.startedAt)
  const ended = top.filter(a => a.status !== 'running').sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0)).slice(0, LISTED_ENDED)
  return [...running, ...ended].slice(0, LISTED_MOST).map(entryOf)
}

function entryOf(agent: AgentRecord): Entry {
  const totals = agent.status === 'running' ? undefined : totalsOf(agent)
  return {
    agentId: agent.agentId, stepId: agent.stepId, description: agent.description, status: agent.status,
    startedAt: agent.startedAt, uses: agent.uses,
    ...(agent.subagentType && { subagentType: agent.subagentType }),
    ...(agent.line && { line: agent.line }),
    ...(agent.isBackground && { isBackground: true }),
    ...(agent.endedAt !== undefined && { endedAt: agent.endedAt }),
    ...(totals && { totals }),
  }
}

type Answer = Omit<Detail, 'v' | 'type' | 'sessionId'>

/**
 * What a phone gets when it opens the agent: all of it the first time, then
 * only what changed after `since`. Long texts are cut to SHORT unless the
 * phone asks for the whole (`isFull`), and `cut` says which were.
 */
export function agentAnswer(agent: AgentRecord, since = 0, isFull = false): Answer {
  const isFirst = since === 0 || isFull
  const cut: string[] = []
  const shortened = (name: 'prompt' | 'text' | 'report', text: string, fromEnd = false) => {
    const most = isFull ? TEXT_KEPT : SHORT[name]
    if (text.length > most || (name !== 'text' && text.length >= TEXT_KEPT)) cut.push(name)
    return fromEnd ? tail(text, most) : head(text, most)
  }
  const steps = [...agent.steps.values()].filter(step => isFirst || step.rev > since).map(({ rev: _rev, ...step }) => step)
  const blocks = [...agent.blocks.values()].filter(block => isFirst || block.rev > since).map(blockOut)
  const totals = agent.status === 'running' ? undefined : totalsOf(agent)
  return {
    agentId: agent.agentId, rev: agent.rev, status: agent.status, steps,
    description: agent.description,
    ...(agent.subagentType && { subagentType: agent.subagentType }),
    ...(agent.model && { model: agent.model }),
    ...(isFirst && agent.prompt && { prompt: shortened('prompt', agent.prompt) }),
    ...((isFirst || agent.textRev > since) && agent.text && { text: shortened('text', agent.text, true) }),
    ...((isFirst || agent.reportRev > since) && agent.report && { report: shortened('report', agent.report) }),
    ...(totals && { totals }),
    startedAt: agent.startedAt,
    ...(agent.endedAt !== undefined && { endedAt: agent.endedAt }),
    ...(cut.length && { cut }),
    ...(blocks.length && { blocks }),
  }
}

/** A block as an answer carries it: its head, marked cut when the computer holds more. */
function blockOut({ rev: _rev, ...block }: KeptBlock): Block {
  const most = BLOCK_SHORT[block.kind as keyof typeof BLOCK_SHORT] ?? BLOCK_SHORT.text
  return block.text.length > most ? { ...block, text: block.text.slice(0, most), isCut: true } : block
}

/** One of an agent's blocks whole, as this process holds it: what a phone opens to read past the head. */
export function heldBlock(agent: AgentRecord, blockId: string): { text: string; truncated: boolean } | undefined {
  const block = agent.blocks.get(blockId)
  return block && { text: block.text, truncated: block.text.length >= TEXT_KEPT }
}

type Use = { tool_use_id: string; tool: string; input: Record<string, unknown>; result?: unknown; text?: string; isError?: true; agentId?: string }
type TranscriptRow = { role: string; text: string; toolUses: readonly Use[] }
/** A message of the agent's conversation in the Messages API form, blocks intact (`{ as: 'api' }`). */
export type ApiTurn = { role: string; content: readonly { type: string; [field: string]: unknown }[] }

/** A block read from the transcript: named by its place, so a phone can ask for it again whole. */
const historyId = (message: number, block: number) => `h:${message}:${block}`

/** What one block of the API form shows in the agent's view; none for what it does not. */
function apiBlock(message: ApiTurn, index: number, block: ApiTurn['content'][number]): Omit<Block, 'blockId' | 'seq'> | undefined {
  const words = typeof block.text === 'string' ? block.text : typeof block.thinking === 'string' ? block.thinking : ''
  if (message.role === 'assistant') {
    return (block.type === 'text' || block.type === 'thinking') && words.trim() ? { kind: block.type, text: words } : undefined
  }
  if (block.type !== 'text' || !words.trim()) return undefined
  // Sent while it worked, framed by the engine; or the words that woke it again, a user turn of their own after its first.
  const sent = sentWords(words)
  if (sent.from) return { kind: 'message', text: sent.text, from: sent.from }
  const isOwnTurn = index > 0 && !message.content.some(b => b.type === 'tool_result')
  const said = isOwnTurn ? userPieces(withoutEngineBlocks(words)).find(piece => piece.kind === 'prompt') : undefined
  return said && 'text' in said ? { kind: 'message', text: said.text, from: 'main' } : undefined
}

/** One block of an agent this process did not watch, whole, by its place in the API form. */
export function blockFromApi(api: readonly ApiTurn[], blockId: string): { text: string; truncated: boolean } | undefined {
  const place = /^h:(\d+):(\d+)$/.exec(blockId)
  const message = place ? api[Number(place[1])] : undefined
  const block = message?.content[Number(place![2])]
  const shown = message && block ? apiBlock(message, Number(place![1]), block) : undefined
  return shown && { text: head(shown.text, TEXT_KEPT), truncated: shown.text.length > TEXT_KEPT }
}

/**
 * An agent this process did not watch (it ran before the mirror started, or
 * in another process), read from its own transcript: its prompt, its steps,
 * and its last words as the report once it answered with no call left open.
 */
export function answerFromRows(agentId: string, rows: readonly TranscriptRow[], isFull = false, api?: readonly ApiTurn[]): Answer {
  const { description: _description, startedAt: _startedAt, ...answer } = agentAnswer(recordFromRows(agentId, rows, api), 0, isFull)
  return answer
}

/**
 * An agent as its own transcript tells it: its prompt, its steps and what it said in order, its last words as the
 * report once it answered with no call left open. The record and its steps stand at `rev`; its blocks at 1, as a
 * block read here is named by its place (`h:`), not by the id a phone that watched it live holds: it goes to a phone
 * that opens the agent anew, never as a change to one that held it, which would show it twice. The rest (its row,
 * its task, how it runs) is the caller's to fill.
 */
export function recordFromRows(agentId: string, rows: readonly TranscriptRow[], api?: readonly ApiTurn[], rev = rows.length): AgentRecord {
  const steps: Kept[] = []
  const blocks: KeptBlock[] = []
  let seq = 0
  const addStep = (use: Use) => {
    const status = use.isError ? 'failed' : use.result !== undefined || use.text !== undefined ? 'done' : 'running'
    const { stepId, text, tool, detail, change, agentId: started } = toolStep('', use.tool_use_id, use.tool, status, use.input, use.result)
    // The agent an Agent call started, named by the engine while it still runs (2.1.335), else by the call's answer.
    const child = started ?? use.agentId
    const step: Step = { stepId, status, text, ...(tool && { tool }), ...(detail !== undefined && { detail }), ...(change && { change }),
      ...(child && { agentId: child }) }
    steps.push({ ...describedStep(step, use.tool, use.input), ...(api && { seq: seq++ }), rev })
  }
  if (api) {
    // The API form keeps the order of what it said, thought and did; each call's outcome comes from the rows.
    const uses = new Map(rows.flatMap(row => row.toolUses.map(use => [use.tool_use_id, use] as const)))
    api.forEach((message, m) => message.content.forEach((block, b) => {
      if (message.role === 'assistant' && block.type === 'tool_use' && typeof block.id === 'string') {
        const input = block.input && typeof block.input === 'object' ? block.input as Record<string, unknown> : {}
        return addStep(uses.get(block.id) ?? { tool_use_id: block.id, tool: typeof block.name === 'string' ? block.name : '', input })
      }
      const shown = apiBlock(message, m, block)
      if (shown) blocks.push({ ...shown, text: head(shown.text, TEXT_KEPT), blockId: historyId(m, b), seq: seq++, rev: 1 })
    }))
  } else {
    for (const row of rows) for (const use of row.toolUses) addStep(use)
  }
  const last = rows.at(-1)
  const isAnswered = last?.role === 'assistant' && !last.toolUses.length
  const prompt = rows.find(row => row.role === 'user')?.text ?? ''
  const report = isAnswered && last.text ? head(last.text, TEXT_KEPT) : undefined
  return {
    agentId, stepId: '', rowId: '', description: '', prompt: head(prompt, TEXT_KEPT), isBackground: false, startedAt: 0,
    status: isAnswered ? 'done' : 'running', uses: steps.length, steps: new Map(steps.slice(-STEPS_KEPT).map(step => [step.stepId, step])),
    blocks: new Map(blocks.slice(-BLOCKS_KEPT).map(block => [block.blockId, block])), seq,
    text: '', ...(report && { report }), rev, textRev: 0, reportRev: report ? rev : 0,
  }
}
