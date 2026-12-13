import type { EngineInterface, EventName, On } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { installStream, type StreamContext } from '../src/mirror/stream'
import { rememberSender } from '../src/mirror/notices'
import { historyPage } from '../src/views/history'
import { userPieces } from '../src/views/notes'
import { taskNotices } from '../src/views/task-notices'
import type { Message } from '../src/vendor/deps.js'

// Shapes as Claude Code 2.1.33x writes them (seen in real transcripts), every value a placeholder.
const NOTICE = '<task-notification>\n<task-id>task-1</task-id>\n<tool-use-id>call-1</tool-use-id>\n' +
  '<output-file>OUTPUT_FILE</output-file>\n<status>completed</status>\n' +
  '<summary>Background command &quot;Build the docs&quot; completed (exit code 0)</summary>\n</task-notification>'
const AGENT_NOTICE = '<task-notification>\n<task-id>task-2</task-id>\n<tool-use-id>call-2</tool-use-id>\n' +
  '<output-file>OUTPUT_FILE</output-file>\n<status>failed</status>\n<summary>Agent "Check the tests" failed</summary>\n' +
  '<note>NOTE</note>\n<result>RESULT LINE ONE\n\nRESULT LINE TWO</result>\n<usage><total_tokens>1</total_tokens></usage>\n</task-notification>'
const REMINDED = '<system-reminder>\nREMINDER TEXT\n\n' + NOTICE + '\n</system-reminder>'
const MID_TURN = 'The user sent a new message while you were working:\nFIRST LINE\nSECOND LINE\n\n' +
  'This is how Claude Code surfaces messages the user sends mid-turn, within the running turn. Address the message above.'
