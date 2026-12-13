import type { EngineInterface, EventName, On } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { installStream, type StreamContext } from '../src/mirror/stream'
import { rememberSender } from '../src/mirror/notices'
import { historyPage } from '../src/views/history'
import type { Message } from '../src/vendor/deps.js'

// Every prompt Claude Code takes into a running turn becomes the person's row where it was taken,
// live and in history, so the phone's queued bubble for it gives way to that row. Shapes as
// Claude Code 2.1.337 writes them (seen in a real transcript), every value a placeholder.
const FRAME = (words: string) => 'The user sent a new message while you were working:\n' + words + '\n\n' +
  'This is how Claude Code surfaces messages the user sends mid-turn \u2014 within the running turn, often alongside the next ' +
  'tool result, rather than as a separate conversation turn. Address the message above as you continue this turn.'
/** A plugin's `asUser` prompt the engine hands the model as a reminder (`sentAs: "system"`). */
const REMINDED = (words: string) => '<system-reminder>\n' + FRAME(words) + '\n</system-reminder>'
const PHONE = { kind: 'plugin', name: 'afar', asUser: true }
const COMPOSER = { kind: 'composer' }
const text = (value: string) => ({ type: 'text', text: value })

function capture() {
  const sent: Message[] = []
  const turnRows: string[] = []
  const context: StreamContext = {
    sessionId: 'absorbed', setTurn() {}, setStatus() {}, turnRow(id) { turnRows.push(id) },
    link: { now(m) { sent.push(m) }, paced(m) { sent.push(m) }, endBlock() {}, endTurn() {}, present: () => true },
  }
  const hooks = new Map<string, unknown>()
  installStream(((name: string, handler: unknown) => hooks.set(name, handler)) as unknown as On, () => context)
  const host = { ui: { log: async () => {} }, session: { append: async () => ({}) } }
  function fire(name: EventName, event: object, result: object) {
    const handler = hooks.get(name) as (h: object, e: object, next: (e: object) => Promise<object>) => Promise<object>
    return handler(host, event, async () => result)
  }
  /** The engine's `queued_command` attachment for a prompt it took into the running turn. */
  async function absorbed(uuid: string, origin: object, rendered: string) {
    const message = { type: 'attachment', name: 'queued_command', isMeta: true, content: [text(rendered)] }
    await fire('session.append', { door: 'attachment', uuid, origin, message }, { uuid, message })
  }
  /** The queue record that says so (`queue-operation`, `remove`, `absorbed_mid_turn`), raised at the `queue` door. */
  async function queueRecord(uuid: string, origin: object, words: string) {
    const message = { type: 'user', content: [text(words)] }
    await fire('session.append', { door: 'queue', uuid, origin, message }, { uuid, message })
  }
  const starts = () => sent.flatMap(m => (m.type === 'turn.start' ? [[m.turnId, m.text, m.from]] : []))
  return { sent, turnRows, fire, absorbed, queueRecord, starts }
}

test('Send now mid-turn on 2.1.337: the absorbed prompt is the phone\'s row where Claude took it, once', async () => {
  const { fire, absorbed, queueRecord, starts, turnRows } = capture()
  await fire('turn.start', { turnId: 't1', text: 'START' }, { turnId: 't1' })
  // The mod submits it `asUser` with `wait: false`; its own prompt.submit hook does not hear it there.
  rememberSender('ALSO CHECK THE LOGS', 'iPhone')
  await absorbed('u-now', PHONE, REMINDED('ALSO CHECK THE LOGS'))
  await queueRecord('q-now', PHONE, 'ALSO CHECK THE LOGS')
  await fire('turn.complete', { turnId: 't1', reason: 'answer', answer: 'Done.', durationMs: 5 }, {})
  expect(starts()).toEqual([['t1', 'START', 'computer'], ['u-now', 'ALSO CHECK THE LOGS', 'phone']])
  // A stop the phone sends naming that row is meant for the turn that took it.
  expect(turnRows).toEqual(['t1', 'u-now'])
})

test('Send now whose submit the mod heard outside its turn\'s bookkeeping still gets its row at the absorption', async () => {
  const { fire, absorbed, starts } = capture()
  await fire('turn.start', { turnId: 't1', text: 'START' }, { turnId: 't1' })
  // Heard with a turn this mirror never saw start (it joined mid-turn), so nothing could be shown at the submit.
  await fire('prompt.submit', { origin: PHONE, turnId: 'elsewhere', text: 'TRY THE OTHER BRANCH' }, { text: 'TRY THE OTHER BRANCH' })
  await absorbed('u-late', PHONE, REMINDED('TRY THE OTHER BRANCH'))
  expect(starts()).toEqual([['t1', 'START', 'computer'], ['u-late', 'TRY THE OTHER BRANCH', 'phone']])
})

