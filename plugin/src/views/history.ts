import type { EngineInterface } from 'claude-code'
import { features } from '../compat/features'
import { cutApi, isDerivedId, recentApi, recentRows, type ApiRow, type Row } from '../compat/session'
import type { Message } from '../vendor/deps.js'
import { imageRef, imageReply, imagesIn, sizeOfId } from './images'
import { OLDER_READ_MOST } from './older'
import { shotRef } from './shots'
import { unframed } from './prompt'
import { COMMAND_OUTPUT_MAX, NO_RESPONSE, midTurnWords, notes, typedWords, userPieces } from './notes'
import { toolStep } from './tool'
import { withSentFiles } from '../files/sent'
import { readWindow, type Read } from './transcript-window'
import { transcriptFile } from '../mirror/activity'
import { withSavedDeliveries } from './saved-deliveries'

export function blockId(turnId: string, step: number, block: number): string {
  return step === 0 ? turnId + ':' + block : turnId + ':' + step + ':' + block
}

/** `isPerson`: typed by the person (at the computer, through Remote Control, on a phone), so their words whatever they quote. */
export type PromptSource = { from: 'computer' | 'phone'; rowId?: string; turnId?: string; nextStep?: number; isPerson?: true }
// The API block view preserves assistant block order but omits UUIDs and
// prompt origin. Keep only identity metadata for prompts observed while live.
const origins = new Map<string, PromptSource>()
// The ids prompts had live, by their text: a build before 2.1.328 reads the
// transcript without ids, so its rows get made-up ones (compat/session.ts)
// and are given their live ids back here, newest first.
const liveIds = new Map<string, string[]>()
export function rememberPrompt(sessionId: string, uuid: string, prompt: PromptSource, text?: string) {
  origins.set(sessionId + '/' + uuid, prompt)
  if (origins.size > 100) origins.delete(origins.keys().next().value!)
  if (!text) return
  const key = sessionId + '/' + text
  const ids = liveIds.get(key) ?? []
  if (!ids.includes(uuid)) ids.push(uuid)
  liveIds.set(key, ids)
  if (liveIds.size > 100) liveIds.delete(liveIds.keys().next().value!)
}

/** What was remembered live of a prompt with these words, the newest: its row and who sent it. */
function rememberedByText(sessionId: string, text: string): PromptSource | undefined {
  const uuid = liveIds.get(sessionId + '/' + text)?.at(-1)
  return uuid ? origins.get(sessionId + '/' + uuid) : undefined
}

/**
 * The record of a prompt with these words written to the transcript and not yet shown as any row: the turn it
 * starts puts its row on it, so a history page names the row as it showed live.
 */
export function writtenPrompt(sessionId: string, text: string): PromptSource | undefined {
  const written = rememberedByText(sessionId, text)
  return written && !written.rowId ? written : undefined
}

/** Made-up ids of prompt rows replaced by the ids those prompts had live, matched by text from the newest. */
function withLiveIds(sessionId: string, rows: Row[]): Row[] {
  const left = new Map<string, string[]>()
  const result = [...rows]
  for (let i = result.length - 1; i >= 0; i--) {
    const row = result[i]!
    if (row.role !== 'user' || !row.uuid || !isDerivedId(row.uuid) || !row.text) continue
    // Remembered as the phone's own words; the transcript keeps the frame around them.
    const key = sessionId + '/' + unframed(row.text)
    if (!left.has(key)) left.set(key, [...(liveIds.get(key) ?? [])])
    const uuid = left.get(key)!.pop()
    if (uuid) result[i] = { ...row, uuid }
  }
  return result
}

type Block = { type: string; [key: string]: unknown }

/** Who sent a prompt a transcript file holds as taken mid-turn (views/transcript.ts); undefined for any other block. */
function queuedFrom(block: Block): 'phone' | 'computer' | undefined {
  return block.queuedFrom === 'phone' || block.queuedFrom === 'computer' ? block.queuedFrom : undefined
}

