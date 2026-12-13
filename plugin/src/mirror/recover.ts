import type { EngineInterface } from 'claude-code'
import { recentRows, sessionFacts, type Row } from '../compat/session'
import type { Message } from '../vendor/deps.js'
import { agentApi, agentRows } from '../views/step-detail'
import { AGENT_TOOLS, agentTotals, toolStep } from '../views/tool'
import {
  agentRecovered, recordFromRows, TEXT_KEPT, totalsOf, workingAgents, type AgentRecord, type AgentStatus, type ApiTurn,
} from './agents'
import { backgroundRestored, keepBackground, keptBackground, shareBackground } from './background'
import { isLaunched, type StreamContext } from './stream'

// What a mirror that starts finds still at work in its session, which this
// module's memory does not hold. A reload of the mod (/reload-plugins, a new
// build, a lost hooks worker) runs register and session.start again with every
// module variable new, while the session's subagents and background commands
// run on; a move to another relay, and a hide then a show, start a mirror empty
// too. The agents come back from the engine's own list (`$.agent.list()`), each
// tied by the main transcript to the Agent call that launched it and filled from
// its own transcript; the background commands from the copy background.ts keeps
// in `$.state`, less those the transcript says ended meanwhile. Phones then get
// the list and the summary's counts at once, and live events carry each on
// (mirror/stream.ts takes up a background agent's row when it is next heard).

/** One agent as `$.agent.list()` gives it on every build from 2.1.287; 2.1.335 adds `kind`, `startTime` and `model`. */
type Listed = { id: string; description: string; type: string; status: string; parentId?: string; kind?: string; startTime?: number
  model?: string }
/** A tool call in a transcript; on an Agent call 2.1.335 names the agent it started, even while it runs. */
type Use = Row['toolUses'][number] & { agentId?: string }
/** An agent to bring back: what the engine says of it, the call that launched it, and the main conversation's row it reports under. */
type Found = { info: Listed; call?: Use; rowId: string; parentAgentId?: string }
type Read = { found: Found; rows: Row[]; api?: ApiTurn[] }
type StepRow = Extract<Message, { type: 'step.update' }>

/** Main transcript rows searched for the calls that launched the agents, and for notices of tasks that ended. */
const RECENT_ROWS = 2000
/** Ended agents the main conversation launched that come back: no more than the list phones show (agents.ts). */
const ENDED_MOST = 8
/** How deep nested agents are followed; the engine's own cap is lower. */
const DEPTH_MOST = 8

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
const word = (value: unknown) => (typeof value === 'string' ? value : '')

/** The session's agents, or none where the engine refuses the call. */
async function listAgents($: EngineInterface): Promise<Listed[]> {
  try {
    return await $.agent.list()
  } catch {
    return []
  }
}

/** A subagent: a teammate reads as ended once its Agent call answers, so the mirror lists none as working. */
const isSubagent = (agent: Listed) => agent.kind !== 'in_process_teammate' && agent.type !== 'teammate'

/** The engine's word on an agent as the mirror reads it: still at work (held, or between steps), or ended and how. */
function statusOf(status: string): AgentStatus {
  switch (status) {
    case 'pending': case 'running': case 'waiting': case 'paused': return 'running'
    case 'failed': return 'failed'
    case 'killed': return 'stopped'
    default: return 'done'
  }
}

/** The Agent calls among some rows, by the agent each started: as the engine names it on the call, else as its answer does. */
function agentCalls(rows: readonly Row[]): Map<string, Use> {
  const calls = new Map<string, Use>()
  for (const row of rows) {
    for (const use of row.toolUses as Use[]) {
      const agentId = AGENT_TOOLS.has(use.tool) ? use.agentId || word(record(use.result).agentId) : ''
      if (agentId) calls.set(agentId, use)
    }
  }
  return calls
}

/** The agents the main conversation launched that come back: every one still working, then the newest that ended. */
function launched(agents: readonly Listed[], calls: Map<string, Use>): Found[] {
  const top = agents.filter(agent => !agent.parentId && calls.has(agent.id))
  const working = top.filter(agent => statusOf(agent.status) === 'running')
  const ended = top.filter(agent => statusOf(agent.status) !== 'running')
    .sort((a, b) => (b.startTime ?? 0) - (a.startTime ?? 0)).slice(0, ENDED_MOST)
  return [...working, ...ended].map(info => ({ info, call: calls.get(info.id)!, rowId: calls.get(info.id)!.tool_use_id }))
}

/** An agent's own transcript, both forms; nothing where a read is refused. */
async function transcriptOf($: EngineInterface, found: Found): Promise<Read> {
  const [rows, api] = await Promise.all([agentRows($, found.info.id).catch(() => []), agentApi($, found.info.id).catch(() => undefined)])
  return { found, rows, ...(api && { api }) }
}

/**
 * The agents to bring back, each with its transcript: those the main conversation launched, then, a level at a time,
 * the ones they launched that still work, found by the calls in their parent's transcript.
 */
