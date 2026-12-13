import type { SessionMessage } from 'claude-code'

/** Internal provenance; the wire task contains only the id, text and status. */
const PLAN_STEP = Symbol('Desktop plan step')

/**
 * One row of Claude Code's task list, as phones show it (the protocol's `tasks.update`). `stopped`: it was
 * in progress when its turn was interrupted or cut short; no tool writes it.
 */
export type Task = { taskId: string; text: string; status: 'pending' | 'in_progress' | 'completed' | 'stopped'; [PLAN_STEP]?: true }

/** How a turn ended, for a step it left in progress: normally (`answer`), or interrupted or cut short. */
export type TurnEnd = 'answer' | 'stopped'

/** The tools that write the session's task list: the task tools, or the older todo list. */
export const TASK_TOOLS = new Set(['TaskCreate', 'TaskUpdate', 'TodoWrite'])

/**
 * Claude Desktop's own plan tool (`mcp__ccd_turn__update_plan`), known by its
 * server and its suffix, so a renamed prefix still counts.
 */
export const PLAN_TOOL = /ccd_turn__update_plan$/

export function isPlanTool(tool: string): boolean {
  return PLAN_TOOL.test(tool)
}

const MAX_TASKS = 100
const TEXT_MAX = 300

type Call = { tool: string; input: unknown; result: unknown }

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, TEXT_MAX) : undefined
}

function status(value: unknown): 'pending' | 'in_progress' | 'completed' | undefined {
  return value === 'pending' || value === 'in_progress' || value === 'completed' ? value : undefined
}

/** A created task's id, from the tool's record or, in a subagent's call list, its result line. */
function createdId(result: unknown): string | undefined {
  const id = record(record(result).task).id
  if (typeof id === 'string' || typeof id === 'number') return String(id)
  return typeof result === 'string' ? /Task #(\S+) created successfully/.exec(result)?.[1] : undefined
}

/**
 * The list after one call that succeeded. A call it cannot read leaves the
 * list as it was. A new task after every earlier one was completed starts a
 * fresh list, as the finished list is no longer what Claude is working on.
 */
export function applyTaskCall(list: readonly Task[], call: Call): readonly Task[] {
  const input = record(call.input)
  if (isPlanTool(call.tool)) return applyPlanCall(list, input)
  switch (call.tool) {
    case 'TodoWrite': {
      const output = record(call.result)
      const todos = Array.isArray(output.newTodos) ? output.newTodos : Array.isArray(input.todos) ? input.todos : undefined
      if (!todos) return list
      return todos.slice(0, MAX_TASKS).flatMap((todo, i): Task[] => {
        const t = record(todo)
        const content = text(t.content)
        return content ? [{ taskId: 'todo-' + (i + 1), text: content, status: status(t.status) ?? 'pending' }] : []
      })
    }
    case 'TaskCreate': {
      const taskId = createdId(call.result)
      const subject = text(record(record(call.result).task).subject) ?? text(input.subject)
      if (!taskId || !subject) return list
      const kept = list.every(t => t.status === 'completed') ? [] : list.filter(t => t.taskId !== taskId)
      return kept.length >= MAX_TASKS ? kept : [...kept, { taskId, text: subject, status: 'pending' }]
    }
    case 'TaskUpdate': {
      if (record(call.result).success === false) return list
      const taskId = typeof input.taskId === 'string' || typeof input.taskId === 'number' ? String(input.taskId) : undefined
      if (!taskId || !list.some(t => t.taskId === taskId)) return list
      if (input.status === 'deleted') return list.filter(t => t.taskId !== taskId)
      const subject = text(input.subject)
      const next = status(input.status)
      if (!subject && !next) return list
      return list.map(t => (t.taskId === taskId ? { ...t, ...(subject && { text: subject }), ...(next && { status: next }) } : t))
    }
  }
  return list
}

/**
 * Desktop's plan call: `items` sets the whole plan, whatever its `scope`;
 * `advance` completes the step in progress and starts the next pending one;
 * `done` and `start` mark steps by their place, counted from 1. Starting a
 * step leaves another in progress as it was, as Desktop does.
 */
