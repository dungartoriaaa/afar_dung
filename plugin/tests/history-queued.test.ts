import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { entriesMessages, type Entry } from '../src/views/transcript'
import { historyRead, historyRows, rememberPrompt, savedDeliveryImage } from '../src/views/history'
import { withSavedDeliveries } from '../src/views/saved-deliveries'
import type { Message } from '../src/vendor/deps.js'

// A transcript file as Claude Code 2.1.341 writes one in Claude Desktop (shapes seen in a real transcript, every value a
// placeholder): a prompt Claude took into the running turn is no user row but a `queued_command` attachment with the
// words as sent, and its queue records (`queue-operation`) follow, which are no message at all.
const desktopNote = { type: 'text', text: '<system-reminder>\nDESKTOP STATUS NOTE\n</system-reminder>' }
const image = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBORw0KGgo=' } }
const queued = (uuid: string, parentUuid: string, prompt: unknown, origin: object) => ({
  type: 'attachment', uuid, parentUuid, isSidechain: false,
  attachment: { type: 'queued_command', prompt, source_uuid: 'src-' + uuid, delivery_id: 'del-' + uuid, commandMode: 'prompt', origin,
    timestamp: '2026-01-01T00:00:00.000Z', sentAs: 'system' },
  rendered: [{ content: '<system-reminder>\nframed\n</system-reminder>' }], renderedRole: 'system', entrypoint: 'claude-desktop',
})
const ENTRIES: Entry[] = [
  { type: 'user', uuid: 'u1', parentUuid: null, isSidechain: false, origin: { kind: 'human' }, entrypoint: 'claude-desktop',
    message: { role: 'user', content: [image, desktopNote, { type: 'text', text: 'START' }] } },
  { type: 'assistant', uuid: 'a1', parentUuid: 'u1', message: { id: 'm1', role: 'assistant', content: [{ type: 'tool_use', id: 'call-0', name: 'Bash', input: { command: 'ls' } }] } },
  { type: 'user', uuid: 'r1', parentUuid: 'a1', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'call-0', content: 'ok' }] }, toolUseResult: {} },
  // Typed at the computer mid-turn, Desktop's reminder and a photo with it.
  queued('q1', 'r1', [image, desktopNote, { type: 'text', text: 'RENAME THE FILE' }], { kind: 'human' }),
  // Sent from the phone (Afar's `asUser` prompt).
  queued('q2', 'q1', 'SHIP IT', { kind: 'plugin', name: 'afar', asUser: true }),
  // A background task's notice delivered the same way: never the person's words.
  queued('q3', 'q2', '<task-notification><summary>Done</summary></task-notification>', { kind: 'task-notification' }),
  { type: 'queue-operation', operation: 'enqueue', timestamp: '2026-01-01T00:00:01.000Z', sessionId: 's', content: 'RENAME THE FILE' },
  { type: 'assistant', uuid: 'a2', parentUuid: 'q3', message: { id: 'm2', role: 'assistant', content: [{ type: 'text', text: 'Renamed and shipped.' }] } },
]

test('a history page read from a transcript file shows each prompt taken mid-turn once, in order, as its sender\'s, without reminders', () => {
  const read = entriesMessages(ENTRIES)
  const { rows } = historyRows('closed-queued', read.rows, read.messages, 50)
  const prompts = rows.flatMap(m => (m.type === 'turn.start' ? [[m.turnId, m.text, m.from]] : []))
  expect(prompts).toEqual([['u1', 'START', 'computer'], ['q1', 'RENAME THE FILE', 'computer'], ['q2', 'SHIP IT', 'phone']])
  // Claude's answer after them stays in the turn they were taken into, as it streamed live.
  expect(rows.flatMap(m => (m.type === 'turn.delta' ? [[m.rowId, m.text]] : []))).toEqual([['u1:1:0', 'Renamed and shipped.']])
  // The photo typed with it goes under its row; no reminder, frame or queue record shows anywhere.
  expect(rows.flatMap(m => (m.type === 'media.ref' ? [m.rowId] : []))).toEqual(['u1', 'q1'])
  expect(JSON.stringify(rows)).not.toMatch(/DESKTOP STATUS NOTE|system-reminder|task-notification|framed/)
})

test('a queued prompt drops whole nested Desktop reminders and keeps quoted markup in the person\'s words', () => {
  const reminder = '<system-reminder id="outer">status <system-reminder id="inner">more</system-reminder id="inner"> still hidden</system-reminder id="outer">'
  const words = 'Keep this example: <system-reminder>quoted</system-reminder>\nThen continue.'
  const read = entriesMessages([...ENTRIES,
    queued('q4', 'a2', reminder + '\n' + words, { kind: 'human' }),
    queued('silent', 'a2', reminder, { kind: 'human' }),
  ])
  const { rows } = historyRows('nested-queued', read.rows, read.messages, 50)
  expect(rows.flatMap(m => (m.type === 'turn.start' ? [[m.turnId, m.text]] : []))).toEqual([
    ['u1', 'START'], ['q1', 'RENAME THE FILE'], ['q2', 'SHIP IT'], ['q4', words],
  ])
})