function userStart(row: Row, blocks: Block[], end: number, prompts: Map<object, string>) {
  const results = new Set(row.toolResults?.map(result => result.tool_use_id))
  for (let i = end - 1; i >= 0; i--) {
    const block = blocks[i]!
    if (row.uuid && prompts.get(block) === row.uuid) return i
    if (block.type === 'tool_result' && typeof block.tool_use_id === 'string' &&
        results.delete(block.tool_use_id) && !results.size) return i
  }
  return -1
}

function assistantStart(row: Row, blocks: Block[], end: number, includeThinking: boolean) {
  let text = row.text
  let tool = row.toolUses.length - 1
  for (let i = end - 1; i >= 0; i--) {
    const block = blocks[i]!
    if (block.type === 'text' && typeof block.text === 'string') {
      const suffix = text.endsWith(block.text) ? block.text : block.text + '\n'
      if (!text.endsWith(suffix)) continue
      text = text.slice(0, text.length - suffix.length)
    } else if (block.type === 'tool_use' && tool >= 0 && block.id === row.toolUses[tool]!.tool_use_id) {
      tool--
    } else if (block.type !== 'thinking') continue
    if (text || tool >= 0) continue
    if (includeThinking) while (i > 0 && blocks[i - 1]!.type === 'thinking') i--
    return i
  }
  return -1
}

// API history may include older rows back to the nearest clean user message.
// Walk back through the native range to identify its first content block.
// A normalized assistant message can combine adjacent native assistant rows.
function rangeStart(native: Row[], api: ApiRow[], promptIds: Map<object, string>): [number, number] {
  let message = api.length - 1
  let end = api[message]?.content.length ?? 0
  let isFound = false
  for (let r = native.length - 1; r >= 0; r--) {
    const row = native[r]!
    const prior = native[r - 1]
    const includeThinking = !(prior?.role === 'assistant' && !prior.text && !prior.toolUses.length)
    for (let m = message; m >= 0; m--) {
      const current = api[m]!
      if (row.role !== current.role) continue
      const limit = m === message ? end : current.content.length
      const first = row.role === 'user' ? userStart(row, current.content, limit, promptIds)
        : assistantStart(row, current.content, limit, includeThinking)
      if (first >= 0) {
        message = m
        end = first
        isFound = true
        break
      }
    }
  }
  // No row of the range found in the API form: the page shows all of it, never nothing.
  return isFound ? [message, end] : [0, 0]
}

/**
 * The API form's user messages with their texts as the rows hold them. Where
 * the engine joins user rows into one message (a slash command, its output,
 * the next prompt), a text followed by another text gains a line break at the
 * seam (2.1.287 to 2.1.335), which its row's text lacks.
 */
function withoutSeams(messages: ApiRow[]): ApiRow[] {
  return messages.map(msg => {
    if (msg.role !== 'user') return msg
    const isSeam = (block: ApiRow['content'][number], i: number) => block.type === 'text' && typeof block.text === 'string' &&
      block.text.endsWith('\n') && msg.content[i + 1]?.type === 'text'
    if (!msg.content.some(isSeam)) return msg
    return { ...msg, content: msg.content.map((block, i) => (isSeam(block, i) ? { ...block, text: (block.text as string).slice(0, -1) } : block)) }
  })
}

/**
 * Transcript messages a thread opens with; "Load earlier" asks for more, up to the most.
 * A page goes as one envelope per row, and the relay keeps 2,000 envelopes per room.
 */
export const HISTORY_FIRST = 50
export const HISTORY_MOST = 450

export async function history($: EngineInterface, sessionId: string, last = HISTORY_FIRST): Promise<Message[]> {
  return (await historyPage($, sessionId, last)).rows
}

/** The newest `last` transcript messages as rows, and whether older ones exist. */
export async function historyPage($: EngineInterface, sessionId: string, last: number): Promise<{ rows: Message[]; hasMore: boolean }> {
  const page = await historyRead($, sessionId, last)
  return { ...page, rows: await withFilesSent($, page.rows) }
}