function applyPlanCall(list: readonly Task[], input: Record<string, unknown>): readonly Task[] {
  if (Array.isArray(input.items)) {
    return input.items.slice(0, MAX_TASKS).flatMap((item, i): Task[] => {
      const t = record(item)
      const content = text(t.content)
      return content ? [{ taskId: 'plan-' + (i + 1), text: content, status: status(t.status) ?? 'pending', [PLAN_STEP]: true }] : []
    })
  }
  if (input.advance === true) {
    const now = list.findIndex(t => t.status === 'in_progress')
    const next = list.findIndex((t, i) => i > now && t.status === 'pending')
    if (now < 0 && next < 0) return list
    return list.map((t, i): Task => (t.status === 'in_progress' ? { ...t, status: 'completed' } : i === next ? { ...t, status: 'in_progress' } : t))
  }
  const done = new Set(Array.isArray(input.done) ? input.done.filter(n => typeof n === 'number') : [])
  const start = typeof input.start === 'number' ? input.start : undefined
  if (!done.size && start === undefined) return list
  return list.map((t, i): Task => (done.has(i + 1) ? { ...t, status: 'completed' } : start === i + 1 ? { ...t, status: 'in_progress' } : t))
}

/**
 * Desktop checks its current plan step when a turn ends. CLI tasks and todos
 * keep the status their tools last wrote, including across turns.
 */
export function settleTasks(list: readonly Task[], end: TurnEnd): readonly Task[] {
  const activePlanStep = (t: Task) => t[PLAN_STEP] && t.status === 'in_progress'
  if (!list.some(activePlanStep)) return list
  const status = end === 'answer' ? 'completed' : 'stopped'
  return list.map((t): Task => (activePlanStep(t) ? { ...t, status } : t))
}

/** Claude Code's line for a turn the person stopped (Esc, or a phone's stop). */
const INTERRUPTED = /^\s*\[Request interrupted by user/

/** A row that starts a turn: the person's words, a command or the engine's notice; never a tool's result or a stop's line. */
function startsTurn(row: SessionMessage): boolean {
  return row.role === 'user' && !row.toolResults?.length && !INTERRUPTED.test(row.text)
}

/**
 * The task list as the transcript wrote it, for a session the mirror did not
 * watch from its start (a restart, a reload, a resume). Calls still in flight
 * are left out; a subagent's calls come from its Agent result.
 */
export function tasksFromHistory(rows: readonly SessionMessage[], isOver = false): readonly Task[] {
  return replayTasks(rows, isOver).tasks
}

/**
 * The list the transcript ends with, and the list after each main-loop call
 * that changed it, by that call's id (an Agent's for its subagent's calls):
 * where each turn's card stands in a history page. A subagent's own plan is
 * not the session's.
 *
 * Each turn's end settles its active Desktop plan steps (settleTasks), in the list
 * and in its card: the next turn's start shows it ended, and `isOver` says the
 * last one has. A turn ended normally when its last row is an answer with no
 * tool call; one stopped (Claude Code's "interrupted" line) or cut off mid-call
 * (the process ended) did not.
 */
export function replayTasks(rows: readonly SessionMessage[], isOver = false): { tasks: readonly Task[]; cards: Map<string, readonly Task[]> } {
  let list: readonly Task[] = []
  const cards = new Map<string, readonly Task[]>()
  let lastCard: string | undefined
  let isAnswered = false
  let isInterrupted = false
  const settle = () => {
    const settled = settleTasks(list, isAnswered && !isInterrupted ? 'answer' : 'stopped')
    if (settled !== list && lastCard !== undefined) cards.set(lastCard, settled)
    list = settled
  }
  for (const row of rows) {
    if (row.role === 'user' && INTERRUPTED.test(row.text)) isInterrupted = true
    else if (startsTurn(row)) {
      settle()
      isInterrupted = false
    }
    isAnswered = row.role === 'assistant' && !row.toolUses.length
    for (const use of row.toolUses) {
      const answered = use.result !== undefined || use.text !== undefined
      if (!answered || use.isError) continue
      const before = list
      if (TASK_TOOLS.has(use.tool) || isPlanTool(use.tool)) list = applyTaskCall(list, { tool: use.tool, input: use.input, result: use.result ?? use.text })
      const calls = record(use.result).taskCalls
      if (Array.isArray(calls)) {
        for (const call of calls) {
          const c = record(call)
          if (typeof c.name === 'string' && !isPlanTool(c.name)) list = applyTaskCall(list, { tool: c.name, input: c.input, result: c.result })
        }
      }
      if (list !== before) {
        cards.set(use.tool_use_id, list)
        lastCard = use.tool_use_id
      }
    }
  }
  if (isOver) settle()
  return { tasks: list, cards }
}
