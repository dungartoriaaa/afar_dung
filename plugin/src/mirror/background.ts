import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'
import type { BackgroundTask, KeptBackground } from '../../types'
import { features } from '../compat/features'
import { relativeTo } from '../files/paths'
import { readVerdict } from '../files/project'
import type { Row } from '../compat/session'
import type { Message } from '../vendor/deps.js'
import { taskNotices, type TaskNotice } from '../views/task-notices'
import { agentsList, workingAgents } from './agents'
import type { StreamContext } from './stream'

// What the mirror keeps of the commands the main conversation left running in
// the background (a Bash or PowerShell call with `run_in_background`, one the
// engine or the person moved there, a Monitor), from the call's answer until its
// task notification, a TaskStop, or the session's end. Phones get the list with
// the agents (`agents.update`) and the count on the summary, so a session whose
// turn ended still reads as working while one runs. A copy is kept in `$.state`
// for the process, since a reload of the mod starts this module empty and the
// engine lists no background commands (mirror/recover.ts reads it back).

type Entry = NonNullable<Extract<Message, { type: 'agents.update' }>['background']>[number]
export type BackgroundRecord = BackgroundTask
export type BackgroundStatus = BackgroundTask['status']

/** The longest label a phone gets: a description, else the command's first line. */
const LABEL_MOST = 120
/** Ended ones kept per session for the list, the newest. */
const ENDED_KEPT = 20
/** The most of a task's output a phone gets at once: its end, as Claude Code's own view of a task shows the latest. */
export const OUTPUT_MOST = 16_384
/** Tools whose call can leave a command running, by the id their answer carries. */
const COMMAND_TOOLS = new Set(['Bash', 'PowerShell'])
/** Tools that stop a background task by id (TaskStop on every build checked; the older names too). */
const STOP_TOOLS = new Set(['TaskStop', 'KillShell', 'KillBash'])

const books = new Map<string, Map<string, BackgroundRecord>>()
/** Main-loop shell results for the current turn. Stop takes a snapshot before aborting it. */
const shells = new Map<string, { turnId: string; results: Set<Promise<string | undefined>> }>()

/** Where a session's list is kept for after a reload: `$.state` outlives one, and goes with the process, as its tasks do. */
const kept = atom({ plugin: 'afar', key: 'background' } as const, { sessionId: '', tasks: [] } as KeptBackground, { shape: 'background-1' })
/** Writes one after another, each the list as it stands then, so an older one never lands last. */
let keeping = Promise.resolve()

