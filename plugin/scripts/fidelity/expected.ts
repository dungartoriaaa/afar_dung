// What Claude Code shows for a transcript, read from its entries directly and
// independently of the mod: the person's rows, Claude's text and thoughts,
// tool rows with their outcome, and the lines the terminal prints.
import { blocksOf, textOf, timeOf, type Entry } from './entries'
import { norm, type Item } from './items'

const FRAME = /^The afar plugin sent a message:\n([\s\S]*)\n\nThis is how Claude Code surfaces a prompt a plugin submits between turns[^\n]*$/
const INTERRUPTED = /^\[Request interrupted by user(?: for tool use)?\]$/
const REMINDERS = /^\s*(?:<(system-reminder|local-command-caveat)\b[^>]*>[\s\S]*?<\/\1>\s*)+/
const COMMAND = /<command-name>\s*\/?([^<\s]+)\s*<\/command-name>/
const ARGS = /<command-args>([\s\S]*?)<\/command-args>/
const OUTPUT = /<(local-command-stdout|local-command-stderr|bash-stdout|bash-stderr)>([\s\S]*?)<\/\1>/g
const BASH = /<bash-input>([\s\S]*?)<\/bash-input>/
const TAGS = /<(command-message|command-name|command-args|command-contents|local-command-stdout|local-command-stderr|bash-input|bash-stdout|bash-stderr)>[\s\S]*?<\/\1>/g
// eslint-disable-next-line no-control-regex
const ESCAPES = /\u001b\[[0-9;?]*[A-Za-z]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g
const AGENTS = new Set(['Agent', 'Task'])
// The lines a phone's photos and files are named by in its prompt, which the phone draws as the photos and chips.
const ATTACHED = /^\[(?:Photo from my phone: .+|Attached file: .+)\]$/gm

/** A command's output as the terminal leaves it on screen. */
const outputText = (text: string) => text.replace(ESCAPES, '').replace(/\r\n/g, '\n').replace(/[^\n]*\r/g, '').trim()

function commandRows(text: string, at: number): Item[] {
  const name = COMMAND.exec(text)?.[1]
  const shell = BASH.exec(text)?.[1]?.trim()
  const args = ARGS.exec(text)?.[1]?.trim()
  const line = name ? '/' + name + (args ? ' ' + args : '') : shell ? '!' + shell : undefined
  const outputs = [...text.matchAll(OUTPUT)].map(m => outputText(m[2]!)).filter(Boolean)
  return [...(line ? [{ cat: 'command', key: norm(line), label: 'slash command', at }] : []),
    ...outputs.map(output => ({ cat: 'output', key: norm(output), label: 'command output', at }))]
}

/** The rows one person-side text shows as, or none (`label` for the person's own prompt). */
function userRows(text: string, images: number, at: number, label: string): Item[] {
  const framed = FRAME.exec(text)?.[1]
  if (framed !== undefined) return [{ cat: 'prompt:phone', key: norm(framed), label: 'phone message', at }, ...imageRows(framed, images, at)]
  const visible = text.replace(REMINDERS, '')
  if (!visible.trim()) return []
  if (INTERRUPTED.test(visible.trim())) return [{ cat: 'interrupted', key: '', label: 'interrupt', at }]
  if (visible.includes('<task-notification>')) return [{ cat: 'notification', key: '', label: 'task notification', at }]
  if (/^\s*(?:(?:Another Claude session|A peer session) sent a message[^<\n]*:\n)?<(cross-session-message|agent-message)\b/.test(visible)) {
    return [{ cat: 'message', key: '', label: 'session message', at }]
  }
  if (!visible.replace(TAGS, '').trim()) return commandRows(visible, at)
  return [{ cat: 'prompt:computer', key: norm(visible.replace(ATTACHED, '')), label, at }, ...imageRows(visible, images, at)]
}

const imageRows = (owner: string, images: number, at: number): Item[] =>
  Array.from({ length: images }, (_, i) => ({ cat: 'image', key: norm(owner).slice(0, 40) + '#' + i, label: 'pasted image', at }))

/** Whether a hook's line shows in the terminal: an error, a timeout, or a stop hook that printed or failed. */
function hookShown(e: Entry): boolean {
  if (e.type === 'attachment') return ['hook_non_blocking_error', 'hook_error_during_execution', 'hook_cancelled', 'hook_blocking_error']
    .includes(e.attachment?.type)
  return e.type === 'system' && e.subtype === 'stop_hook_summary' && ((e.hookErrors?.length ?? 0) > 0 || e.preventedContinuation === true)
}

export function expectedItems(entries: Entry[]): Item[] {
  const items: Item[] = []
  const outcome = new Map<string, 'done' | 'failed'>()
  for (const e of entries) {
    if (e.type !== 'user') continue
    for (const b of blocksOf(e.message?.content)) {
      if (b.type === 'tool_result' && typeof b.tool_use_id === 'string') outcome.set(b.tool_use_id, b.is_error === true ? 'failed' : 'done')
    }
  }
  /** The last person-side text was one no model answers: the engine's stand-in reply then shows as nothing. */
  let isQuiet = false
  /** A turn is under way: a person's text that comes now is a mid-turn message. */
  let isWorking = false
  for (const e of entries) {
    const at = timeOf(e)
    if (e.type === 'assistant') {
      isWorking = true
      for (const b of blocksOf(e.message?.content)) {
        if (b.type === 'thinking' && typeof b.thinking === 'string' && b.thinking.trim()) items.push({ cat: 'thinking', key: norm(b.thinking), at })
        else if (b.type === 'text' && typeof b.text === 'string' && b.text.trim()) {
          if (!(isQuiet && b.text === 'No response requested.')) items.push({ cat: 'text', key: norm(b.text), label: "Claude's text", at })
        } else if (b.type === 'tool_use' && typeof b.id === 'string') {
          const status = outcome.get(b.id) ?? 'running'
          items.push(AGENTS.has(b.name) ? { cat: 'agent', key: b.id + ':' + status, label: 'subagent row', at }
            : { cat: 'step', key: b.id + ':' + status, label: status === 'failed' ? 'tool step (error)' : 'tool step', at })
        }
      }
      continue
    }
    if (e.type === 'user' && e.isCompactSummary !== true) {
      const blocks = blocksOf(e.message?.content)
      if (blocks.some(b => b.type === 'tool_result')) { isQuiet = false; continue }
      const text = textOf(blocks)
      // The engine's own notes for the model: shown as nothing, but a peer's message, a notification or a command.
      if (e.isMeta === true && !/<(cross-session-message|agent-message)\b/.test(text)) continue
      const rows = userRows(text, blocks.filter(b => b.type === 'image').length, at, isWorking ? 'computer prompt' : 'computer prompt')
      if (rows.length) isQuiet = rows.at(-1)!.cat === 'interrupted' || rows.at(-1)!.cat === 'output'
      if (rows.some(r => r.cat === 'interrupted')) isWorking = false
      items.push(...rows)
      continue
    }
    if (e.type === 'attachment' && e.attachment?.type === 'queued_command') {
      const prompt = e.attachment.prompt
      const text = typeof prompt === 'string' ? prompt : textOf(blocksOf(prompt))
      const isPerson = (e.attachment.commandMode ?? 'prompt') === 'prompt'
      const rows = isPerson ? userRows(text, Array.isArray(prompt) ? blocksOf(prompt).filter(b => b.type === 'image').length : 0, at, 'mid-turn message')
        : [{ cat: 'notification', key: '', label: 'task notification', at }]
      items.push(...rows)
      continue
    }
    if (hookShown(e)) { items.push({ cat: 'hook', key: '', label: 'hook output', at }); continue }
    if (e.type !== 'system') continue
    if (e.subtype === 'compact_boundary') items.push({ cat: 'compacted', key: '', label: 'compaction', at })
    else if (e.subtype === 'local_command' && typeof e.content === 'string') items.push(...commandRows(e.content, at))
    else if (e.subtype === 'api_error') items.push({ cat: 'api-error', key: '', label: 'API error line', at })
    else if (e.subtype === 'informational' && typeof e.content === 'string' && e.content.trim()) items.push({ cat: 'notice', key: '', label: 'system notice', at })
    if (e.subtype === 'turn_duration' || e.subtype === 'stop_hook_summary') isWorking = false
  }
  return items
}