test('only a person\'s queued prompt attached to the selected conversation appears in history', () => {
  const human = { kind: 'human' }
  const command = queued('command', 'a2', 'Run command', human)
  command.attachment.commandMode = 'bash'
  const read = entriesMessages([...ENTRIES,
    queued('other-mod', 'a2', 'Another plugin', { kind: 'plugin', name: 'another', asUser: true }),
    queued('not-as-user', 'a2', 'Plugin maintenance', { kind: 'plugin', name: 'afar', asUser: false }),
    queued('task', 'a2', 'Task finished', { kind: 'task-notification' }),
    { ...queued('side', 'a2', 'Subagent prompt', human), isSidechain: true },
    queued('rewound', 'old-branch', 'Discarded prompt', human), command,
    queued('kept', 'a2', 'Check the receipt', human),
  ])
  const { rows } = historyRows('queued-senders', read.rows, read.messages, 50)
  expect(rows.flatMap(m => (m.type === 'turn.start' ? [m.turnId] : []))).toEqual(['u1', 'q1', 'q2', 'kept'])
})

test('successive text-only deliveries keep their words even before the next assistant reply is written', () => {
  const deliveries = [
    queued('q1', 'u1', 'First follow-up', { kind: 'human' }),
    queued('q2', 'q1', 'Second follow-up', { kind: 'plugin', name: 'afar', asUser: true }),
  ]
  const transcript = [ENTRIES[0]!, ...deliveries]
  const reply = { ...ENTRIES[ENTRIES.length - 1], parentUuid: 'q2' }
  for (const entries of [transcript, [...transcript, reply]]) {
    const read = entriesMessages(entries)
    const { rows } = historyRows('tail-queued', read.rows, read.messages, 50)
    expect(rows.flatMap(m => (m.type === 'turn.start' ? [[m.turnId, m.text, m.from]] : []))).toEqual([
      ['u1', 'START', 'computer'], ['q1', 'First follow-up', 'computer'], ['q2', 'Second follow-up', 'phone'],
    ])
  }
})

test('a live resync recovers deliveries omitted from both session message views, including identical prompts', async () => {
  const photo = { ...image, source: { ...image.source, data: 'aGVsbG8=' } }
  const entries = [ENTRIES[0]!, ENTRIES[1]!, ENTRIES[2]!,
    queued('q1', 'r1', 'Check again', { kind: 'human' }),
    queued('q2', 'q1', [{ type: 'text', text: 'Check again' }, photo], { kind: 'plugin', name: 'afar', asUser: true }),
    { ...ENTRIES.at(-1), parentUuid: 'q2' }]
  const file = entries.map(entry => JSON.stringify(entry)).join('\n')
  const read = entriesMessages(entries)
  let api = read.messages.map(message => ({ ...message, content: message.content.filter(b => !b.queuedFrom && b !== photo) }))
  const host = { session: { info: async () => ({ transcriptPath: '/project/session.jsonl' }),
    messages: async ({ as }: { as?: string }) => as ? api : read.rows },
    fs: { stat: async () => ({ kind: 'file', size: new TextEncoder().encode(file).length, mtimeMs: 1 }), read: async () => file },
  } as unknown as EngineInterface
  const sessionId = 'queue-resync'
  rememberPrompt(sessionId, 'q1', { from: 'computer', rowId: 'q1' }, 'Check again')
  rememberPrompt(sessionId, 'q2', { from: 'phone', rowId: 'q2' }, 'Check again')
  for (const id of [sessionId, 'queue-first-open']) {
    const { rows } = await historyRead(host, id, 50)
    expect(rows.flatMap(m => m.type === 'turn.start' ? [[m.turnId, m.text, m.from]]
      : m.type === 'step.update' ? [[m.stepId]] : m.type === 'turn.delta' ? [[m.text]] : []))
      .toEqual([['u1', 'START', 'computer'], ['call-0'], ['q1', 'Check again', 'computer'],
        ['q2', 'Check again', 'phone'], ['Renamed and shipped.']])
  }
  // When the normalized API includes both reminders it still omits their UUIDs and senders.
  api = read.messages.map(message => ({ ...message, content: message.content.map(block => block.queuedFrom
    ? { type: 'text', text: 'The user sent a new message while you were working:\nCheck again' } : block) }))
  const { rows } = await historyRead(host, sessionId, 50)
  expect(rows.flatMap(m => m.type === 'turn.start' ? [[m.turnId, m.from]] : []))
    .toEqual([['u1', 'computer'], ['q1', 'computer'], ['q2', 'phone']])
  const ref = rows.find(m => m.type === 'media.ref' && m.rowId === 'q2')
  expect(ref?.type).toBe('media.ref')
  if (ref?.type === 'media.ref') expect((await savedDeliveryImage(host, sessionId, ref.mediaId))?.[0]?.type).toBe('media.chunk')
  api = []
  expect((await historyRead(host, sessionId, 50)).rows).toEqual([])
})

test('a file ending at a queued delivery keeps it before answers the native page already has', () => {
  const start: Message = { v: 1, type: 'turn.start', sessionId: 's', turnId: 'u', from: 'phone', text: 'Check' }
  const step: Message = { v: 1, type: 'step.update', sessionId: 's', stepId: 'tool', status: 'done', text: 'Read file' }
  const queued: Message = { ...start, turnId: 'q', text: 'Check again' }
  const answer: Message = { v: 1, type: 'turn.delta', sessionId: 's', rowId: 'answer', text: 'Done' }
  const live = [start, step, answer]
  expect(withSavedDeliveries(live, [start, step, queued], new Set(['q']))).toEqual([start, step, queued, answer])
  expect(withSavedDeliveries(live, [queued], new Set(['q']))).toEqual(live)
})