function book(sessionId: string) {
  let tasks = books.get(sessionId)
  if (!tasks) books.set(sessionId, tasks = new Map())
  return tasks
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
const word = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

function labelOf(input: Record<string, unknown>): string {
  const said = word(input.description) || (word(input.command).split(/\r?\n/, 1)[0] ?? '').trim()
  return said.length > LABEL_MOST ? said.slice(0, LABEL_MOST - 1) + '…' : said
}

/**
 * The task a tool's answer left running, if any: Bash's `backgroundTaskId`, a Monitor's `taskId`, or the id its text
 * names. Only a structured command result binds the engine's log to that task.
 */
function startedTask(tool: string, result: unknown): Pick<BackgroundRecord, 'taskId' | 'kind' | 'engineOutputFile'> | undefined {
  const output = record(result)
  if (tool === 'Monitor') {
    const taskId = word(output.taskId)
    return taskId ? { taskId, kind: 'monitor' } : undefined
  }
  if (!COMMAND_TOOLS.has(tool)) return undefined
  const said = typeof result === 'string' ? result : ''
  const taskId = word(output.backgroundTaskId) || (/moved to the background \(ID: ([\w-]+)\)/.exec(said)?.[1] ?? '')
  const engineOutputFile = output.backgroundOutputPath
  return taskId ? { taskId, kind: 'command', ...(typeof engineOutputFile === 'string' && { engineOutputFile }) } : undefined
}

type Call = { tool_use_id: string; tool: string; input: unknown; result?: unknown }

/** A main-loop call answered: a task it left running joins the list; a stop it made ends one. True when the list changed. */
export function backgroundCall(sessionId: string, call: Call, at: number): boolean {
  const input = record(call.input)
  if (STOP_TOOLS.has(call.tool)) return stopCall(sessionId, call, at)
  const started = startedTask(call.tool, call.result)
  if (!started) return false
  const tasks = book(sessionId)
  tasks.set(started.taskId, { ...started, toolUseId: call.tool_use_id, label: labelOf(input) || call.tool, startedAt: at, status: 'running' })
  prune(tasks)
  return true
}

/** Track only shells opened by the model in this turn. An interrupted hook can report its task, but cannot stop it. */
export function trackShell(sessionId: string, turnId: string, tool: string) {
  if (!COMMAND_TOOLS.has(tool)) return
  let turn = shells.get(sessionId)
  if (turn?.turnId !== turnId) shells.set(sessionId, turn = { turnId, results: new Set() })
  const results = turn.results
  let finish!: (id: string | undefined) => void
  const result = new Promise<string | undefined>(resolve => { finish = resolve })
  results.add(result)
  return (output?: unknown) => {
    const id = word(record(output).backgroundTaskId) || undefined
    if (!id) results.delete(result)
    finish(id)
  }
}

export function releaseShells(sessionId: string, turnId: string) {
  if (shells.get(sessionId)?.turnId === turnId) shells.delete(sessionId)
}

/** Use the phone command's engine context: the aborted Bash hook rejects further tool checks on 2.1.341. */
export async function stopTurn($: EngineInterface, sessionId: string, turnId: string, changed: () => void) {
  const turn = shells.get(sessionId)
  const results = turn?.turnId === turnId ? [...turn.results] : []
  await $.turn.abort({ turnId })
  await Promise.all(results.map(async pending => {
    const id = await pending
    if (id && (await stopBackground($, sessionId, id)).result === 'stopped') changed()
  }))
}

/** A stop the main loop made (TaskStop): the task it names ends. True when the list changed. */
function stopCall(sessionId: string, call: Call, at: number): boolean {
  const input = record(call.input)
  const taskId = word(record(call.result).task_id) || word(input.task_id) || word(input.shell_id)
  return !!taskId && ended(sessionId, taskId, 'stopped', at)
}

function ended(sessionId: string, taskId: string, status: BackgroundStatus, at: number): boolean {
  const task = books.get(sessionId)?.get(taskId)
  if (!task || task.status !== 'running') return false
  task.status = status
  task.endedAt = at
  prune(books.get(sessionId)!)
  return true
}

/** How a notice's status reads in the list. A monitor's `running` is one of its events, not its end. */
function statusOf(notice: TaskNotice): BackgroundStatus | undefined {
  switch (notice.status) {
    case 'completed': return 'done'
    case 'failed': return 'failed'
    case 'killed': case 'stopped': return 'stopped'
    default: return undefined
  }
}

/** A task notification arrived: the task it names ends, matched by its id or its call's. True when the list changed. */
export function backgroundNoticed(sessionId: string, notice: TaskNotice, at: number): boolean {
  const tasks = books.get(sessionId)
  const task = (notice.taskId && tasks?.get(notice.taskId)) ||
    [...tasks?.values() ?? []].find(t => notice.toolUseId !== undefined && t.toolUseId === notice.toolUseId)
  const status = statusOf(notice)
  return !!task && !!status && ended(sessionId, task.taskId, status, at)
}

/** Background tasks still running. */
export function workingBackground(sessionId: string): number {
  let count = 0
  for (const task of books.get(sessionId)?.values() ?? []) if (task.status === 'running') count++
  return count
}

/** The list phones show: every running task, oldest first, then the latest ended ones. */
export function backgroundList(sessionId: string): Entry[] {
  const all = [...books.get(sessionId)?.values() ?? []]
  const running = all.filter(t => t.status === 'running').sort((a, b) => a.startedAt - b.startedAt)
  const done = all.filter(t => t.status !== 'running').sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0))
  return [...running, ...done].map(t => ({
    taskId: t.taskId, label: t.label, kind: t.kind, status: t.status, startedAt: t.startedAt,
    ...(t.endedAt !== undefined && { endedAt: t.endedAt }),
  }))
}

