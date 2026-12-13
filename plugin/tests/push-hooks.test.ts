import type { ClassicHookInputs, On } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { approvals, type permissionDialog } from '../src/mirror/approvals'
import { installStream, type StreamContext } from '../src/mirror/stream'
import { noteTypingChecked } from '../src/views/browser'
import type { Message } from '../src/vendor/deps.js'

test('turn.complete selects main-loop errors, refusals and normal answers of at least 20 seconds', async () => {
  type Complete = (host: object, e: object, next: (input: object) => object) => Promise<object>
  let complete!: Complete
  const calls: string[][] = []
  // An aborted turn also sends its "Interrupted" line.
  const context = { link: { endTurn() {}, now() {} }, setTurn() {}, setStatus() {},
    notify(kind: string, text: string) { calls.push([kind, text]) } } as unknown as StreamContext
  installStream(((name: string, handler: Complete) => {
    if (name === 'turn.complete') complete = handler
  }) as unknown as On, () => context)
  for (const [reason, durationMs, agentId] of [
    ['answer', 19999], ['answer', 20000], ['error', 1], ['aborted', 50000], ['refusal', 50000], ['error', 20000, 'child'],
  ]) {
    const event = { turnId: 'turn', reason, durationMs, agentId, answer: 'First line\r\nSecond line' }
    expect(await complete({}, event, input => input)).toBe(event)
  }
  expect(calls).toEqual([['done', 'First line'], ['error', ''], ['error', 'Claude Code is unable to respond to this request.']])
})

test('an offered decision schedules its actual subject while the native response remains independent', async () => {
  const events: string[] = []
  const native = new AbortController()
  const never = new Promise<void>(() => {})
  const decisions = approvals('s', { changed() {}, readAnswers: () => never,
    notify(text) { events.push(text); native.abort(); return never } })
  const event: ClassicHookInputs['PermissionRequest'] = { hook_event_name: 'PermissionRequest', session_id: 's',
    transcript_path: '', cwd: '/project', tool_name: 'Bash', tool_input: { command: 'echo one\necho two' } }
  const dialog = { paired: async () => true, send: async (m: Message) => { events.push(m.type) },
    native: async () => true } as unknown as ReturnType<typeof permissionDialog>
  expect(await decisions.request(dialog, event, native.signal)).toBe(undefined)
  expect(events).toEqual(['decision.request', 'echo one\necho two', 'decision.resolved'])
})

test('a browser typing decision shows its checked text in the app, never in the push a locked phone shows', async () => {
  const events: string[] = []
  const native = new AbortController()
  const never = new Promise<void>(() => {})
  const decisions = approvals('s', { changed() {}, readAnswers: () => never,
    notify(text) { events.push('push: ' + text); native.abort(); return never } })
  const input = { tabId: 1, action: 'type', ref: 'e3', text: 'a private note' }
  noteTypingChecked(input)
  const event: ClassicHookInputs['PermissionRequest'] = { hook_event_name: 'PermissionRequest', session_id: 's',
    transcript_path: '', cwd: '/project', tool_name: 'mcp__afar__browser_act', tool_input: input }
  const dialog = { paired: async () => true,
    send: async (m: Message) => { events.push(m.type === 'decision.request' ? 'request: ' + m.text : m.type) },
    native: async () => true } as unknown as ReturnType<typeof permissionDialog>
  expect(await decisions.request(dialog, event, native.signal)).toBe(undefined)
  expect(events).toEqual(['request: Type “a private note”', 'push: Type on the page', 'decision.resolved'])
})

test("one of the mod's questions raises the same decision push whether a phone may answer it or only show it", async () => {
  const question = { header: 'Relay', question: 'Where should your relay run? Already have one? Type its https address under Other.',
    multiSelect: false, options: [{ label: 'Keep the shared relay' }] }
  for (const phone of ['answer', 'show'] as const) {
    const events: string[] = []
    let isDue: (() => boolean) | undefined
    const never = new Promise<void>(() => {})
    const decisions = approvals('s', { changed() {}, readAnswers: () => never,
      notify(text, isStillDue) { events.push('push: ' + text); isDue = isStillDue } })
    const dialog = { paired: async () => true, now: Date.now, send: async (m: Message) => { events.push(m.type) } } as unknown as
      ReturnType<typeof permissionDialog>
    let answer!: () => void
    const onComputer = new Promise<void>(resolve => { answer = resolve })
    const asked = decisions.question(dialog, question, onComputer, new AbortController().signal, phone)
    for (let i = 0; i < 40; i++) await Promise.resolve()
    expect([decisions.pending(), isDue?.()]).toEqual([true, true])
    // Answered on the computer before the quiet minute is over: nothing is pushed then.
    answer()
    expect(await asked).toBe(undefined)
    expect(isDue?.()).toBe(false)
    expect(events).toEqual(['decision.request', 'push: ' + question.question, 'decision.resolved'])
  }
})

test('a key in the prompt box and a turn starting reach the quiet pushes', async () => {
  type Hook = (host: object, e: object, next: (input: object) => unknown) => unknown
  const hooks = new Map<string, Hook>()
  const calls: unknown[][] = []
  const context = { sessionId: 's', link: { now() {} }, setStatus() {},
    setTurn(...args: unknown[]) { calls.push(['turn', ...args]) }, typed() { calls.push(['typed']) } } as unknown as StreamContext
  installStream(((name: string, handler: Hook) => { hooks.set(name, handler) }) as unknown as On, () => context)
  const edit = { text: 'fix', cursor: 3, start: 3, end: 3, inputText: 'x' }
  expect(hooks.get('prompt.edit')!({}, edit, input => input)).toBe(edit)
  // Typed at the computer: the person acted.
  await hooks.get('prompt.submit')!({}, { text: 'fix the cart', origin: { kind: 'composer' } }, input => input)
  await hooks.get('turn.start')!({}, { turnId: 't1', text: 'fix the cart' }, input => input)
  // A background task's notice the engine starts itself: nobody acted, so a waiting "done" still goes.
  await hooks.get('prompt.submit')!({}, { text: 'Task done', origin: { kind: 'task-notification' } }, input => input)
  await hooks.get('turn.start')!({}, { turnId: 't2', text: 'Task done' }, input => input)
  await hooks.get('turn.start')!({}, { turnId: 't3', text: 'unseen' }, input => input)
  expect(calls).toEqual([['typed'], ['turn', 't1', 'computer'], ['turn', 't2', undefined], ['turn', 't3', undefined]])
})
