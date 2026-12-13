import type { Message } from '../vendor/deps.js'
import { browserCode, browserText, browserTool, isTypingChecked } from './browser'
import { cellDiff, editDiff, writeDiff, type Diff } from './diff'
import { toolStep } from './tool'

type Request = Extract<Message, { type: 'decision.request' }>
export type Question = NonNullable<Request['questions']>[number]
/** What the phone shows for one decision; `text` is also the notification line's source. */
export type DecisionView = { kind: 'command' | 'edit' | 'question' | 'plan' | 'tool'; text: string; diff?: Diff;
  questions?: Question[] }

/** The plan the phone renders; longer plans end with a pointer to the computer. */
const PLAN_CHARS = 48_000
/** Files larger than this are compared without their surroundings. */
const FILE_BYTES = 2_000_000
/** Typed text a browser decision shows: its first line, as long as a command row's. */
const ASKED_TYPED_CHARS = 160
/** A generic tool's input as its decision shows it: each field, then all of them, cut to this. */
const FIELD_CHARS = 300
const INPUT_CHARS = 2_000

/** Reads at most `limit` bytes of a text file. */
export type ReadText = (path: string, limit: number) => Promise<string | undefined>
/** Whether something is at a path; without it, a file that cannot be read counts as missing. */
export type Exists = (path: string) => Promise<boolean>

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {}
}
const string = (value: unknown) => typeof value === 'string' ? value : undefined

/** AskUserQuestion's questions as asked, or undefined when the input is not that shape. */
export function questionsOf(input: unknown, acceptsNotes = false): Question[] | undefined {
  const raw = record(input).questions
  if (!Array.isArray(raw) || !raw.length) return undefined
  const questions: Question[] = []
  for (const value of raw) {
    const q = record(value)
    const question = string(q.question), header = string(q.header) ?? ''
    if (!question || !Array.isArray(q.options)) return undefined
    const options = q.options.map(record).flatMap(o => {
      const label = string(o.label)
      if (!label) return []
      const description = string(o.description), preview = string(o.preview)
      return [{ label, ...(description && { description }), ...(preview && { preview }) }]
    })
    questions.push({ header, question, multiSelect: q.multiSelect === true, options, ...(acceptsNotes && { acceptsNotes }) })
  }
  return questions
}

const encoder = new TextEncoder()

/** The whole file; else, for a file that is there, why it cannot be compared (larger than FILE_BYTES, or unreadable). */
async function readSmall(read: ReadText, path: string, exists?: Exists): Promise<{ text?: string; unknown?: Unknown }> {
  const text = await read(path, FILE_BYTES + 1).catch(() => undefined)
  if (text !== undefined) return encoder.encode(text).length <= FILE_BYTES ? { text } : { unknown: 'too-large' }
  return await exists?.(path).catch(() => false) ? { unknown: 'unreadable' } : {}
}
type Unknown = 'too-large' | 'unreadable'

/**
 * A generic tool's input, one field a line, as Claude Code's prompt lists it: a line of text as it is, anything else
 * as JSON; a field the summary already says is left out.
 */
function inputLines(input: unknown, summary: string): string {
  const fields = Object.entries(record(input)).filter(([, value]) => !(typeof value === 'string' && summary.includes(value)))
  const lines = fields.map(([key, value]) => {
    const shown = typeof value === 'string' && !value.includes('\n') ? value : JSON.stringify(value) ?? ''
    return `${key}: ${shown.length > FIELD_CHARS ? shown.slice(0, FIELD_CHARS - 1) + '…' : shown}`
  }).join('\n')
  return lines.length > INPUT_CHARS ? lines.slice(0, INPUT_CHARS - 1) + '…' : lines
}

/**
 * The phone's view of a permission request: a command whole, an edit as a
 * diff, a question with its options, a plan as markdown, anything else as the
 * tool row's summary over its input. Heavy work happens here, not on the phone.
 */
export async function decisionView(tool: string, input: unknown, read: ReadText, exists?: Exists): Promise<DecisionView> {
  const args = record(input)
  switch (tool) {
    case 'Bash': case 'PowerShell':
      return { kind: 'command', text: string(args.command) || tool }
    case 'Edit': {
      const file = string(args.file_path) ?? ''
      const before = string(args.old_string) ?? '', after = string(args.new_string) ?? ''
      const existing = file ? (await readSmall(read, file)).text : undefined
      return { kind: 'edit', text: file || tool, diff: editDiff(file, before, after, args.replace_all === true, existing) }
    }
    case 'Write': {
      const file = string(args.file_path) ?? ''
      const existing = file ? await readSmall(read, file, exists) : {}
      return { kind: 'edit', text: file || tool, diff: writeDiff(file, string(args.content) ?? '', existing.text, existing.unknown) }
    }
    case 'NotebookEdit': {
      const file = string(args.notebook_path) ?? ''
      return { kind: 'edit', text: file || tool, diff: cellDiff(file, string(args.new_source) ?? '') }
    }
    case 'AskUserQuestion': {
      const questions = questionsOf(input, true)
      if (questions) return { kind: 'question', text: questions[0]!.question, questions }
      break
    }
    case 'ExitPlanMode': {
      // The engine adds the plan's text to the request's input.
      const plan = string(args.plan)?.trim() ?? ''
      return { kind: 'plan', text: plan.length > PLAN_CHARS ? plan.slice(0, PLAN_CHARS) + '\n\n…' : plan }
    }
  }
  // Asked to allow typing, the person sees the text itself, as Claude Code's own dialog shows it,
  // once its field passed the password, code and card check (browser/serve.ts); before that, none.
  // A script or DevTools command shows whole, as a shell command does.
  const browser = browserTool(tool)
  const code = browser && browserCode(browser, args)
  if (code) return { kind: 'command', text: code }
  if (browser) return { kind: 'tool', text: browserText(browser, 'running', args, '', isTypingChecked(args) ? ASKED_TYPED_CHARS : 0) }
  const summary = toolStep('', '', tool, 'running', input).text
  const fields = inputLines(input, summary)
  return { kind: 'tool', text: summary + (fields && '\n' + fields) }
}

/**
 * A notification's text, which a locked phone shows: a command whole (the
 * push shortens it), a browser step without any text it types, anything else
 * its first line.
 */
export function headline(view: DecisionView, tool = '', input?: unknown): string {
  const browser = browserTool(tool)
  if (browser) return browserText(browser, 'running', record(input), '', 0)
  if (view.kind === 'command') return view.text
  const first = view.text.split(/\r?\n/).find(line => line.trim())?.replace(/^#+\s*/, '').trim() ?? ''
  return first.length > 160 ? first.slice(0, 159) + '…' : first
}