test('a queued phone prompt the engine takes into a turn by itself shows where it was taken', async () => {
  const { fire, absorbed, starts } = capture()
  // Handed over between turns (Afar's queue drained at the turn's end): no turn to enter yet.
  await fire('prompt.submit', { origin: PHONE, text: 'RUN THE MIGRATION' }, { text: 'RUN THE MIGRATION' })
  // A background task's notice starts a turn first, and the engine folds the waiting prompt into it.
  await fire('turn.start', { turnId: 't2', text: '<task-notification><task-id>1</task-id></task-notification>' }, { turnId: 't2' })
  await absorbed('u-fold', PHONE, REMINDED('RUN THE MIGRATION'))
  await fire('turn.complete', { turnId: 't2', reason: 'answer', answer: '', durationMs: 5 }, {})
  // Nothing waits for a turn of its own afterwards.
  await fire('turn.start', { turnId: 't3', text: 'NEXT' }, { turnId: 't3' })
  expect(starts()).toEqual([['u-fold', 'RUN THE MIGRATION', 'phone'], ['t3', 'NEXT', 'computer']])
})

test('a queued phone prompt that runs as the next turn shows once, as the phone\'s, whether or not its submit was heard', async () => {
  const { fire, starts } = capture()
  await fire('turn.start', { turnId: 't1', text: 'START' }, { turnId: 't1' })
  await fire('turn.complete', { turnId: 't1', reason: 'answer', answer: '', durationMs: 5 }, {})
  // Heard: its turn.start is its row.
  await fire('prompt.submit', { origin: PHONE, text: 'FIRST QUEUED' }, { text: 'FIRST QUEUED' })
  await fire('turn.start', { turnId: 't2', text: 'FIRST QUEUED' }, { turnId: 't2' })
  await fire('turn.complete', { turnId: 't2', reason: 'answer', answer: '', durationMs: 5 }, {})
  // Unheard on 2.1.337: the words alone start the turn, and the phone that sent them says whose they are.
  rememberSender('SECOND QUEUED', 'iPhone')
  await fire('turn.start', { turnId: 't3', text: 'SECOND QUEUED' }, { turnId: 't3' })
  expect(starts()).toEqual([['t1', 'START', 'computer'], ['t2', 'FIRST QUEUED', 'phone'], ['t3', 'SECOND QUEUED', 'phone']])
})

test('words typed at the computer mid-turn are its row where Claude took them, also in a later turn than they were typed', async () => {
  const { fire, absorbed, starts } = capture()
  await fire('turn.start', { turnId: 't1', text: 'START' }, { turnId: 't1' })
  await fire('prompt.submit', { origin: COMPOSER, turnId: 't1', text: 'USE TABS' }, { text: 'USE TABS' })
  await absorbed('u-typed', COMPOSER, FRAME('USE TABS'))
  // Typed during t1, which ended before reading it; a notice's turn takes it in.
  await fire('prompt.submit', { origin: COMPOSER, turnId: 't1', text: 'AND SPACES' }, { text: 'AND SPACES' })
  await fire('turn.complete', { turnId: 't1', reason: 'answer', answer: '', durationMs: 5 }, {})
  await fire('turn.start', { turnId: 't2', text: '<task-notification><task-id>1</task-id></task-notification>' }, { turnId: 't2' })
  await absorbed('u-later', COMPOSER, FRAME('AND SPACES'))
  expect(starts()).toEqual([['t1', 'START', 'computer'], ['u-typed', 'USE TABS', 'computer'], ['u-later', 'AND SPACES', 'computer']])
})

