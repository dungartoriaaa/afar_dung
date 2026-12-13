import type { EngineInterface, On } from 'claude-code'
import type { MirrorLink } from './link'
import { blockId, rememberPrompt, writtenPrompt, type PromptSource } from '../views/history'
import { unframed } from '../views/prompt'
import { midTurnWords, noticeNote, notes, taskNote, typedWords, userPieces, type Piece } from '../views/notes'
import { taskNotices, withoutEngineBlocks } from '../views/task-notices'
import { replyEnd } from '../views/reply'
import { noteOnComputer, takeSender } from './notices'
import { keepDetail, stepDetail } from '../views/step-detail'
import { AGENT_TOOLS, toolStep } from '../views/tool'
import {
  agentEnded, agentMessage, agentOf, agentSpawned, agentStep, agentText, agentWords, describedStep, sentWords, topAgentOf, totalsOf,
  workingAgents, type AgentRecord,
} from './agents'
import { imageRef, imagesIn, type Image } from '../views/images'
import { shotRef } from '../views/shots'
import { withSentFiles } from '../files/sent'
import { agentsUpdate, backgroundCall, backgroundTaskEnded, keepBackground, releaseShells, trackShell, workingBackground } from './background'
import { effortLevel } from './effort'
import { commandLineKey, isComponentCommand, ownCommandOf, ownCommandOutput, type OwnCommand } from './own-commands'
import { endTasks } from './tasks'
import { failureLine, failureNote, failureOf, refusalLine, refusalNote, refusalOf, type TurnFailure } from '../views/turn-failure'
import type { Message } from '../vendor/deps.js'

type Step = Extract<Message, { type: 'step.update' }>
type AgentEdit = NonNullable<Step['edits']>[number]
/** A row as `session.append` keeps it: how the transcript files it, and its blocks. */
type AppendedRow = { type: string; name?: string; content: { type: string; text?: unknown }[] }
function rowText(message: AppendedRow) {
  return message.content.flatMap(b => (b.type === 'text' && typeof b.text === 'string' ? [b.text] : [])).join('\n')
}
/** What the person's row shows: their prompt or a command. */
type Said = Extract<Piece, { kind: 'prompt' | 'command' }>
const isSaid = (piece: Piece): piece is Said => piece.kind === 'prompt' || piece.kind === 'command'

/** Origins of what the engine delivers on its own (PromptOrigin), never words the person typed. */
const ENGINE_ORIGINS = new Set(['task-notification', 'scheduled-trigger', 'peer', 'peer-send-message', 'projects-relay', 'channel',
  'coordinator', 'observer', 'observer-activity', 'auto-continuation', 'unclassified'])

const REMINDER = /<system-reminder\b[^>]*>[\s\S]*?<\/system-reminder(?:\s[^>]*)?>/g

/** A delivery's words without what the engine added for the model: its blocks, and its mid-turn frame. */
function spoken(raw: string): string {
  // The whole text one frame, bare or in a reminder, whatever reminders Desktop sent inside it ahead of the words.
  const whole = midTurnWords(raw)
  if (whole !== undefined) return whole.trim()
  const rest = withoutEngineBlocks(raw).trim()
  if (rest) return (midTurnWords(rest) ?? rest).trim()
  // Nothing outside the blocks: the person's words may be a mid-turn frame inside a reminder (2.1.337, `sentAs: "system"`).
  for (const [block] of raw.matchAll(REMINDER)) {
    const words = midTurnWords(block)?.trim()
    if (words) return words
  }
  return ''
}