/** A one-pixel PNG, as the Messages API holds an image. */
const IMAGE = { type: 'image', source: { type: 'base64', media_type: 'image/png',
  data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' } }
const text = (value: string) => ({ type: 'text', text: value })

function capture() {
  const sent: Message[] = []
  const context: StreamContext = {
    sessionId: 'session', setTurn() {}, setStatus() {},
    link: { now(m) { sent.push(m) }, paced(m) { sent.push(m) }, endBlock() {}, endTurn() {}, present: () => true },
  }
  const hooks = new Map<string, unknown>()
  installStream(((name: string, handler: unknown) => hooks.set(name, handler)) as unknown as On, () => context)
  const host = { ui: { log: async () => {} }, session: { append: async () => ({}) } }
  function fire(name: EventName, event: object, result: object) {
    const handler = hooks.get(name) as (h: object, e: object, next: (e: object) => Promise<object>) => Promise<object>
    return handler(host, event, async () => result)
  }
  async function append(uuid: string, door: string, origin: object, content: object[], name?: string) {
    const message = { type: door === 'attachment' ? 'attachment' : 'user', ...(name && { name }), content }
    await fire('session.append', { door, uuid, origin, message }, { uuid, message })
  }
  return { sent, fire, append }
}

const kinds = (sent: Message[]) => sent.map(m => (m.type === 'turn.note' ? 'note:' + m.kind : m.type))

test('a task notification is read as its notice, never as the person\'s words, wherever the engine put it', () => {
  expect(taskNotices(NOTICE)).toEqual([{ taskId: 'task-1', toolUseId: 'call-1', status: 'completed',
    summary: 'Background command "Build the docs" completed (exit code 0)', kind: 'command', outputFile: 'OUTPUT_FILE' }])
  expect(taskNotices(AGENT_NOTICE)[0]).toMatchObject({ kind: 'agent', status: 'failed', result: 'RESULT LINE ONE\n\nRESULT LINE TWO' })
  expect(userPieces(NOTICE).map(p => p.kind)).toEqual(['task'])
  expect(userPieces(REMINDED).map(p => p.kind)).toEqual(['task'])
  // A reminder alone shows nothing, nor a notice without a summary; words after the engine's blocks keep their row.
  expect(userPieces('<system-reminder>\nREMINDER\n</system-reminder>')).toEqual([])
  expect(userPieces(REMINDED + '\nPROMPT')).toEqual([{ kind: 'prompt', text: 'PROMPT' }, expect.objectContaining({ kind: 'task' })])
  expect(userPieces('<task-notification><task-id>1</task-id></task-notification>')).toEqual([])
  expect(userPieces(MID_TURN)).toEqual([{ kind: 'prompt', text: 'FIRST LINE\nSECOND LINE' }])
})

test('a notification that starts its own turn shows as one quiet line, not a prompt row', async () => {
  const { sent, fire } = capture()
  await fire('prompt.submit', { origin: { kind: 'task-notification' }, text: NOTICE }, { text: NOTICE })
  await fire('turn.start', { turnId: 't1', text: NOTICE }, { turnId: 't1' })
  expect(kinds(sent)).toEqual(['note:task'])
  expect(sent[0]).toMatchObject({ rowId: 't1:task:0', text: 'Background command "Build the docs" completed (exit code 0)', status: 'done' })
})

test('mid-turn, the person\'s words and image and a notification delivered beside them each show as they should', async () => {
  const { sent, fire, append } = capture()
  const human = { kind: 'composer' }
  await fire('prompt.submit', { origin: human, text: 'START' }, { text: 'START' })
  await fire('turn.start', { turnId: 't1', text: 'START' }, { turnId: 't1' })
  sent.length = 0
  // The person's message with a screenshot, then a notification, delivered as queued commands.
  await fire('prompt.submit', { origin: human, turnId: 't1', text: '[Image #1] FIRST LINE\nSECOND LINE' }, { text: '[Image #1] FIRST LINE\nSECOND LINE' })
  await fire('prompt.submit', { origin: { kind: 'task-notification' }, turnId: 't1', text: AGENT_NOTICE }, { text: AGENT_NOTICE })
  await append('u-human', 'attachment', human, [IMAGE, text('FIRST LINE\nSECOND LINE')], 'queued_command')
  await append('u-notice', 'attachment', { kind: 'task-notification' }, [text(AGENT_NOTICE)], 'queued_command')
  expect(kinds(sent)).toEqual(['turn.start', 'media.ref', 'note:task'])
  expect(sent[0]).toMatchObject({ turnId: 'u-human', text: 'FIRST LINE\nSECOND LINE', from: 'computer' })
  expect(sent[1]).toMatchObject({ rowId: 'u-human' })
  expect(sent[2]).toMatchObject({ kind: 'task', status: 'failed', detail: 'RESULT LINE ONE\n\nRESULT LINE TWO' })
  expect(sent.some(m => m.type === 'turn.start' && m.text.includes('<task-notification>'))).toBe(false)
})

test('one delivered message holding a notification and the person\'s words shows both, nothing merged or dropped', async () => {
  const { sent, fire, append } = capture()
  await fire('prompt.submit', { origin: { kind: 'composer' }, text: 'START' }, { text: 'START' })
  await fire('turn.start', { turnId: 't1', text: 'START' }, { turnId: 't1' })
  sent.length = 0
  await append('u-both', 'delivery', { kind: 'composer' }, [text(REMINDED), text(MID_TURN), IMAGE])
  expect(kinds(sent)).toEqual(['note:task', 'turn.start', 'media.ref'])
  expect(sent[1]).toMatchObject({ turnId: 'u-both', text: 'FIRST LINE\nSECOND LINE', from: 'computer' })
})

test('a phone\'s message the engine delivers without this mod hearing its submit still shows once, as the phone\'s', async () => {
  const { sent, fire, append } = capture()
  await fire('prompt.submit', { origin: { kind: 'composer' }, text: 'START' }, { text: 'START' })
  await fire('turn.start', { turnId: 't1', text: 'START' }, { turnId: 't1' })
  sent.length = 0
  rememberSender('FROM THE PHONE', 'Phone')
  await append('u-phone', 'delivery', { kind: 'plugin', name: 'afar', asUser: true }, [text('FROM THE PHONE')])
  expect(sent.filter(m => m.type === 'turn.start')).toEqual([
    { v: 1, type: 'turn.start', sessionId: 'session', turnId: 'u-phone', text: 'FROM THE PHONE', from: 'phone' }])
})

test('a history page shows the person\'s mid-turn words and image as their row and a notification as its line', async () => {
  const transcript = [
    { role: 'user', uuid: 'first', text: 'START', toolUses: [] },
    { role: 'assistant', uuid: 'a1', text: '', toolUses: [{ tool_use_id: 'call-0', tool: 'Bash', input: {}, text: 'ok' }] },
    { role: 'user', uuid: 'idle-notice', text: NOTICE, toolUses: [] },
  ]
  const api = [
    { role: 'user', content: [text('START')] },
    { role: 'assistant', content: [{ type: 'tool_use', id: 'call-0', name: 'Bash', input: {} }] },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'call-0', content: 'ok' }, text(MID_TURN), IMAGE, text(REMINDED)] },
    { role: 'assistant', content: [text('ANSWER')] },
    { role: 'user', content: [text(NOTICE)] },
  ]
  const host = { session: { messages: async (args: { as?: string }) => (args.as ? api : transcript) } } as unknown as EngineInterface
  const { rows } = await historyPage(host, 'history-session', 50)
  expect(kinds(rows)).toEqual(['turn.start', 'step.update', 'turn.start', 'note:task', 'media.ref', 'turn.delta', 'note:task'])
  expect(rows[2]).toMatchObject({ type: 'turn.start', text: 'FIRST LINE\nSECOND LINE', from: 'computer' })
  expect(rows[4]).toMatchObject({ type: 'media.ref', rowId: (rows[2] as { turnId: string }).turnId })
  expect(rows.some(m => m.type === 'turn.start' && m.text.includes('<'))).toBe(false)
})