/** historyPage's rows before the files they sent are looked at: for reads cut further before they are sent. */
export async function historyRead($: EngineInterface, sessionId: string, last: number): Promise<{ rows: Message[]; hasMore: boolean }> {
  const [read, messages] = await Promise.all([recentRows($, last), recentApi($, last)])
  const page = historyRows(sessionId, read, messages, last)
  if (!page.rows.length) return page
  const disk = await savedBranch($, sessionId, read, last).catch(() => undefined)
  if (!disk) return page
  const older = compactedPage(sessionId, read, last, disk)
  if (older) return older
  const saved = savedDeliveries(sessionId, read, last, disk)
  return saved ? { ...page, rows: withSavedDeliveries(page.rows, saved.rows, saved.ids) } : page
}

/** The live API stops at compaction. Only extend a complete, matching suffix. */
function compactedPage(sessionId: string, native: Row[], last: number, disk: Read) {
  if (!disk.compacted || native.length >= last || disk.rows.length <= native.length) return
  const page = historyRows(sessionId, disk.rows.slice(-last), cutApi(disk.messages, last), last)
  return { rows: page.rows, hasMore: disk.rows.length > last || (!disk.isWhole && disk.canGrow) }
}

/** A file still showing an older branch supplies nothing to the live page. */
async function savedBranch($: EngineInterface, sessionId: string, rows: Row[], last: number) {
  if (!rows.length || rows.some(row => !row.uuid || isDerivedId(row.uuid))) return
  const file = await transcriptFile($, sessionId)
  if (!file) return
  const stat = await $.fs.stat(file)
  if (stat.kind !== 'file') return
  const { rangedRead } = await features($)
  const read = await readWindow($, sessionId, { file, size: stat.size, mtimeMs: stat.mtimeMs }, last, rangedRead)
  if (!read) return
  // A shared tip alone cannot vouch for the preceding prompts or their images.
  const offset = read.rows.length - rows.length
  if (offset < 0 || !rows.every((row, i) => row.uuid === read.rows[offset + i]?.uuid)) return
  return read
}

function savedDeliveries(sessionId: string, rows: Row[], last: number, read: Read) {
  if (!read.messages.some(msg => msg.content.some(queuedFrom))) return
  const ids = new Set(rows.map(row => row.uuid))
  const deliveries = new Set<string>()
  const page = historyRows(sessionId, read.rows.filter(row => ids.has(row.uuid)), read.messages, last, deliveries)
  return { rows: page.rows, ids: deliveries, messages: read.messages }
}

/** An image the native API omitted, only if the verified history page shows its reference. */
export async function savedDeliveryImage($: EngineInterface, sessionId: string, mediaId: string) {
  if (sizeOfId(mediaId) === undefined) return
  const native = await recentRows($, OLDER_READ_MOST)
  const disk = await savedBranch($, sessionId, native, OLDER_READ_MOST)
  if (!disk) return undefined
  const older = compactedPage(sessionId, native, OLDER_READ_MOST, disk)
  if (older) return older.rows.some(m => m.type === 'media.ref' && m.mediaId === mediaId)
    ? imageReply(sessionId, mediaId, disk.messages) : undefined
  const saved = savedDeliveries(sessionId, native, OLDER_READ_MOST, disk)
  if (saved?.rows.some(m => m.type === 'media.ref' && m.mediaId === mediaId && saved.ids.has(m.rowId)))
    return imageReply(sessionId, mediaId, saved.messages)
  return undefined
}

/** Files Claude sent, by the paths a phone opens them by, and their sizes. */
export function withFilesSent($: EngineInterface, rows: Message[]): Promise<Message[]> {
  return Promise.all(rows.map(row => withSentFiles($, row)))
}

/**
 * The rows a phone shows for the transcript's newest `last` rows (`read`) and
 * their Messages API form (`joined`): the live session's, or a closed
 * conversation's read from its file (views/closed.ts).
 */
