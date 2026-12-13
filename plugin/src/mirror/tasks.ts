import type { EngineInterface, On } from 'claude-code'
import { recentRows } from '../compat/session'
import type { Message } from '../vendor/deps.js'
import { PLAN_TOOL, applyTaskCall, replayTasks, settleTasks, type Task, type TurnEnd } from '../views/tasks'
import type { StreamContext } from './stream'

/**
 * Each session's task list as phones last got it, and the list after each call
 * that changed it (by the call's id; `agent:<id>` for a subagent's), which
 * places each turn's card in a history page. Rebuilt from the transcript the
 * first time a session needs it in this process, then kept by watching the
 * calls that write it.
 */
type Board = { tasks: readonly Task[]; cards: Map<string, readonly Task[]> }
const boards = new Map<string, Board>()
const HISTORY_ROWS = 2000
/** Calls kept for placing cards: far more than a history page shows. */
const MOST_CARDS = 500

/** The mirror the task calls are watched for, so a history page can tell whether its session's turn is over. */
let watched: (() => StreamContext | undefined) | undefined

/** `isOver`: no turn runs now, so the transcript's last turn has ended too (replayTasks). */
async function board($: EngineInterface, sessionId: string, isOver = false): Promise<Board> {
  const known = boards.get(sessionId)
  if (known) return known
  // The newest rows are enough: a list older than this is not what Claude is working on.
  const rows = await recentRows($, HISTORY_ROWS).catch(() => undefined)
  const built = rows ? replayTasks(rows, isOver) : { tasks: [], cards: new Map<string, readonly Task[]>() }
  // A live call may have written the list while the transcript was read.
  const now = boards.get(sessionId) ?? built
  boards.set(sessionId, now)
  return now
}

/** The session's task list, read from its transcript the first time. */
export async function taskBoard($: EngineInterface, sessionId: string): Promise<readonly Task[]> {
  const c = watched?.()
  return (await board($, sessionId, c?.sessionId === sessionId && c.isTurnOver?.() === true)).tasks
}

/**
 * The main turn ended: a Desktop plan step it left in progress reads done, or stopped
 * when the turn was interrupted or cut short (settleTasks), on the phones and
 * in the turn's card. A list not read yet is settled when it is (replayTasks).
 */
export function endTasks(c: StreamContext, end: TurnEnd) {
  const held = boards.get(c.sessionId)
  if (!held) return
  const after = settleTasks(held.tasks, end)
  if (after === held.tasks) return
  held.tasks = after
  // Refresh the card of the last call that changed the list.
  const last = [...held.cards.keys()].at(-1)
  if (last !== undefined) held.cards.set(last, after)
  c.link.now({ v: 1, type: 'tasks.update', sessionId: c.sessionId, tasks: [...after] })
}

/** A mirror that closes (hidden, ended) stops watching: the list is read again when it opens. */
export function forgetTasks(sessionId: string) {
  boards.delete(sessionId)
}

/** A row that starts a turn on the phones, so a card sent before it belongs to the turn before. */
const startsTurn = (row: Message) =>
  row.type === 'turn.start' || (row.type === 'turn.note' && (row.kind === 'command' || row.kind === 'message' || row.kind === 'compacted'))

/**
 * A history page with each turn's card: the list as that turn last changed it,
 * sent after the turn's rows. Phones draw a list as the card of the turn it
 * arrives in, so a finished list stays where its turn wrote it.
 */
export function withTaskCards(sessionId: string, rows: readonly Message[]): Message[] {
  const cards = boards.get(sessionId)?.cards
  if (!cards?.size) return [...rows]
  const out: Message[] = []
  let held: readonly Task[] | undefined
  const flush = () => {
    if (held) out.push({ v: 1, type: 'tasks.update', sessionId, tasks: [...held] })
    held = undefined
  }
  for (const row of rows) {
    if (startsTurn(row)) flush()
    out.push(row)
    if (row.type !== 'step.update') continue
    held = cards.get(row.stepId) ?? (row.agentId !== undefined ? cards.get('agent:' + row.agentId) : undefined) ?? held
  }
  flush()
  return out
}

function keepCard(cards: Map<string, readonly Task[]>, callId: string, tasks: readonly Task[]) {
  cards.delete(callId)
  cards.set(callId, tasks)
  for (const oldest of cards.keys()) {
    if (cards.size <= MOST_CARDS) break
    cards.delete(oldest)
  }
}

/**
 * Phones get the whole list again after each change to it, from the task
 * tools, the older todo list and Desktop's plan tool alike. A finished list
 * stays until a new one replaces it: the next turn's first plan, a new task
 * after all were done, or a new todo list.
 */
export function installTasks(on: On, accessor: () => StreamContext | undefined) {
  watched = accessor
  // A matcher of its own: the stream holds the one hook the engine allows without one.
  on('tool.call', { tool: ['TaskCreate', 'TaskUpdate', 'TodoWrite', PLAN_TOOL] }, async ($, e, next) => {
    const tool: string = e.tool
    const c = accessor()
    // A subagent's todo list and plan are its own; only the task tools write the session's list from a subagent.
    if (!c || (e.agentId !== undefined && tool !== 'TaskCreate' && tool !== 'TaskUpdate')) return next(e)
    // Read before the call is answered, so the transcript cannot count it twice.
    await board($, c.sessionId).catch(() => undefined)
    const result = await next(e)
    if (result.deny !== undefined || result.isError || accessor() !== c) return result
    const held = boards.get(c.sessionId) ?? { tasks: [], cards: new Map<string, readonly Task[]>() }
    boards.set(c.sessionId, held)
    const after = applyTaskCall(held.tasks, { tool, input: e, result: result.result })
    if (after !== held.tasks) {
      held.tasks = after
      keepCard(held.cards, e.agentId !== undefined ? 'agent:' + e.agentId : e.tool_use_id, after)
      c.link.now({ v: 1, type: 'tasks.update', sessionId: c.sessionId, tasks: [...after] })
    }
    return result
  })
}