async function readAgents($: EngineInterface, agents: readonly Listed[], mainRows: readonly Row[]): Promise<Read[]> {
  const read: Read[] = []
  let level = launched(agents, agentCalls(mainRows))
  for (let depth = 0; level.length && depth < DEPTH_MOST; depth++) {
    const heard = await Promise.all(level.map(found => transcriptOf($, found)))
    read.push(...heard)
    level = heard.flatMap(({ found, rows }) => {
      const calls = agentCalls(rows)
      return agents.filter(agent => agent.parentId === found.info.id && statusOf(agent.status) === 'running')
        .map(info => ({ info, call: calls.get(info.id), rowId: found.rowId, parentAgentId: found.info.id }))
    })
  }
  return read
}

/**
 * What it is doing, as the list and its row read it while it works: its latest call, then how many it made
 * (stream.ts builds the same line from each call as it opens).
 */
function lineOf(agent: AgentRecord, rows: readonly Row[]): string | undefined {
  const last = rows.flatMap(row => row.toolUses).at(-1)
  if (!last) return undefined
  const doing = toolStep('', last.tool_use_id, last.tool, 'running', last.input).text
  return agent.uses > 1 ? `${doing} · ${agent.uses} tool uses` : doing
}

/** A background agent's row as phones would last have got it: its launch, what it does now or how it ended, its edits. */
function launchRow(sessionId: string, call: Use, agent: AgentRecord): StepRow {
  const done = toolStep(sessionId, call.tool_use_id, call.tool, 'done', call.input, call.result)
  const edits = [...agent.steps.values()].flatMap(step => (step.change ? [{ stepId: step.stepId, ...step.change }] : []))
  const totals = agent.status === 'running' ? undefined : totalsOf(agent)
  const now = agent.status === 'running'
    ? { ...(agent.line && { detail: agent.line }) }
    : { status: agent.status === 'done' ? 'done' : 'failed', ...(totals && { detail: totals }) }
  return { ...done, agentId: agent.agentId, ...now, ...(edits.length && { edits }) }
}

/** The record of one agent brought back, as if this process had watched it since its spawn. */
function recovered(sessionId: string, { found, rows, api }: Read, status: string, rev: number): AgentRecord {
  const { info, call } = found
  const input = record(call?.input)
  const base = recordFromRows(info.id, rows, api, rev)
  const subagentType = info.type || word(input.subagent_type)
  const totals = agentTotals(record(call?.result))
  const agent: AgentRecord = {
    ...base, stepId: call?.tool_use_id ?? '', rowId: found.rowId, ...(found.parentAgentId && { parentAgentId: found.parentAgentId }),
    description: info.description || word(input.description), ...(subagentType && { subagentType }), ...(info.model && { model: info.model }),
    prompt: word(input.prompt).slice(0, TEXT_KEPT) || base.prompt,
    isBackground: isLaunched(call?.result) || input.run_in_background === true,
    // A build that gives no start time: when it was found, the nearest this process can say.
    startedAt: info.startTime ?? Date.now(),
    status: statusOf(status),
    ...(totals && { totals }),
  }
  const line = agent.status === 'running' ? lineOf(agent, rows) : undefined
  if (line) agent.line = line
  if (agent.isBackground && !agent.parentAgentId && call) agent.row = launchRow(sessionId, call, agent)
  return agent
}

/**
 * Brings back the session's agents and background commands a mirror that starts does not hold, and tells the
 * phones. `isCurrent` is false once this mirror closed meanwhile: nothing is kept then. Every record stands at a
 * revision above any a phone holds from the one a reload dropped (counted from 1), so its next ask gets every step.
 */
export async function recoverWork($: EngineInterface, c: StreamContext, isCurrent: () => boolean): Promise<void> {
  const [listed, tasks] = await Promise.all([listAgents($).then(agents => agents.filter(isSubagent)), keptBackground($, c.sessionId)])
  // A session that starts has nothing to bring back: its transcript is not read for it.
  if (!listed.length && !tasks.length) return
  const mainRows = await recentRows($, RECENT_ROWS).catch((): Row[] => [])
  const read = await readAgents($, listed, mainRows)
  // How each stands now: one may have ended while the transcripts were read.
  const now = new Map((read.length ? await listAgents($) : []).map(agent => [agent.id, agent.status]))
  if (!isCurrent()) return
  const rev = Date.now()
  let isChanged = false
  for (const agent of read) {
    isChanged = agentRecovered(c.sessionId, recovered(c.sessionId, agent, now.get(agent.found.info.id) ?? agent.found.info.status, rev)) ||
      isChanged
  }
  const isRestored = backgroundRestored(c.sessionId, tasks, mainRows, Date.now())
  // The copy follows what the transcript ended, so the next start has less to settle.
  if (isRestored) keepBackground($, c.sessionId)
  if (isChanged || isRestored) shareBackground(c)
  if (workingAgents(c.sessionId)) await rereadBusy($, c, isCurrent)
}

/**
 * The engine says busy while a background agent runs too (2.1.335), and the mirror started on that word as working.
 * Given again now that the agents are counted, it reads as setStatus reads every busy: with no main turn heard, the
 * agents' work, so the session is idle with its agents listed.
 */
async function rereadBusy($: EngineInterface, c: StreamContext, isCurrent: () => boolean) {
  const facts = await sessionFacts($).catch(() => undefined)
  if (facts?.state?.status === 'busy' && isCurrent()) c.setStatus('working')
}