export function historyRows(sessionId: string, read: Row[], joined: ApiRow[], last: number, deliveries?: Set<string>): { rows: Message[]; hasMore: boolean } {
  const transcript = withLiveIds(sessionId, read)
  const messages = withoutSeams(joined)
  // Only turn user text from the transcript into a prompt. The normalized
  // API view can also carry reminders, tool_result contents and attachments.
  const prompts = new Map<string, string[]>()
  const tools = new Map(transcript.flatMap(row => row.toolUses.map(use => [use.tool_use_id, use] as const)))
  const outcomes = new Map<string, 'failed' | 'done'>()
  for (const row of transcript) {
    if (row.role !== 'user' || !row.uuid || !row.text) continue
    if (row.toolResults?.length && !origins.has(sessionId + '/' + row.uuid)) continue
    // Claude Desktop sends its reminders as blocks of their own ahead of the person's words, which the row's text joins.
    for (const key of new Set([row.text, typedWords(row.text)])) {
      const matches = prompts.get(key) ?? []
      matches.push(row.uuid)
      prompts.set(key, matches)
    }
  }
  // A ranged API read can walk farther back to a clean user message. Match
  // newest first so repeated prompts in that prefix cannot steal a newer UUID.
  const promptIds = new Map<object, string>()
  for (let m = messages.length - 1; m >= 0; m--) {
    const msg = messages[m]!
    if (msg.role !== 'user') continue
    for (let i = msg.content.length - 1; i >= 0; i--) {
      const block = msg.content[i]!
      if (block.type === 'tool_result' && typeof block.tool_use_id === 'string') {
        outcomes.set(block.tool_use_id, block.is_error === true ? 'failed' : 'done')
        continue
      }
      if (block.type !== 'text' || typeof block.text !== 'string' || queuedFrom(block)) continue
      const uuid = prompts.get(block.text)?.pop()
      if (uuid) promptIds.set(block, uuid)
    }
  }

  const [startMessage, startBlock] = rangeStart(transcript, messages, promptIds)
  const rows: Message[] = []
  let turnId = sessionId + ':history'
  let step = 0
  /** A phone's component command may finish while this page is read. Use its live note id for its output too. */
  let commandOutputId: string | undefined
  const appendNotes = (id: string, pieces: Parameters<typeof notes>[2]) => {
    const shown = notes(sessionId, id, pieces)
    if (!commandOutputId) {
      rows.push(...shown)
      return
    }
    const output = pieces.flatMap(piece => piece.kind === 'output' ? [piece.text] : [])
    if (output.length) {
      rows.push({ v: 1, type: 'turn.note', sessionId, rowId: commandOutputId, kind: 'output',
        text: output.join('\n\n').slice(0, COMMAND_OUTPUT_MAX) })
      commandOutputId = undefined
    }
    rows.push(...shown.filter(note => note.kind !== 'output'))
  }
  /** Tool rows this page shows, whose results' images go under them. */
  const steps = new Set<string>()
  /** The last user text is one no model answers (an interruption, a command's output), which the engine answers with NO_RESPONSE. */
  let isQuiet = false
  for (const [m, msg] of messages.entries()) {
    if (m < startMessage) continue
    /** The prompt row this message shows, whose pasted images go under it. */
    let promptRow: string | undefined
    /** Photos of a prompt taken mid-turn, placed under its row as they come: one message can hold several such prompts. */
    let taken: string | undefined
    const placed = new Set<Block>()
    if (msg.role === 'user') isQuiet = false
    for (const [index, block] of msg.content.entries()) {
      if (m === startMessage && index < startBlock) continue
      if (msg.role === 'user') {
        if (block.type === 'tool_result') isQuiet = false
        const photo = taken && block.type === 'image' ? imagesIn([block])[0] : undefined
        if (photo && taken) {
          rows.push(imageRef(sessionId, taken, photo.image))
          placed.add(block)
        }
        if (block.type !== 'text' || typeof block.text !== 'string') continue
        taken = undefined
        // A prompt Claude Code took into this turn, read from its transcript file (views/transcript.ts): the person's row,
        // under the id and sender it had live where this process saw it.
        const sender = queuedFrom(block)
        if (sender) {
          commandOutputId = undefined
          const live = typeof block.queuedId === 'string' ? origins.get(sessionId + '/' + block.queuedId) : rememberedByText(sessionId, block.text)
          taken = live?.rowId ?? (typeof block.queuedId === 'string' ? block.queuedId : blockId(turnId, step, index) + ':said')
          deliveries?.add(taken)
          rows.push({ v: 1, type: 'turn.start', sessionId, turnId: taken, text: block.text, from: live?.from ?? sender })
          isQuiet = false
          continue
        }
        // Read as Claude Code shows it: a command, an interruption or another session's message is
        // no prompt of the person's, and what the engine adds for the model shows as nothing. Words
        // seen live as the person's are theirs whatever they quote.
        const uuid = promptIds.get(block)
        const prompt = uuid ? origins.get(sessionId + '/' + uuid) : undefined
        const pieces = userPieces(block.text, prompt?.isPerson)
        const last = pieces.at(-1)?.kind
        if (last) isQuiet = last === 'interrupted' || last === 'output'
        // What the person sent while Claude worked, delivered beside a tool's result: their row, under this turn,
        // as it showed live (its row and sender remembered by its words), with the images after it.
        const midTurn = !uuid && midTurnWords(block.text) !== undefined ? pieces.find(piece => piece.kind === 'prompt') : undefined
        if (midTurn && 'text' in midTurn) {
          commandOutputId = undefined
          const live = rememberedByText(sessionId, midTurn.text)
          promptRow = live?.rowId ?? blockId(turnId, step, index) + ':said'
          rows.push({ v: 1, type: 'turn.start', sessionId, turnId: promptRow, text: midTurn.text, from: live?.from ?? 'computer' })
          rows.push(...notes(sessionId, promptRow + ':note', pieces.filter(piece => piece !== midTurn)))
          continue
        }
        if (!uuid) {
          appendNotes(blockId(turnId, step, index) + ':note', pieces)
          continue
        }
        const owner = prompt?.turnId ?? uuid
        if (owner !== turnId || !prompt?.rowId || prompt.rowId === owner) {
          turnId = owner
          step = prompt?.nextStep ?? 0
        }
        const rowId = prompt?.rowId ?? uuid
        // A command is the person's row too, so a stop and the turn it starts read as for a prompt.
        const said = pieces.find(piece => piece.kind === 'prompt' || piece.kind === 'command')
        if (said && 'text' in said) {
          commandOutputId = said.kind === 'command' && prompt?.from === 'phone' && rowId.startsWith('cmd:') ? rowId + ':out' : undefined
          promptRow = rowId
          rows.push({ v: 1, type: 'turn.start', sessionId, turnId: rowId, text: said.text,
            from: prompt?.from ?? 'computer', ...(said.kind === 'command' && { isCommand: true }) })
        }
        appendNotes(rowId + ':note', pieces.filter(piece => piece !== said))
      } else if (block.type === 'tool_use' && typeof block.name === 'string' && typeof block.id === 'string') {
        const use = tools.get(block.id)
        const status = outcomes.get(block.id) ??
          (use?.isError ? 'failed' : use?.result !== undefined || use?.text !== undefined ? 'done' : 'running')
        rows.push(toolStep(sessionId, block.id, block.name, status, block.input, use?.result))
        steps.add(block.id)
        // A screenshot the browser saved goes under its row; its file is not in the transcript.
        const shot = shotRef(sessionId, block.id)
        if (shot) rows.push(shot)
      } else if (block.type === 'thinking' || block.type === 'text') {
        const text = block.type === 'thinking' ? block.thinking : block.text
        // The engine's stand-in, where no model answered; the model's own words are shown.
        if (block.type === 'text' && text === NO_RESPONSE && isQuiet) continue
        if (typeof text === 'string' && text) rows.push({ v: 1, type: 'turn.delta', sessionId,
          rowId: blockId(turnId, step, index), text, ...(block.type === 'thinking' && { kind: 'thinking' }) })
      }
    }
    if (msg.role === 'assistant') step++
    // Each image after the row it belongs to; one whose row this page does not show is left out.
    else for (const { toolUseId, image } of imagesIn(msg.content.filter(block => !placed.has(block)))) {
      const rowId = toolUseId === undefined ? promptRow : steps.has(toolUseId) ? toolUseId : undefined
      if (rowId) rows.push(imageRef(sessionId, rowId, image))
    }
  }
  // A full page may have more behind it; a short one is the whole transcript.
  return { rows, hasMore: transcript.length >= last }
}
