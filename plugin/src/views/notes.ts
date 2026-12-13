import type { Message } from '../vendor/deps.js'
import { unframed } from './prompt'
import { taskNotices, type TaskNotice } from './task-notices'

/**
 * What one user text of the transcript reads as in Claude Code's own view: the
 * person's words, a slash command and its output, an interruption, another
 * session's message, or a compaction. Text the engine adds for the model alone
 * (reminders, the local-command caveat, a skill's body) reads as nothing.
 */
export type Piece =
  | { kind: 'prompt'; text: string }
  | { kind: 'command'; text: string }
  | { kind: 'output'; text: string }
  | { kind: 'interrupted' }
  | { kind: 'message'; from: string; text: string }
  | { kind: 'compacted' }
  | { kind: 'task'; notice: TaskNotice }

type Note = Extract<Message, { type: 'turn.note' }>
/** A slash command's printed answer on the phone; the terminal keeps the whole of it. */
export const COMMAND_OUTPUT_MAX = 16_000

/** The engine's stand-in answer to a turn no model answered, which Claude Code never shows. */
export const NO_RESPONSE = 'No response requested.'

const INTERRUPTED = /^\[Request interrupted by user(?: for tool use)?\]$/
// How the engine opens a compaction's summary (2.1.287 to 2.1.335), both sentences: a prompt may quote the first.
const COMPACTED = /^This session is being continued from a previous conversation that ran out of context\. The summary (?:below covers|of that conversation is not included)/
// What the engine puts ahead of a text for the model alone; only whole blocks at the start are its own.
// A build may put attributes on the closing tag too (`</system-reminder id="...">`).
const HIDDEN_HEAD = /^\s*<(system-reminder|local-command-caveat|task-notification|side-sessions-event|user-prompt-submit-hook)(?:\s[^>]*)?>/
// How the engine hands the model what the person sent mid-turn (seen on 2.1.335 on), beside a tool's result.
const MID_TURN = /^The user sent a new message while you were working:\n([\s\S]*?)(?:\n\nThis is how Claude Code surfaces messages the user sends mid-turn[^\n]*)?$/
// The same frame as one whole reminder: how 2.1.337 on hands the model a prompt taken mid-turn (`sentAs: "system"`), tags
// with or without attributes; Desktop's own reminders can sit inside it, ahead of the words.
const REMINDED = /^<system-reminder\b[^>]*>([\s\S]*)<\/system-reminder(?:\s[^>]*)?>$/
// Another session's message as the engine delivers it, the whole text: the line naming it, the
// wrapper, then its advice after a blank line. A prompt that quotes a wrapper is a prompt.
const MESSAGE = /^(?:(?:Another Claude session|A peer session) sent a message[^<\n]*:\n)?<(cross-session-message|agent-message)\b([^>]*)>([\s\S]*)<\/\1>(?:\n\n[\s\S]*)?$/
const COMMAND_TAGS = /<(command-message|command-name|command-args|command-contents|skill-format|local-command-stdout|local-command-stderr|bash-input|bash-stdout|bash-stderr)>[\s\S]*?<\/\1>/g
const OUTPUT = /<(local-command-stdout|local-command-stderr|bash-stdout|bash-stderr)>([\s\S]*?)<\/\1>/g
const NAME = /<command-name>\s*\/?([^<\s]+)\s*<\/command-name>/
const ARGS = /<command-args>([\s\S]*?)<\/command-args>/
const BASH = /<bash-input>([\s\S]*?)<\/bash-input>/
// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g
// A terminal link or title (OSC 8, OSC 0): its words stay, the sequence goes.
// eslint-disable-next-line no-control-regex
const OSC = /\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]+/g
/** Longest note text a phone is sent; the computer keeps the rest. */
const NOTE_MAX = 4000
/** Longest sender name a phone is sent: a session's name, a mod's. */
const FROM_MAX = 60

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const decoded = (text: string) => text.replace(/&(amp|lt|gt|quot|apos);/g, (_, name: string) => ENTITIES[name]!)
const cut = (text: string, max = NOTE_MAX) => (text.length > max ? text.slice(0, max - 1) + '…' : text)

/** A command's output as the terminal left it: no escape codes, and a line rewritten by `\r` as it ended. */
function outputText(text: string): string {
  return text.replace(OSC, '').replace(ANSI, '').replace(/\r\n/g, '\n').replace(/[^\n]*\r/g, '').trim()
}

/** A sender's name on one short line, whatever its maker put in it. */
function nameText(text: string): string {
  return cut(text.replace(OSC, '').replace(ANSI, '').replace(CONTROL, ' ').replace(/\s+/g, ' ').trim(), FROM_MAX)
}

