// Plays a transcript's entries through the mod's mirror as Claude Code raises
// them (prompt.submit, session.append, turn.start, turn.step, tool.call,
// turn.complete), into the session's real writer (mirror/link.ts relayLink)
// on a clock that follows the transcript's times. Returns every message the
// writer sent, with the time it went.
import type { On } from 'claude-code'
import { relayLink } from '../../src/mirror/link'
import { installStream, type StreamContext } from '../../src/mirror/stream'
import type { Message } from '../../src/vendor/deps.js'
import { blocksOf, textOf, timeOf, type Block, type Entry } from './entries'

export type Sent = { message: Message; at: number }
type Hook = (host: unknown, event: unknown, next: (e: unknown) => unknown) => any

const FRAME_HEAD = 'The afar plugin sent a message:\n'
const INTERRUPTED = /^\[Request interrupted by user(?: for tool use)?\]$/

/** A clock that runs what is due as the replay moves it on. */
export function manualClock(start: number) {
  let time = start
  let seq = 0
  const timers: { at: number; seq: number; run: () => void; isCancelled?: boolean }[] = []
  return {
    now: () => time,
    after(ms: number, run: () => void) {
      const timer = { at: time + Math.max(0, ms), seq: ++seq, run }
      timers.push(timer)
      return { cancel() { timer.isCancelled = true } }
    },
    /** Moves to `to`, running each timer due on the way, in order. */
    async advance(to: number) {
      for (;;) {
        await settle()
        const due = timers.filter(t => !t.isCancelled && t.at <= to).sort((a, b) => a.at - b.at || a.seq - b.seq)[0]
        if (!due) break
        timers.splice(timers.indexOf(due), 1)
        time = Math.max(time, due.at)
        due.run()
      }
      time = Math.max(time, to)
      await settle()
    },
  }
}

/** Lets promise chains (the writer's drain, the hooks' awaits) run out. */
export async function settle() { for (let i = 0; i < 20; i++) await Promise.resolve() }

export type Mirror = ReturnType<typeof mirrorFor>

/** The stream hooks installed over a real writer for `sessionId`, sending to `deliver`. */
export function mirrorFor(sessionId: string, start: number, deliver: (sent: Sent) => void, paceMs = 1000) {
  const clock = manualClock(start)
  const writer = relayLink(clock, () => true, async batch => {
    for (const { message, to } of batch) if (!to) deliver({ message, at: clock.now() })
  }, () => paceMs)
  const context: StreamContext = {
    sessionId, link: writer.link, setStatus() {}, setTurn() {}, turnRow() {}, after: (ms, run) => clock.after(ms, run),
  }
  const hooks = new Map<string, Hook>()
  installStream(((name: string, handler: Hook) => hooks.set(name, handler)) as unknown as On, () => context)
  const hook = (name: string) => hooks.get(name)!
  return { clock, writer, hook, context }
}

type Pending = { resolve: (value: unknown) => void; done: Promise<unknown> }