/** The session's agents and background tasks, as phones get them whole at each change. */
export function agentsUpdate(sessionId: string): Extract<Message, { type: 'agents.update' }> {
  const background = backgroundList(sessionId)
  return { v: 1, type: 'agents.update', sessionId, agents: agentsList(sessionId), ...(background.length && { background }) }
}

/** The list to the phones and how many agents and tasks work to the summary, at once. */
export function shareBackground(c: StreamContext) {
  c.link.now(agentsUpdate(c.sessionId))
  c.setAgents?.(workingAgents(c.sessionId))
  c.setBackground?.(workingBackground(c.sessionId))
}

/**
 * A task notification the stream heard (live): the task it names ends, and phones hear it when that changed the list.
 * True then, for the caller to keep the list (keepBackground).
 */
export function backgroundTaskEnded(c: StreamContext, notice: TaskNotice): boolean {
  if (!backgroundNoticed(c.sessionId, notice, Date.now())) return false
  shareBackground(c)
  return true
}

/**
 * A mirror that closes (hidden, ended) keeps nothing of its tasks here: they end with the session. The copy kept for
 * the process stays, for a mirror that starts again (shown, or on another relay) to read back.
 */
export function forgetBackground(sessionId: string) {
  books.delete(sessionId)
  shells.delete(sessionId)
}

/** The session's list, kept where the next copy of the mod finds it (keptBackground): after each change to it. */
export function keepBackground($: EngineInterface, sessionId: string): void {
  keeping = keeping.then(async () => {
    // Gone with its mirror: the copy is left as it was, for a mirror that starts again to reconcile.
    const tasks = books.get(sessionId)
    if (tasks) await update($, kept, () => ({ sessionId, tasks: [...tasks.values()] }))
  }).catch(() => { /* A refused write costs only the list after a reload, as before there was a copy. */ })
}

/** The list kept for this session in this process; none when nothing was, or it is another session's. */
export async function keptBackground($: EngineInterface, sessionId: string): Promise<BackgroundRecord[]> {
  try {
    const held = await read($, kept)
    return held.sessionId === sessionId ? held.tasks : []
  } catch {
    return []
  }
}

/**
 * The tasks a mirror that stopped knew of, back in the list (mirror/recover.ts), less those the transcript says ended
 * while none listened: a notice or a stop no mirror heard. One the list holds already (heard live since) stays as it is.
 * True when the list changed.
 */
export function backgroundRestored(sessionId: string, tasks: readonly BackgroundRecord[], rows: readonly Row[], at: number): boolean {
  const held = book(sessionId)
  let isChanged = false
  for (const task of tasks) {
    if (held.has(task.taskId)) continue
    held.set(task.taskId, { ...task })
    isChanged = true
  }
  for (const row of rows) {
    if (row.role === 'user') for (const notice of taskNotices(row.text)) isChanged = backgroundNoticed(sessionId, notice, at) || isChanged
    for (const use of row.toolUses) {
      if (STOP_TOOLS.has(use.tool) && use.result !== undefined && !use.isError) isChanged = stopCall(sessionId, use, at) || isChanged
    }
  }
  prune(held)
  return isChanged
}

function prune(tasks: Map<string, BackgroundRecord>) {
  const done = [...tasks.values()].filter(t => t.status !== 'running').sort((a, b) => (a.endedAt ?? 0) - (b.endedAt ?? 0))
  for (const old of done.slice(0, Math.max(0, done.length - ENDED_KEPT))) tasks.delete(old.taskId)
}