/** Who sent a message, by the wrapper's attributes: the session's name, else its address. */
function sender(attributes: string): string {
  const named = new Map([...attributes.matchAll(/([\w-]+)="([^"]*)"/g)].map(a => [a[1]!, decoded(a[2]!)]))
  return (named.get('from-name') || named.get('name') || named.get('from') || '').trim()
}

/** A slash command as typed (`/review src`), or a shell line run with `!`. */
function commandLine(text: string): string | undefined {
  const name = NAME.exec(text)?.[1]
  if (name) {
    const args = ARGS.exec(text)?.[1]?.trim()
    return '/' + name + (args ? ' ' + args : '')
  }
  const shell = BASH.exec(text)?.[1]?.trim()
  return shell ? '!' + shell : undefined
}

/** A text made of command tags alone: the command, then its output. */
function commandPieces(text: string): Piece[] {
  // A skill's body, loaded for the model when it or the person called the skill.
  if (text.includes('<skill-format>')) return []
  const command = commandLine(text)
  const outputs = [...text.matchAll(OUTPUT)].map(m => outputText(m[2]!)).filter(Boolean)
  return [...(command ? [{ kind: 'command' as const, text: command }] : []),
    ...outputs.map(output => ({ kind: 'output' as const, text: output }))]
}

/** The text without the blocks for the model the engine put ahead of it, and those blocks. */
function withoutHead(text: string): { rest: string; cut: string } {
  let rest = text
  for (let head = HIDDEN_HEAD.exec(rest); head; head = HIDDEN_HEAD.exec(rest)) {
    // A Desktop reminder can contain another reminder. Only its matching outer close ends the hidden block.
    const tags = new RegExp('<(/?)' + head[1] + '(?:\\s[^>]*)?>', 'g')
    tags.lastIndex = head[0].length
    let depth = 1
    for (let tag = tags.exec(rest); tag; tag = tags.exec(rest)) {
      depth += tag[1] ? -1 : 1
      if (!depth) break
    }
    if (depth) break
    rest = rest.slice(tags.lastIndex)
  }
  return { rest, cut: text.slice(0, text.length - rest.length) }
}

/** The person's words in a message Claude Code delivered into a running turn, bare or in a reminder; undefined for any other text. */
export function midTurnWords(text: string): string | undefined {
  const trimmed = text.trim()
  const words = MID_TURN.exec(trimmed)?.[1] ?? MID_TURN.exec(REMINDED.exec(trimmed)?.[1]?.trim() ?? '')?.[1]
  return words === undefined ? undefined : typedWords(words)
}

/**
 * What the person typed, without the reminders Claude Desktop sends ahead of it in the same prompt (2.1.341):
 * only whole blocks at the start are the engine's.
 */
export function typedWords(text: string): string {
  const { rest, cut } = withoutHead(text)
  return cut ? rest.trim() : text
}

/**
 * `isPerson`: the person sent it (typed it at the computer, or a phone did), as its
 * submission or origin says. Their words are a prompt whatever they quote, or a
 * slash command when made of its tags alone; so are words in Afar's frame. Only
 * text nobody vouches for is read by the engine's wrappers, each the whole text.
 */
export function userPieces(raw: string, isPerson = false): Piece[] {
  const framed = unframed(raw)
  const said = midTurnWords(framed)
  const text = said ?? framed
  const isOwn = isPerson || framed !== raw || said !== undefined
  // The person's words are theirs whatever they quote; text nobody vouches for loses the engine's blocks at its start.
  const kept = isOwn ? { rest: text, cut: '' } : withoutHead(text)
  // A task's notice is never the person's: one line each, also where a reminder wraps it.
  const tasks = taskNotices(kept.cut).map((notice): Piece => ({ kind: 'task', notice }))
  return [...wordPieces(text, kept.rest, isOwn), ...tasks]
}

function wordPieces(text: string, visible: string, isOwn: boolean): Piece[] {
  if (!visible.trim()) return []
  // Only a text made of command tags alone is a command: a prompt may quote one.
  if (!visible.replace(COMMAND_TAGS, '').trim()) return commandPieces(visible)
  if (isOwn) return [{ kind: 'prompt', text: visible === text ? text : visible.trim() }]
  if (INTERRUPTED.test(visible.trim())) return [{ kind: 'interrupted' }]
  if (COMPACTED.test(visible.trimStart())) return [{ kind: 'compacted' }]
  const message = MESSAGE.exec(visible.trim())
  if (message) return [{ kind: 'message', from: sender(message[2]!), text: decoded(message[3]!.trim()) }]
  return [{ kind: 'prompt', text: visible === text ? text : visible.trim() }]
}

/** The rows a phone shows for the pieces that are not prompts, each with its own id under `rowId`. */
export function notes(sessionId: string, rowId: string, pieces: readonly Piece[]): Note[] {
  return pieces.flatMap((piece, index): Note[] => {
    const id = index ? rowId + ':' + index : rowId
    const note = (kind: string, text = '', from?: string): Note =>
      ({ v: 1, type: 'turn.note', sessionId, rowId: id, kind, text: cut(text), ...(from !== undefined && { from: nameText(from) }) })
    switch (piece.kind) {
      case 'prompt': return []
      case 'message': return [note('message', piece.text, piece.from)]
      case 'task': return [taskNote(sessionId, id, piece.notice)]
      case 'command': case 'output': return [note(piece.kind, piece.text)]
      default: return [note(piece.kind)]
    }
  })
}

/** Another mod's line in the transcript, under its name, as Claude Code dims it. */
export function noticeNote(sessionId: string, rowId: string, text: string, plugin: string): Note {
  return { v: 1, type: 'turn.note', sessionId, rowId, kind: 'notice', text: cut(text.trim()), from: nameText(plugin) }
}

/** Longest result of a task a phone is sent, opened under its line on a tap. */
const RESULT_MAX = 2000

/** A background task's notice as one quiet line: the engine's summary, and its result to open on a tap. */
export function taskNote(sessionId: string, rowId: string, notice: TaskNotice): Note {
  const status = notice.status === 'completed' ? 'done' : notice.status === 'failed' ? 'failed'
    : notice.status === 'killed' || notice.status === 'stopped' ? 'stopped' : undefined
  const text = notice.summary.replace(CONTROL, ' ').trim() || (notice.kind === 'command' ? 'Background command' : 'Background task')
  return { v: 1, type: 'turn.note', sessionId, rowId, kind: 'task', text: cut(text, 400),
    ...(status && { status }), ...(notice.result && { detail: cut(outputText(notice.result), RESULT_MAX) }) }
}