test('an absorbed phone prompt reads as its row in a history page, at its place and as the phone\'s', async () => {
  const { fire, absorbed } = capture()
  await fire('turn.start', { turnId: 't1', text: 'START' }, { turnId: 't1' })
  rememberSender('SHIP IT', 'iPhone')
  await absorbed('u-ship', PHONE, REMINDED('SHIP IT'))
  const transcript = [
    { role: 'user', uuid: 't1', text: 'START', toolUses: [] },
    { role: 'assistant', uuid: 'a1', text: '', toolUses: [{ tool_use_id: 'call-0', tool: 'Bash', input: {}, text: 'ok' }] },
  ]
  const api = [
    { role: 'user', content: [text('START')] },
    { role: 'assistant', content: [{ type: 'tool_use', id: 'call-0', name: 'Bash', input: {} }] },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'call-0', content: 'ok' }, text(REMINDED('SHIP IT'))] },
    { role: 'assistant', content: [text('Shipped.')] },
  ]
  const host = { session: { messages: async (args: { as?: string }) => (args.as ? api : transcript) } } as unknown as EngineInterface
  const { rows } = await historyPage(host, 'absorbed', 50)
  const prompts = rows.flatMap(m => (m.type === 'turn.start' ? [[m.turnId, m.text, m.from]] : []))
  expect(prompts).toEqual([['t1', 'START', 'computer'], ['u-ship', 'SHIP IT', 'phone']])
  // Read by a mirror that never saw it live, it is still the person's row, never hidden as a reminder.
  const cold = await historyPage(host, 'absorbed-cold', 50)
  expect(cold.rows.filter(m => m.type === 'turn.start').map(m => (m as { text: string }).text)).toEqual(['START', 'SHIP IT'])
})

test('a phone prompt that starts its own turn has one row id live and in a history page, though no submit was heard (2.1.340)', async () => {
  const { fire, starts } = capture()
  // 2.1.340: the plugin's asUser prompt is written to the transcript (its own id) before its turn starts (another id).
  rememberSender('COUNT TO FIVE', 'iPhone')
  const message = { type: 'user', content: [text('COUNT TO FIVE')] }
  await fire('session.append', { door: 'prompt', uuid: 'u-count', origin: PHONE, message }, { uuid: 'u-count', message })
  await fire('turn.start', { turnId: 't-count', text: 'COUNT TO FIVE' }, { turnId: 't-count' })
  expect(starts()).toEqual([['t-count', 'COUNT TO FIVE', 'phone']])
  const transcript = [{ role: 'user', uuid: 'u-count', text: 'COUNT TO FIVE', toolUses: [] }, { role: 'assistant', uuid: 'a1', text: 'one', toolUses: [] }]
  const api = [{ role: 'user', content: [text('COUNT TO FIVE')] }, { role: 'assistant', content: [text('one')] }]
  const host = { session: { messages: async (args: { as?: string }) => (args.as ? api : transcript) } } as unknown as EngineInterface
  const { rows } = await historyPage(host, 'absorbed', 50)
  // The same rows a device drew live: read again (a reload, a resync), nothing is drawn anew.
  expect(rows.flatMap(m => (m.type === 'turn.start' ? [[m.turnId, m.text, m.from]] : []))).toEqual([['t-count', 'COUNT TO FIVE', 'phone']])
  expect(rows.flatMap(m => (m.type === 'turn.delta' ? [m.rowId] : []))).toEqual(['t-count:0'])
})

// Claude Desktop (2.1.341) sends what the person types as the SDK host (`sdk`), its own reminders ahead of the words in the
// same prompt, and Claude Code takes one typed mid-turn into the turn as a reminder that holds them all.
const DESKTOP_NOTE = '<system-reminder>\nDESKTOP STATUS NOTE\n</system-reminder>'
const SDK = { kind: 'sdk' }
const ENGINE = { kind: 'engine' }

test('words typed in Claude Desktop mid-turn are the computer\'s row where Claude took them, without Desktop\'s reminders, once', async () => {
  const { fire, absorbed, queueRecord, starts } = capture()
  await fire('turn.start', { turnId: 't1', text: 'START' }, { turnId: 't1' })
  const typed = DESKTOP_NOTE + '\nRENAME THE FILE'
  await fire('prompt.submit', { origin: SDK, turnId: 't1', text: typed }, { text: typed })
  await queueRecord('q-desk', SDK, typed)
  await absorbed('u-desk', ENGINE, REMINDED(typed))
  await fire('turn.complete', { turnId: 't1', reason: 'answer', answer: 'Done.', durationMs: 5 }, {})
  expect(starts()).toEqual([['t1', 'START', 'computer'], ['u-desk', 'RENAME THE FILE', 'computer']])
})

test('a prompt taken mid-turn whose submit was not heard still shows, also where the reminder tags carry ids', async () => {
  const { fire, absorbed, starts } = capture()
  await fire('turn.start', { turnId: 't1', text: 'START' }, { turnId: 't1' })
  const words = '<system-reminder id="r2">\nDESKTOP STATUS NOTE\n</system-reminder id="r2">\nUSE THE STAGING DB'
  await absorbed('u-ids', ENGINE, '<system-reminder id="r1">\n' + FRAME(words) + '\n</system-reminder id="r1">')
  expect(starts()).toEqual([['t1', 'START', 'computer'], ['u-ids', 'USE THE STAGING DB', 'computer']])
})