/** Terminal colours and cursor moves, which a phone would show as stray characters. */
const ESCAPES = /\u001b\[[0-?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b[@-_]/g

/** Output as a terminal leaves it on screen: colours out, and of a line a carriage return rewrote, its last version. */
export function plainOutput(text: string): string {
  return text.replace(ESCAPES, '').replace(/\r\n/g, '\n').split('\n').map(line => line.slice(line.lastIndexOf('\r') + 1)).join('\n')
}

type Output = Omit<Extract<Message, { type: 'background.output' }>, 'v' | 'type' | 'sessionId' | 'taskId'>

/**
 * A task's output as its file holds it now: the last OUTPUT_MOST bytes, from a whole line, `isCut` when older output
 * was left out. With `reason` and no text where Afar knows no such task (`unknown`), no file was named for it
 * (`no-file`) or the file cannot be read (`unreadable`).
 */
export async function backgroundOutput($: EngineInterface, sessionId: string, taskId: string): Promise<Output> {
  const task = books.get(sessionId)?.get(taskId)
  if (!task) return { text: '', reason: 'unknown' }
  // Older saved tasks have an outputFile from text or a notice, with no record of who issued it.
  const file = task.engineOutputFile
  if (!file || file.split(/[\\/]/).pop() !== task.taskId + '.output') return { text: '', reason: 'no-file' }
  try {
    const { size, realPath, isLink, kind } = await $.fs.stat(file, { resolve: true })
    if (kind !== 'file' || isLink || !realPath || relativeTo(file, realPath) !== '' || await readVerdict($, [file, realPath]) !== 'allow') {
      return { text: '', reason: 'unreadable' }
    }
    const offset = Math.max(0, size - OUTPUT_MOST)
    // Before 2.1.328 a read takes no range: the whole file, its end kept.
    const isWhole = offset > 0 && !(await features($)).rangedRead
    const read = size === 0 ? '' : isWhole ? (await $.fs.read(realPath)).slice(-OUTPUT_MOST)
      : await $.fs.read(realPath, { offset, length: size - offset })
    const nextLine = offset > 0 ? read.indexOf('\n') + 1 : 0
    const text = plainOutput(nextLine < read.length ? read.slice(nextLine) : read)
    return { text, ...(offset > 0 && { isCut: true }) }
  } catch {
    return { text: '', reason: 'unreadable' }
  }
}

type Stopped = Omit<Extract<Message, { type: 'background.stopped' }>, 'v' | 'type' | 'sessionId' | 'taskId'>

/**
 * A phone's Stop, made as Claude's own TaskStop is: the session's permission verdict for that call first, so a rule
 * that denies it here denies the phone too (`refused`, with the engine's reason); an ask is the person's, and their
 * tap answers it. Then TaskStop runs; the task ends in the list once it did. `ended`: it was not running.
 */
export async function stopBackground($: EngineInterface, sessionId: string, taskId: string): Promise<Stopped> {
  if (books.get(sessionId)?.get(taskId)?.status !== 'running') return { result: 'ended' }
  const verdict = await $.tool.check({ tool: 'TaskStop', input: { task_id: taskId } }).catch(() => undefined)
  if (!verdict) return { result: 'failed' }
  if (verdict.ceiling === 'deny' || (verdict.decision !== 'allow' && verdict.decision !== 'ask')) {
    return { result: 'refused', ...(verdict.reason && { reason: verdict.reason }) }
  }
  const done = await $.tool.call({ tool: 'TaskStop', task_id: taskId }).catch(() => undefined)
  if (!done || typeof done.deny === 'string') return { result: done ? 'refused' : 'failed', ...(done?.deny && { reason: done.deny }) }
  if (done.isError) return { result: 'failed' }
  ended(sessionId, taskId, 'stopped', Date.now())
  return { result: 'stopped' }
}