/** Words compared without the engine's image placeholders and spacing. */
const plain = (text: string) => text.replace(/\[Image #\d+\]/g, '').replace(/\s+/g, ' ').trim()

export { history } from '../views/history'

export interface StreamContext {
  sessionId: string
  link: MirrorLink
  setStatus(status: 'working' | 'idle'): void
  setTurn(turnId: string | undefined, from?: 'phone' | 'computer'): void
  /** No main turn runs and the session reads idle: what the transcript ends with is over. */
  isTurnOver?(): boolean
  /** A row phones show for the running turn (its prompt, or one it took in mid-turn): a stop naming it is meant for this turn. */
  turnRow?(rowId: string): void
  notify?(kind: 'done' | 'error', text: string): void
  /** The turn died on a rate limit: phones learn it stopped on a full plan window. */
  limitStopped?(): Promise<void>
  /** A key in this terminal's prompt box: the person is at the computer. */
  typed?(): void
  /** A message of the person's, typed here or on a phone, as it is submitted. */
  personSpoke?(): void
  /** The end of Claude's answer, carried by the summary the turn's end sends. */
  setLastReply?(text: string): void
  /** What the turn changed in all, or nothing; carried the same way. */
  setLastChanges?(changes: ChangeTotals | undefined): void
  /** How many agents the main conversation launched still work, for the session's summary. */
  setAgents?(count: number): void
  /** How many commands it left running in the background still run (mirror/background.ts), for the summary too. */
  setBackground?(count: number): void
  /** The level the main loop's step asks the model to think at; none on a model without effort, or for a budget. */
  setEffort?(level: string | undefined): void
  /** A terminal mode change published by the engine, including Shift+Tab at an idle prompt. */
  engineMode?(mode: string): void
  /** Runs `run` after `ms`: what changes often goes out gathered. Without it, at once. */
  after?(ms: number, run: () => void): { cancel(): void }
}

/** The least time between two lists of agents sent for a new line alone, within a phone's 100 ms; a start or an end goes at once. */
export const AGENTS_PACE_MS = 100

/** An Agent call that answered at once, its agent working on in the background (or remotely). */
export function isLaunched(result: unknown): boolean {
  const status = result && typeof result === 'object' ? (result as { status?: unknown }).status : undefined
  return status === 'async_launched' || status === 'remote_launched'
}

/** One of a subagent's steps as phones open it: a row's fields, without the row's envelope. */
function agentStepOf(row: Step) {
  return { stepId: row.stepId, status: row.status, text: row.text, ...(row.tool && { tool: row.tool }),
    ...(row.detail !== undefined && { detail: row.detail }), ...(row.change && { change: row.change }),
    ...(row.agentId && { agentId: row.agentId }) }
}

export type ChangeTotals = { files: number; added: number; removed: number }

function isPhone(origin: { kind: string; name?: string }) {
  return origin.kind === 'plugin' && origin.name === 'afar'
}

/** Typed by the person: at the computer, through Remote Control, or on a phone. */
function isPersonOrigin(origin: { kind: string; name?: string }) {
  return isPhone(origin) || origin.kind === 'composer' || origin.kind === 'bridge'
}

type Pending = {
  text: string
  source: PromptSource
  submittedDuring?: string
  /** The phone that sent it, for the computer's "afar: sent from iPhone". */
  sender?: string
  /** Announced mid-turn, unread when that turn ended: Claude runs it as a following turn. */
  carried?: boolean
  /** Turns started since it was carried; one carried past two is dropped. */
  waited?: number
  /** Typed by the person, at the computer or on a phone; not a notice or a schedule the engine sent. */
  isPerson?: boolean
  /** Images pasted into it, kept until its row is announced. */
  images?: Image[]
}

export function installStream(on: On, accessor: () => StreamContext | undefined) {
  on('state.set', { plugin: 'engine', key: 'mode' }, ($, e, next) => {
    if (typeof e.value === 'string') accessor()?.engineMode?.(e.value)
    return next(e)
  })
  const pending = new Set<Pending>()
  const openTools = new Map<string, string>()
  /**
   * Running Agent rows of the main loop, and how many tools their agents have used. One whose call answered
   * at once (`isLaunched`) stays while its agent works in the background, past the turn that launched it.
   */
  const agentRows = new Map<string, { row: Step; uses: number; line?: string; edits: AgentEdit[]; isLaunched?: boolean }>()
  /** The list of agents waiting to go out, gathered for AGENTS_PACE_MS. */
  let agentsTimer: { cancel(): void } | undefined
  /** Subagents (nested ones too) by id, to the Agent row they report under. */
  const agents = new Map<string, string>()
  /** Agent rows whose end already has its quiet line, so the engine's notice of it adds none. */
  const noted = new Set<string>()
  let active: Pending | undefined
  /**
   * A slash command typed at the computer, shown once its output comes, unless it starts a turn.
   * One a phone ran (`isOwn`) is on the phones already, with its output.
   */
  let command: { rowId: string; text: string; isOwn?: boolean; phone?: OwnCommand } | undefined
  /** Rows of component commands can have the same engine origin regardless of who ran them. */
  const componentRuns: { line: string; isAfar: boolean; phone?: OwnCommand }[] = []
  let previous: StreamContext | undefined
  let delivered = 0
  let nextStep = 0
  /** What this turn's edits changed, its subagents' included; from its turn.start on. */
  let turnChanges: { added: number; removed: number; files: Set<string> } | undefined
  /**
   * The API error StopFailure told of, until its turn ends; or the turn that ended on an error before StopFailure
   * told why, whose line it then fills in. The engine runs StopFailure's hooks without waiting on them.
   */
  let failure: TurnFailure | undefined
  let failedTurn: string | undefined
  function countChange(change: { file: string; added: number; removed: number }) {
    if (!turnChanges) return
    turnChanges.added += change.added
    turnChanges.removed += change.removed
    turnChanges.files.add(change.file)
  }

  /** The session's list of agents to the phones, and how many work to its summary: at once, or gathered while lines change. */
  function shareAgents(c: StreamContext, isNow = false) {
    if (!isNow && c.after) {
      agentsTimer ??= c.after(AGENTS_PACE_MS, () => {
        agentsTimer = undefined
        if (context() === c) shareAgents(c, true)
      })
      return
    }
    agentsTimer?.cancel()
    agentsTimer = undefined
    c.link.now(agentsUpdate(c.sessionId))
    c.setAgents?.(workingAgents(c.sessionId))
    c.setBackground?.(workingBackground(c.sessionId))
  }

  /** An Agent row to the phones, kept on its agent while it works in the background, for a history page to follow. */
  function send(c: StreamContext, agent: AgentRecord | undefined, row: Step) {
    if (agent?.isBackground) agent.row = row
    c.link.now(row)
  }

  /**
   * A subagent's run ended (its own turn.complete). A background agent's row
   * closes now with its totals, and a quiet line in the thread says it ended,
   * where the terminal shows its notification.
   */
  /**
   * The engine's notices of background tasks ending (`<task-notification>`), each one quiet line
   * on the phones, never the person's words; the task leaves the list of what runs. An agent
   * whose end already has its line (agentFinished) gets no second one. True when a background
   * command left the list, which the hook then keeps (keepBackground: `$` goes to no inner function).
   */
  function taskLines(c: StreamContext, rowId: string, pieces: readonly Piece[]): boolean {
    let index = 0
    let isEnded = false
    for (const piece of pieces) {
      if (piece.kind !== 'task') continue
      isEnded = backgroundTaskEnded(c, piece.notice) || isEnded
      const id = piece.notice.toolUseId
      if (piece.notice.kind === 'agent' && id && noted.has(id)) continue
      c.link.now(taskNote(c.sessionId, `${rowId}:task:${index++}`, piece.notice))
    }
    return isEnded
  }

  function agentFinished(c: StreamContext, agent: AgentRecord, end: { reason: string; answer: string; durationMs: number }) {
    // One a reload left working closes its row too.
    rowOf(c, agent.agentId)
    agentEnded(agent, end, Date.now())
    if (agent.parentAgentId) return
    const owner = agentRows.get(agent.rowId)
    if (owner?.isLaunched) {
      const totals = totalsOf(agent)
      send(c, agent, { ...owner.row, status: agent.status === 'done' ? 'done' : 'failed', ...(totals && { detail: totals }),
        ...(owner.edits.length && { edits: [...owner.edits] }) })
      c.link.now({ v: 1, type: 'turn.note', sessionId: c.sessionId, rowId: `agent:${agent.agentId}:${agent.endedAt}`, kind: 'agent',
        text: agent.description, status: agent.status, agentId: agent.agentId, ...(totals && { detail: totals }) })
      noted.add(agent.rowId)
      if (noted.size > 100) noted.delete(noted.values().next().value!)
      agentRows.delete(agent.rowId)
      for (const [id, rowId] of agents) if (rowId === agent.rowId) agents.delete(id)
    }
    shareAgents(c, true)
  }

  /**
   * The Agent row an agent reports under. One the mirror's start found still working in the background after a
   * reload of the mod (mirror/recover.ts) is known by its record alone: its row is taken up from there when it is
   * first heard, and goes on as if watched since its launch.
   */
  function rowOf(c: StreamContext, agentId: string): string | undefined {
    const known = agents.get(agentId)
    if (known) return known
    const agent = agentOf(c.sessionId, agentId)
    const top = agent && topAgentOf(c.sessionId, agent)
    if (agent?.status !== 'running' || top?.status !== 'running' || !top.row) return undefined
    if (!agentRows.has(top.rowId)) {
      agentRows.set(top.rowId, { row: top.row, uses: top.uses, ...(top.line && { line: top.line }), edits: [...top.row.edits ?? []],
        isLaunched: true })
    }
    agents.set(agentId, top.rowId)
    return top.rowId
  }

  function context() {
    const current = accessor()
    if (previous !== current) {
      previous = current
      pending.clear()
      openTools.clear()
      agentRows.clear()
      agents.clear()
      agentsTimer?.cancel()
      agentsTimer = undefined
      active = undefined
      command = undefined
      componentRuns.length = 0
      delivered = 0
      nextStep = 0
      turnChanges = undefined
    }
    return current
  }

  function commandOwner(c: StreamContext, line: string, origin: { kind: string; name?: string }) {
    const key = commandLineKey(line)
    const index = componentRuns.findIndex(run => run.line === key &&
      (origin.kind === 'engine' || run.isAfar === isPhone(origin)))
    if (index !== -1) return componentRuns.splice(index, 1)[0]!.phone
    if (isPhone(origin) || origin.kind === 'engine') return ownCommandOf(c.sessionId, line)
    return undefined
  }

  on('command.run', async (_$, e, next) => {
    const c = context()
    if (!c || !isComponentCommand(e.command)) return next(e)
    const line = commandLineKey('/' + e.command + ' ' + e.args)
    const isAfar = isPhone(e.origin)
    const run = { line, isAfar, phone: isAfar ? ownCommandOf(c.sessionId, line, true) : undefined }
    componentRuns.push(run)
    // A run may complete without writing rows. Bound the unmatched admissions.
    if (componentRuns.length > 32) componentRuns.shift()
    try {
      return await next(e)
    } catch (error) {
      const at = componentRuns.indexOf(run)
      if (at !== -1) componentRuns.splice(at, 1)
      throw error
    }
  })

  /**
   * A row Claude Code shows that is no prompt and no reply: a command's output under the
   * command, a compaction, another mod's note. What starts a turn is shown by turn.start.
   */
  function noteRow(c: StreamContext, uuid: string, origin: { kind: string; name?: string }, message: AppendedRow, typedPhone?: OwnCommand) {
    const text = rowText(message)
    const plugin = origin.kind === 'plugin' ? origin.name : undefined
    if (message.type === 'system' && message.name === 'compact_boundary') {
      c.link.now(notes(c.sessionId, uuid, [{ kind: 'compacted' }])[0]!)
      return
    }
    const pieces = userPieces(text)
    const typed = pieces.find(piece => piece.kind === 'command')
    const outputs = pieces.filter(piece => piece.kind === 'output')
    // An output row with no words in it still ends the command typed before it.
    const isOutput = outputs.length > 0 || (message.type === 'system' && message.name === 'local_command' && !pieces.length)
    const typedLine = typed && 'text' in typed ? typed.text : undefined
    // A command a phone ran, whichever name the engine writes its rows under (a component's, such as
    // /rename's, under its own): what it printed goes with the command's answer (mirror/own-commands.ts).
    const phone = typedLine !== undefined ? typedPhone
      : isOutput ? command?.phone : undefined
    // Afar's own rows say what a phone did, which the phones know: its lines, and a command a
    // phone ran, whose output the phones get with its answer (mirror/commands.ts), so that output too.
    if (plugin === 'afar' || phone) {
      if (phone) phone.isSeen = true
      if (isOutput) {
        if (phone) ownCommandOutput(phone, outputs.flatMap(piece => ('text' in piece ? [piece.text] : [])))
        command = undefined
      } else if (typedLine !== undefined) command = { rowId: uuid, text: typedLine, isOwn: true, ...(phone && { phone }) }
      return
    }
    // Another mod's line under its name; its command's output reads as the terminal shows it.
    if (message.type === 'system' && plugin && !typed && !isOutput) {
      if (text.trim()) c.link.now(noticeNote(c.sessionId, uuid, text, plugin))
      return
    }
    if (!isOutput) {
      if (typed && 'text' in typed) command = { rowId: uuid, text: typed.text }
      return
    }
    const line = typed ? undefined : command
    command = undefined
    if (line?.isOwn) return
    const shown = line ? [{ kind: 'command' as const, text: line.text }, ...outputs] : pieces
    for (const note of notes(c.sessionId, line?.rowId ?? uuid, shown)) c.link.now(note)
  }

  /** A prompt delivered into the running turn, as its own row on the phones; a stop naming it is meant for this turn. */
  function announce(c: StreamContext, rowId: string, item: Pending, shown = item.text) {
    item.source.rowId = rowId
    item.source.turnId = item.submittedDuring
    item.source.nextStep = nextStep
    c.link.now({ v: 1, type: 'turn.start', sessionId: c.sessionId, turnId: rowId, text: shown, from: item.source.from })
    c.turnRow?.(rowId)
  }

  function sendImages(c: StreamContext, rowId: string, images: readonly Image[]) {
    for (const image of images) c.link.now(imageRef(c.sessionId, rowId, image))
  }

  /** A submission with these words; Desktop's submissions carry its reminders ahead of what the person typed. */
  function findPrompt(text: string, includeDelivered = false) {
    for (const item of pending) {
      if ((item.text === text || typedWords(item.text) === text) && (includeDelivered || !item.source.rowId)) return item
    }
    return undefined
  }

  on('prompt.submit', async (_$, e, next) => {
    const c = context()
    const from = isPhone(e.origin) ? 'phone' : 'computer'
    // `isMeta` came in 2.1.305; before it a hidden prompt cannot be told apart.
    if (!c || ((e as { isMeta?: true }).isMeta && from !== 'phone')) return next(e)
    if (isPersonOrigin(e.origin) || (e.origin.kind !== 'plugin' && !ENGINE_ORIGINS.has(e.origin.kind))) c.personSpoke?.()
    // Taken before other hooks run, while the text is still the phone's own.
    const item: Pending = { text: e.text, source: { from }, submittedDuring: e.turnId, isPerson: isPersonOrigin(e.origin),
      ...(from === 'phone' && { sender: takeSender(e.text) }) }
    pending.add(item)
    if (pending.size > 50) pending.delete(pending.values().next().value!)
    try {
      const result = await next(e)
      if (result.text === undefined) pending.delete(item)
      else {
        item.text = result.text
        // A phone's wait:false submission can enter the existing turn without
        // another turn.start. Its prompt row still needs an independent key.
        // Only while that turn still runs: one that ended meanwhile runs it as its own turn, announced then.
        if (e.turnId && from === 'phone' && context() === c && pending.has(item) && !item.source.rowId &&
            active?.source.turnId === e.turnId) {
          item.source.turnId = e.turnId
          item.source.rowId = e.turnId + ':prompt:' + (++delivered)
          item.source.nextStep = nextStep
          c.link.now({ v: 1, type: 'turn.start', sessionId: c.sessionId, text: item.text, from, turnId: item.source.rowId })
          c.turnRow?.(item.source.rowId)
        }
      }
      return result
    } catch (error) {
      pending.delete(item)
      throw error
    }
  })

  // Observe only, and cheap: it runs as the person types.
  on('prompt.edit', (_$, e, next) => {
    try { context()?.typed?.() } catch { /* Never in the way of typing. */ }
    return next(e)
  })

  /**
   * A message delivered to a running subagent (the main conversation's SendMessage, another agent's), kept in its
   * place among the agent's steps for a phone that opens it. Task notices and the engine's own rows are not messages.
   */
  function agentDelivery(c: StreamContext, agentId: string, uuid: string, origin: { kind: string }, message: AppendedRow) {
    const agent = agentOf(c.sessionId, agentId)
    if (!agent || (origin.kind !== 'coordinator' && origin.kind !== 'peer' && origin.kind !== 'peer-send-message')) return
    const raw = message.content.flatMap(b => (b.type === 'text' && typeof b.text === 'string' ? [b.text] : [])).join('\n')
    const sent = sentWords(raw)
    agentMessage(agent, uuid, sent.text, sent.from ?? (origin.kind === 'coordinator' ? 'main' : 'peer'), Date.now())
  }

  on('session.append', async ($, e, next) => {
    const c = context()
    // A tool's images go under its row once the engine keeps its result; a build that keeps none sends none.
    if (c && e.agentId === undefined && e.door === 'tool-result') {
      const result = await next(e)
      if (result.message && context() === c) {
        for (const { toolUseId, image } of imagesIn(result.message.content)) if (toolUseId) sendImages(c, toolUseId, [image])
      }
      return result
    }
    // A command typed at the computer, its output, a compaction, another mod's note.
    if (c && e.agentId === undefined && (e.door === 'command' || e.message.type === 'system')) {
      const text = rowText(e.message)
      const typed = userPieces(text).find(piece => piece.kind === 'command')
      const phone = typed?.kind === 'command' ? commandOwner(c, typed.text, e.origin) : undefined
      // Remember the row before the engine stores it, so a history read racing the append shares the live row's id.
      if (phone?.rowId) rememberPrompt(c.sessionId, e.uuid, { from: 'phone', rowId: phone.rowId }, text)
      const result = await next(e)
      if (result.message && context() === c) noteRow(c, e.uuid, e.origin, result.message, phone)
      return result
    }
    const delivery = e.door === 'delivery' || (e.door === 'attachment' && e.message.name === 'queued_command')
    if (c && e.agentId !== undefined && delivery) {
      const result = await next(e)
      if (result.message && context() === c) agentDelivery(c, e.agentId, e.uuid, e.origin, result.message)
      return result
    }
    if (!c || e.agentId !== undefined || (!delivery && e.door !== 'prompt')) return next(e)
    const result = await next(e)
    if (!result.message || context() !== c) return result
    const raw = unframed(result.message.content.filter(b => b.type === 'text').map(b => b.text).join('\n'))
    // What the engine delivered into the running turn: a task's notice is a quiet line, and only the words
    // left (the person's, typed here or on a phone) can be a prompt row, with the images that came with them.
    const notices = delivery ? taskNotices(raw) : []
    const text = delivery ? spoken(raw) : raw
    if (notices.length) {
      if (taskLines(c, e.uuid, notices.map(notice => ({ kind: 'task' as const, notice })))) keepBackground($, c.sessionId)
      const own = findPrompt(raw, true)
      if (own && !own.isPerson) pending.delete(own)
    }
    if (delivery && !text) return result
    // A command can come by this door too: its output, if it has one, follows.
    const typed = e.door === 'prompt' ? userPieces(text).find(piece => piece.kind === 'command') : undefined
    if (typed && 'text' in typed) {
      const phone = commandOwner(c, typed.text, e.origin)
      command = { rowId: e.uuid, text: typed.text, ...(phone && { isOwn: true, phone }) }
    }
    let item = findPrompt(text, true)
    // The engine can wrap a mid-turn delivery in an attachment, its images named in the words
    // or not. Match only known submissions (this turn's, or one not shown yet that was sent
    // between turns), and never forward the attachment or its framing.
    if (!item && delivery) {
      const bare = plain(text)
      const matches = [...pending].filter(p => typedWords(p.text) &&
        (p.submittedDuring === active?.source.turnId || (!p.source.rowId && p.submittedDuring === undefined)) &&
        (text.includes(typedWords(p.text)) || plain(typedWords(p.text)) === bare))
      if (matches.length === 1) item = matches[0]
    }
    // A carried prompt stays for its turn.start, which must not announce it again; one absorbed
    // into another turn instead has no turn.start to wait for.
    if (item?.source.rowId) { if (!item.carried || delivery) pending.delete(item) }
    else if (delivery && item && pending.delete(item)) {
      // Absorbed here, whichever turn it was sent during (Send now, or queued and taken in by the
      // engine): its row goes where Claude read it. The words as delivered: an image's placeholder
      // in the submitted text shows as the image itself.
      item.submittedDuring = active?.source.turnId ?? item.submittedDuring
      announce(c, e.uuid, item, text)
    } else if (delivery && !item && (active ? !ENGINE_ORIGINS.has(e.origin.kind) : isPersonOrigin(e.origin))) {
      // Words no submission heard here vouches for (a build whose hook misses its own `asUser` prompt, a
      // host's own submit): the person's still, by their origin or the phone that sent them.
      const sender = takeSender(text)
      item = { text, source: { from: sender || isPhone(e.origin) ? 'phone' : 'computer' }, isPerson: true,
        submittedDuring: active?.source.turnId, ...(sender && { sender }) }
      announce(c, e.uuid, item)
    }
    item ??= active?.text === text ? active : undefined
    // Pasted images go under the prompt's row: now if it is announced, else with its turn.start.
    const pasted = e.door === 'prompt' || delivery ? imagesIn(result.message.content).flatMap(p => (p.toolUseId ? [] : [p.image])) : []
    if (pasted.length && item?.source.rowId) sendImages(c, item.source.rowId, pasted)
    else if (pasted.length && item) item.images = pasted
    // A history page reads the person's words as a prompt, whatever they quote.
    const source: PromptSource = item?.source ?? { from: isPhone(e.origin) ? 'phone' : 'computer' }
    if (item ? item.isPerson : isPersonOrigin(e.origin) && !result.message.isMeta) source.isPerson = true
    rememberPrompt(c.sessionId, e.uuid, source, text)
    const sender = item?.source.from === 'phone' ? item.sender : undefined
    if (sender) {
      item!.sender = undefined
      void noteOnComputer($, 'sent from ' + sender)
    }
    return result
  })

  on('turn.start', ($, e, next) => {
    const c = context()
    // A run of an agent that already worked starts again: the words that woke it read as a message to it.
    const ownAgent = (e as { agentId?: string }).agentId
    const woken = c && ownAgent !== undefined ? agentOf(c.sessionId, ownAgent) : undefined
    if (woken && (woken.steps.size || woken.blocks.size)) agentMessage(woken, `${e.turnId}:prompt`, sentWords(e.text).text, 'main', Date.now())
    // Before 2.1.305 turn.start fires for the main loop alone and has no `agentId`.
    if (c && (e as { agentId?: string }).agentId === undefined) {
      // A slash command that expands into a prompt starts its turn with tags; another
      // session's message starts one as a note, and engine-made text starts one unseen.
      const read = userPieces(e.text)
      const readSaid = read.find(isSaid)
      // A command typed before it either started this turn or is long done.
      command = undefined
      failure = failedTurn = undefined
      // A phone prompt carried over from the last turn already has its row on the phones.
      const carried = [...pending].find(p => p.carried && (p.text === readSaid?.text || p.text === e.text))
      // Another turn may run first (a notification, a queued command); the rest wait, but not forever.
      for (const p of pending) if (p.carried && p !== carried && (p.waited = (p.waited ?? 0) + 1) > 2) pending.delete(p)
      // Unmatched, yet a phone sent these words or Afar's frame is around them: the phone's, whose
      // prompt.submit this plugin did not hear (2.1.287; a bare `asUser` prompt on 2.1.339).
      const found = carried ?? (readSaid && findPrompt(readSaid.text)) ?? findPrompt(e.text)
      const sender = found ? undefined : takeSender(readSaid?.text ?? unframed(e.text))
      const isOwn = sender !== undefined || unframed(e.text) !== e.text
      // Who sent it decides first: the person's words are a prompt whatever they quote.
      const pieces = found?.isPerson || isOwn ? userPieces(e.text, true) : read
      const said = pieces.find(isSaid)
      const shown = said?.text ?? ''
      // Written before its turn started, under its own id (a plugin's asUser prompt on 2.1.340): the row set below goes
      // on that record, so a history page gives it the id it has live and a device reading again draws nothing anew.
      const written = found ? undefined : writtenPrompt(c.sessionId, shown)
      if (written) written.from = isOwn ? 'phone' : written.from
      const item: Pending = found ??
        { text: shown, source: written ?? { from: isOwn ? 'phone' : 'computer' }, ...(isOwn && { isPerson: true }), ...(sender && { sender }) }
      pending.delete(item)
      item.source.turnId = e.turnId
      if (carried) item.source.nextStep = 0
      else item.source.rowId = e.turnId
      active = item
      delivered = 0
      nextStep = 0
      turnChanges = { added: 0, removed: 0, files: new Set() }
      // Only a turn the person started says they acted; one the engine starts itself (a
      // background task's notice, a schedule) leaves a waiting "done" to push.
      c.setTurn(e.turnId, item.isPerson ? item.source.from : undefined)
      // Its row on the phones: its own, or a carried prompt's, announced in the last turn.
      if (shown) c.turnRow?.(item.source.rowId ?? e.turnId)
      c.setStatus('working')
      if (shown && !carried) c.link.now({ v: 1, type: 'turn.start', sessionId: c.sessionId,
        turnId: e.turnId, text: shown, from: item.source.from, ...(said?.kind === 'command' && { isCommand: true }) })
      for (const note of notes(c.sessionId, e.turnId + ':note', pieces.filter(piece => piece !== said && piece.kind !== 'task'))) c.link.now(note)
      if (taskLines(c, e.turnId, pieces)) keepBackground($, c.sessionId)
      if (shown && item.images) sendImages(c, item.source.rowId ?? e.turnId, item.images)
      item.images = undefined
    }
    return next(e)
  })

  on('turn.step', async function* (_$, e, next) {
    const c = context()
    // A subagent's words are kept for a phone that opens it; nothing goes out as they stream.
    const agent = c && e.agentId !== undefined ? agentOf(c.sessionId, e.agentId) : undefined
    if (agent) {
      const stream = next(e)
      for await (const chunk of stream) {
        if (chunk.kind === 'text') agentText(agent, `${e.turnId}:${e.index}:${chunk.index}`, chunk.text)
        else if (chunk.kind === 'thinking') agentWords(agent, `${e.turnId}:${e.index}:${chunk.index}`, 'thinking', chunk.text)
        yield chunk
      }
      return stream.result
    }
    if (!c || e.agentId !== undefined) return yield* next(e)
    // No engine read says the session's effort; each main step's request does.
    c.setEffort?.(effortLevel(e.effort))
    nextStep = e.index + 1
    const stream = next(e)
    let row: string | undefined
    try {
      for await (const chunk of stream) {
        if (chunk.kind === 'text' || chunk.kind === 'thinking') {
          const id = blockId(e.turnId, e.index, chunk.index)
          if (row && row !== id) c.link.endBlock(row)
          row = id
          c.link.paced({ v: 1, type: 'turn.delta', sessionId: c.sessionId, rowId: id,
            text: chunk.text, ...(chunk.kind === 'thinking' && { kind: 'thinking' }) }, e.turnId)
        } else if (chunk.kind === 'tool' || chunk.kind === 'stop') {
          if (row) c.link.endBlock(row)
          row = undefined
          if (chunk.kind === 'tool') {
            openTools.set(chunk.id, e.turnId)
            c.link.now(toolStep(c.sessionId, chunk.id, chunk.name, 'running'))
          }
          else if (chunk.usage) c.link.now({ v: 1, type: 'usage.update', sessionId: c.sessionId,
            inputTokens: chunk.usage.input_tokens, outputTokens: chunk.usage.output_tokens })
        }
        yield chunk
      }
      return stream.result
    } finally {
      if (row) c.link.endBlock(row)
    }
  })

  // A subagent's start ties its id to the Agent row that launched it, or for
  // a nested one to the row its parent reports under.
  on('agent.spawn', async (_$, e, next) => {
    const result = await next(e)
    const c = context()
    if (c && result.agentId) {
      const stepId = e.parentAgentId ? rowOf(c, e.parentAgentId) : agentRows.has(e.tool_use_id) ? e.tool_use_id : undefined
      if (stepId) {
        agents.set(result.agentId, stepId)
        agentSpawned(c.sessionId, { agentId: result.agentId, stepId: e.tool_use_id, rowId: stepId,
          ...(e.parentAgentId && { parentAgentId: e.parentAgentId }), description: e.description ?? '',
          ...(e.subagentType && { subagentType: e.subagentType }), ...(result.model && { model: result.model }),
          prompt: e.prompt ?? '', isBackground: e.background === true, startedAt: Date.now() })
        const parent = e.parentAgentId ? agentOf(c.sessionId, e.parentAgentId) : undefined
        const call = parent?.steps.get(e.tool_use_id)
        // A nested agent opens from its call among its parent's steps; one the main loop launched, from its row.
        if (parent && call) agentStep(parent, { ...call, agentId: result.agentId })
        const owner = e.parentAgentId ? undefined : agentRows.get(stepId)
        if (owner) owner.row = { ...owner.row, agentId: result.agentId }
        if (!e.parentAgentId) shareAgents(c, true)
      }
    }
    return result
  })

  on('tool.call', async ($, e, next) => {
    const c = context()
    if (c && e.agentId !== undefined) {
      // A subagent's tool: its Agent row shows what it is doing, as the
      // terminal shows it under the agent, without a row of its own.
      const stepId = rowOf(c, e.agentId)
      const owner = stepId ? agentRows.get(stepId) : undefined
      if (!owner) return next(e)
      owner.uses++
      const opened = toolStep(c.sessionId, e.tool_use_id ?? '', e.tool, 'running', e)
      const doing = opened.text
      owner.line = owner.uses > 1 ? `${doing} · ${owner.uses} tool uses` : doing
      // Its own steps open in its detail; the list reads what the row reads, its nested agents' work rolled up.
      const agent = agentOf(c.sessionId, e.agentId)
      if (agent && e.tool_use_id) agentStep(agent, describedStep(agentStepOf(opened), e.tool, e))
      const top = owner.row.agentId ? agentOf(c.sessionId, owner.row.agentId) : undefined
      if (top) {
        top.line = owner.line
        top.uses = Math.max(top.uses, owner.uses)
        shareAgents(c)
      }
      const progress = () => send(c, top, { ...owner.row, detail: owner.line, ...(owner.edits.length && { edits: [...owner.edits] }) })
      progress()
      let result: Awaited<ReturnType<typeof next>>
      try {
        result = await next(e)
      } catch (error) {
        if (agent && e.tool_use_id) agentStep(agent, { ...describedStep(agentStepOf(opened), e.tool, e), status: 'failed' })
        throw error
      }
      // An edit it made joins the turn's Changes card, and keeps its diff here to open.
      const failed = result.deny !== undefined || result.isError
      const closed = e.tool_use_id ? toolStep(c.sessionId, e.tool_use_id, e.tool, failed ? 'failed' : 'done', e, result.result) : undefined
      const known = agent && closed ? agent.steps.get(closed.stepId) : undefined
      if (agent && closed) {
        agentStep(agent, { ...describedStep(agentStepOf(closed), e.tool, e), ...(known?.agentId && !closed.agentId && { agentId: known.agentId }) })
      }
      const change = closed?.change
      if (change && e.tool_use_id && agentRows.get(stepId!) === owner) {
        owner.edits.push({ stepId: e.tool_use_id, ...change })
        keepDetail(c.sessionId, e.tool_use_id, stepDetail({ tool_use_id: e.tool_use_id, tool: e.tool, input: e, result: result.result }))
        progress()
      }
      return result
    }
    // Other mods' programmatic calls also raise tool.call. Only a call seen
    // opening in the main model stream belongs to this phone thread.
    const turnId = openTools.get(e.tool_use_id)
    if (!c || !turnId) return next(e)
    openTools.delete(e.tool_use_id)
    const shell = trackShell(c.sessionId, turnId, e.tool)
    const running = toolStep(c.sessionId, e.tool_use_id, e.tool, 'running', e)
    c.link.now(running)
    if (AGENT_TOOLS.has(e.tool)) agentRows.set(e.tool_use_id, { row: running, uses: 0, edits: [] })
    try {
      const result = await next(e)
      const failed = result.deny !== undefined || result.isError
      const done = toolStep(c.sessionId, e.tool_use_id, e.tool, failed ? 'failed' : 'done', e, result.result)
      // A command it left running in the background, or a stop of one: the list of agents says so.
      if (!failed && backgroundCall(c.sessionId, { tool_use_id: e.tool_use_id, tool: e.tool, input: e, result: result.result }, Date.now())) {
        keepBackground($, c.sessionId)
        shareAgents(c, true)
      }
      shell?.(failed ? undefined : result.result)
      const owner = agentRows.get(e.tool_use_id)
      const edits = owner?.edits ?? []
      if (done.change) countChange(done.change)
      edits.forEach(countChange)
      const agentId = done.agentId ?? owner?.row.agentId
      const agent = agentId ? agentOf(c.sessionId, agentId) : undefined
      // Launched in the background: its row follows its agent past this turn, until the agent ends. The call
      // is answered, as the transcript has it, so no phone reads the session as working meanwhile; the list of
      // agents says it works.
      if (owner && !failed && agent?.status === 'running' && (isLaunched(result.result) || agent.isBackground)) {
        owner.isLaunched = true
        owner.row = { ...done, agentId: agent.agentId }
        agent.isBackground = true
        send(c, agent, { ...owner.row, ...(owner.line && { detail: owner.line }), ...(edits.length && { edits }) })
        shareAgents(c, true)
        return result
      }
      // Files Claude sent go as a card, by the paths a phone opens them by.
      const shown = done.sent ? await withSentFiles($, done).catch(() => done) : done
      c.link.now(edits.length ? { ...shown, edits } : shown)
      // Ended with its call: Claude Code's totals stand in the list too.
      if (agent) {
        if (done.detail) agent.totals = done.detail
        if (agent.status === 'running') agentEnded(agent, { reason: failed ? 'error' : 'answer', answer: '', durationMs: 0 }, Date.now())
        shareAgents(c, true)
      }
      // A browser screenshot shows under its row, as a tool result's image does.
      const shot = shotRef(c.sessionId, e.tool_use_id)
      if (shot && !failed) c.link.now(shot)
      return result
    } catch (error) {
      shell?.()
      const edits = agentRows.get(e.tool_use_id)?.edits ?? []
      edits.forEach(countChange)
      c.link.now({ ...running, status: 'failed', ...(edits.length && { edits }) })
      throw error
    } finally {
      if (!agentRows.get(e.tool_use_id)?.isLaunched && agentRows.delete(e.tool_use_id)) {
        for (const [id, stepId] of agents) if (stepId === e.tool_use_id) agents.delete(id)
      }
    }
  })

  // The mirror's one StopFailure hook (the engine refuses a second): the error's line, and a rate limit's stop.
  on('classic.StopFailure', (_$, e, next) => {
    const c = context()
    if (c && e.session_id === c.sessionId && (e as { agent_id?: string }).agent_id === undefined) {
      const told = failureOf(e.error, (e as { error_details?: unknown }).error_details)
      // Its turn ended already: its line is filled in; else it waits for that turn's end.
      if (failedTurn) c.link.now(failureNote(c.sessionId, failedTurn, told))
      failure = failedTurn ? undefined : told
      failedTurn = undefined
    }
    if (e.error === 'rate_limit' && c?.sessionId === e.session_id) void c.limitStopped?.().catch(() => {})
    return next(e)
  })

  on('turn.complete', (_$, e, next) => {
    const c = context()
    // A subagent's run ended (2.1.287 on): what it reported, and for one in the background its row's end.
    const agent = c && e.agentId !== undefined ? agentOf(c.sessionId, e.agentId) : undefined
    if (c && agent?.status === 'running') agentFinished(c, agent, { reason: e.reason, answer: e.answer ?? '', durationMs: e.durationMs ?? 0 })
    if (c && e.agentId === undefined) {
      releaseShells(c.sessionId, e.turnId)
      c.link.endTurn(e.turnId)
      // Claude Code's "Interrupted" line, after what the turn wrote before the stop.
      if (e.reason === 'aborted') c.link.now(notes(c.sessionId, e.turnId + ':interrupted', [{ kind: 'interrupted' }])[0]!)
      failedTurn = undefined
      if (e.reason === 'error') {
        // Claude Code's red "API Error" line, with what StopFailure said of it (none from a build that does not tell).
        c.link.now(failureNote(c.sessionId, e.turnId, failure))
        c.notify?.('error', failureLine(failure))
        if (!failure) failedTurn = e.turnId
      } else if (e.reason === 'refusal') {
        const refusal = refusalOf((e as { refusal?: unknown }).refusal)
        c.link.now(refusalNote(c.sessionId, e.turnId, refusal))
        c.notify?.('error', refusalLine(refusal))
      } else if (e.reason === 'answer' && e.durationMs >= 20_000) c.notify?.('done', e.answer.split(/[\r\n]/, 1)[0] ?? '')
      failure = undefined
      for (const [id, turnId] of openTools) if (turnId === e.turnId) openTools.delete(id)
      for (const item of pending) {
        if (item.source.turnId !== e.turnId) continue
        // Announced during this turn but not read in it: it runs as the next turn.
        if (item.source.rowId && item.submittedDuring === e.turnId && !item.carried) item.carried = true
        else pending.delete(item)
      }
      const reply = e.reason === 'answer' ? replyEnd(e.answer) : undefined
      if (reply) c.setLastReply?.(reply)
      if (turnChanges) {
        const { files, added, removed } = turnChanges
        c.setLastChanges?.(files.size ? { files: files.size, added, removed } : undefined)
        turnChanges = undefined
      }
      if (!active || active.source.turnId === e.turnId) {
        active = undefined
        // Its checklist no longer shows a step in hand: done after an answer, stopped after a stop, an error or a refusal.
        endTasks(c, e.reason === 'answer' ? 'answer' : 'stopped')
        c.setTurn(undefined)
        c.setStatus('idle')
      }
    }
    return next(e)
  })
}