/** Replays `entries` (one conversation's chain) through `mirror`. */
export async function replay(mirror: Mirror, entries: Entry[], onPhonePrompt?: (text: string) => void) {
  const { clock, hook } = mirror
  const $ = { fs: { write: async () => {} }, ui: { log() {}, status() {} }, store: { get: async () => undefined, set: async () => {} } }
  const tools = new Map<string, Pending>()
  let turn: { id: string; step: number; answer: string; started: number; replyId?: string } | undefined
  let stepBlocks: Block[] = []
  let stepEntry: Entry | undefined
  /** When the reply being gathered began: its first block's time. */
  let stepStart = 0

  const append = async (e: Entry, door: string, message: object, origin: object = { kind: 'engine' }) => {
    const event = { door, message, uuid: e.uuid, origin }
    await hook('session.append')($, event, async () => ({ message, uuid: e.uuid }))
  }

  /** The assistant blocks gathered for one model reply, streamed as one turn.step. */
  async function flushStep() {
    if (!turn || !stepBlocks.length) return
    const blocks = stepBlocks
    stepBlocks = []
    await clock.advance(stepStart)
    const index = turn.step++
    const chunks: object[] = []
    blocks.forEach((b, i) => {
      if (b.type === 'thinking' && typeof b.thinking === 'string') chunks.push({ kind: 'thinking', index: i, text: b.thinking })
      else if (b.type === 'text' && typeof b.text === 'string') chunks.push({ kind: 'text', index: i, text: b.text })
      else if (b.type === 'tool_use') chunks.push({ kind: 'tool', index: i, id: b.id, name: b.name }, { kind: 'input', index: i, json: JSON.stringify(b.input ?? {}) })
    })
    chunks.push({ kind: 'stop', stopReason: blocks.some(b => b.type === 'tool_use') ? 'tool_use' : 'end_turn', usage: null })
    const text = blocks.filter(b => b.type === 'text').map(b => b.text).join('')
    if (text) turn.answer = text
    const result = { turnId: turn.id, index, answer: text, toolUses: [], stopReason: 'end_turn', usage: null }
    async function* source() { for (const chunk of chunks) yield chunk; return result }
    const stream = hook('turn.step')($, { turnId: turn.id, index, model: 'replay', messageCount: 1 },
      () => Object.assign(source(), { result: Promise.resolve(result) }))
    for (let entry = await stream.next(); !entry.done; entry = await stream.next()) { /* the chunks reach the terminal */ }
    // Each call the reply made runs now, its result when the transcript has it.
    for (const b of blocks) {
      if (b.type !== 'tool_use' || typeof b.id !== 'string') continue
      let resolve!: (value: unknown) => void
      const answered = new Promise(r => { resolve = r })
      const done = hook('tool.call')($, { tool_use_id: b.id, tool: b.name, ...(b.input ?? {}) }, () => answered)
      tools.set(b.id, { resolve, done: Promise.resolve(done).catch(() => undefined) })
    }
    await clock.advance(timeOf(stepEntry!) || clock.now())
  }

  async function endTurn(reason: 'answer' | 'aborted', at: number) {
    await flushStep()
    if (!turn) return
    // A call the transcript never answered ends with its turn, as an interrupted one does.
    for (const [id, pending] of tools) { pending.resolve({ result: undefined, isError: true }); await pending.done; tools.delete(id) }
    await hook('turn.complete')($, { turnId: turn.id, reason, answer: turn.answer, durationMs: at - turn.started }, async () => ({}))
    turn = undefined
    await clock.advance(at)
  }

  async function startTurn(e: Entry, text: string, at: number) {
    if (turn) await endTurn('answer', at)
    turn = { id: 'turn-' + e.uuid, step: 0, answer: '', started: at }
    await hook('turn.start')($, { turnId: turn.id, text }, async () => ({ turnId: turn!.id }))
  }

  for (const e of entries) {
    const at = timeOf(e) || clock.now()
    if (e.type === 'assistant') {
      const id = e.message?.id
      if (stepBlocks.length && id !== turn?.replyId) await flushStep()
      if (!turn) await startTurn({ uuid: 'resumed-' + e.uuid }, '', at)
      turn!.replyId = id
      if (!stepBlocks.length) stepStart = at
      stepEntry = e
      stepBlocks.push(...blocksOf(e.message?.content))
      continue
    }
    await flushStep()
    await clock.advance(at)
    if (e.type === 'user') {
      const blocks = blocksOf(e.message?.content)
      const results = blocks.filter(b => b.type === 'tool_result')
      if (results.length) {
        for (const r of results) {
          const pending = tools.get(r.tool_use_id)
          if (!pending) continue
          pending.resolve({ result: e.toolUseResult, ...(r.is_error === true && { isError: true }) })
          await pending.done
          tools.delete(r.tool_use_id)
        }
        await append(e, 'tool-result', { type: 'user', role: 'user', content: blocks }, { kind: 'tool', tool: 'unknown' })
        continue
      }
      const text = textOf(blocks)
      if (e.isCompactSummary === true) { await append(e, 'compaction', { type: 'user', role: 'user', isMeta: true, content: blocks }); continue }
      if (e.isMeta === true) {
        // A peer's message starts a turn of its own; any other note rides the request under way.
        if (/<(cross-session-message|agent-message)\b/.test(text) && !turn) await startTurn(e, text, at)
        continue
      }
      if (INTERRUPTED.test(text.trim())) { await endTurn('aborted', at); continue }
      if (/^\s*<(command-name|local-command-stdout|local-command-stderr|bash-input|bash-stdout)>/.test(text)) {
        await append(e, 'command', { type: 'user', role: 'user', content: blocks }, { kind: 'composer' })
        // A command that expands into a prompt starts a turn, its tags as the turn's text.
        const next = entries[entries.indexOf(e) + 1]
        if (/<command-name>/.test(text) && next && (next.isMeta === true || next.type === 'assistant')) await startTurn(e, text, at)
        continue
      }
      const isPhone = text.startsWith(FRAME_HEAD)
      const origin = isPhone ? { kind: 'plugin', name: 'afar' } : text.includes('<task-notification>') ? { kind: 'engine' } : { kind: 'composer' }
      if (isPhone) onPhonePrompt?.(text)
      if (origin.kind !== 'engine') await hook('prompt.submit')($, { origin, text: isPhone ? text : text }, async () => ({ text }))
      await append(e, 'prompt', { type: 'user', role: 'user', content: blocks }, origin)
      await startTurn(e, text, at)
      continue
    }
    if (e.type === 'attachment' && e.attachment?.type === 'queued_command') {
      const prompt = e.attachment.prompt
      const content = blocksOf(prompt)
      const text = textOf(content)
      const isPerson = (e.attachment.commandMode ?? 'prompt') === 'prompt'
      if (isPerson) await hook('prompt.submit')($, { origin: { kind: 'composer' }, text, ...(turn && { turnId: turn.id }) }, async () => ({ text }))
      if (turn) await append(e, 'attachment', { type: 'attachment', name: 'queued_command', isMeta: true, content }, { kind: 'composer' })
      else await startTurn(e, text, at)
      continue
    }
    if (e.type === 'system') {
      const door = e.subtype === 'compact_boundary' ? 'compaction' : e.subtype === 'local_command' ? 'command' : 'notice'
      await append(e, door, { type: 'system', name: e.subtype, content: [{ type: 'text', text: typeof e.content === 'string' ? e.content : '' }] })
      if (e.subtype === 'turn_duration' && turn) await endTurn('answer', at)
    }
  }
  await endTurn('answer', clock.now())
  await clock.advance(clock.now() + 60_000)
}
