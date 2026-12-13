/**
 * The notices Claude Code puts into the conversation as user-role text for the
 * model alone: a background task's `<task-notification>`, a `<system-reminder>`,
 * and the like. The person never typed them, so phones never show them as the
 * person's message; a task's notice reads as one quiet line instead.
 */

/** One `<task-notification>`: which task, how it ended, and the engine's one-line summary. */
export type TaskNotice = {
  taskId?: string
  toolUseId?: string
  /** `completed`, `failed`, `killed`, `stopped`, or `running` for a monitor's event. */
  status?: string
  /** The engine's line ("Background command "Build" completed (exit code 0)"), entities decoded. */
  summary: string
  /** What ran: a background command, an agent, a monitor, or another kind of task. */
  kind: 'command' | 'agent' | 'monitor' | 'task'
  /** What an agent answered, when the notice carries it. */
  result?: string
  /** The file the engine writes the task's output to. */
  outputFile?: string
}

// Blocks the engine adds for the model, anywhere in a user text, each whole.
const ENGINE_BLOCK = /<(task-notification|system-reminder|local-command-caveat|side-sessions-event|user-prompt-submit-hook)\b[^>]*>[\s\S]*?<\/\1(?:\s[^>]*)?>/g
const TASK = /<task-notification\b[^>]*>([\s\S]*?)<\/task-notification>/g
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const decoded = (text: string) => text.replace(/&(amp|lt|gt|quot|apos);/g, (_, name: string) => ENTITIES[name]!)

function field(body: string, name: string): string | undefined {
  const found = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(body)?.[1]?.trim()
  return found ? decoded(found) : undefined
}

function kindOf(summary: string): TaskNotice['kind'] {
  if (/^Background (?:shell )?command\b/.test(summary)) return 'command'
  if (/^Monitor\b/.test(summary)) return 'monitor'
  if (/^Agent\b/.test(summary)) return 'agent'
  return 'task'
}

/** The task notices in a text, in order; one with no summary says nothing a person could read, so none. */
export function taskNotices(text: string): TaskNotice[] {
  return [...text.matchAll(TASK)].flatMap(m => {
    const body = m[1]!
    const summary = field(body, 'summary')
    if (!summary) return []
    const taskId = field(body, 'task-id')
    const toolUseId = field(body, 'tool-use-id')
    const status = field(body, 'status')
    const result = field(body, 'result')
    const outputFile = field(body, 'output-file')
    return [{ ...(taskId && { taskId }), ...(toolUseId && { toolUseId }), ...(status && { status }), summary, kind: kindOf(summary),
      ...(result && { result }), ...(outputFile && { outputFile }) }]
  })
}

/** The text without any block the engine added for the model; the person's own words stay. */
export function withoutEngineBlocks(text: string): string {
  return text.replace(ENGINE_BLOCK, '')
}

/** True when the text holds a block the engine added, so it is not all the person's. */
export function hasEngineBlocks(text: string): boolean {
  ENGINE_BLOCK.lastIndex = 0
  const found = ENGINE_BLOCK.test(text)
  ENGINE_BLOCK.lastIndex = 0
  return found
}
