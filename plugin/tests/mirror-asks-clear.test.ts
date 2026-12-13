import type { ClassicHookInputs, EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { askInTime, TIMED_OUT } from '../src/browser/held'
import { approvals } from '../src/mirror/approvals'
import { answerAsk, askAnywhere, mirroredQuestion, WITHDRAWN_TEXT } from '../src/mirror/asks'
import { registry } from '../src/mirror/registry'
import { refuseUnanswered, WINDOWLESS_REFUSAL } from '../src/mirror/index'
import type { Message } from '../src/vendor/deps.js'
import type { Question } from '../src/views/decision'
import { deferred, mirrored, settle } from './mirrored-session'

// A question or decision ends on every device at once, wherever it ends: answered
// on the computer, on this phone or another, dismissed, withdrawn when its time is
// up, or with the session. Phones read "Needs you" from the session's status (its
// registry row, sent as each list) and the card from the decision's messages.

const PICK: Question = { header: 'Chrome', question: 'Which Chrome profile should Claude use?', multiSelect: false,
  options: [{ label: 'Work' }, { label: 'Personal' }] }

/** AskUserQuestion's input as `$.ui.ask` makes it for one question. */
function askInput(question: string, options: string[], header: string) {
  return { tool: 'AskUserQuestion', tool_use_id: 'ask-1',
    questions: [{ question, header, multiSelect: false, options: options.map(label => ({ label, description: '' })) }] }
}

test("a question answered on the computer clears the session's waiting and every phone's card", async () => {
  const f = mirrored()
  const dialog = deferred<unknown>()
  const asking = f.session.question(f.dialog, PICK, dialog.promise, new AbortController().signal, 'answer')
  expect(await f.row()).toEqual([['waiting', true]])
  dialog.resolve({ result: { answers: { [PICK.question]: 'Work' } } })
  expect(await asking).toBe(undefined)
  expect(await f.row()).toEqual([['working', false]])
  // To every phone, not one: each that shows the card drops it.
  expect(f.sent).toEqual([{ type: 'decision.request' }, { type: 'decision.resolved', answeredBy: 'computer' }])
})

test('a question dismissed on the computer (Esc, the dialog closed) clears it the same way', async () => {
  const f = mirrored('idle')
  const dialog = deferred<unknown>()
  const asking = f.session.question(f.dialog, PICK, dialog.promise, new AbortController().signal, 'show')
  expect(await f.row()).toEqual([['waiting', true]])
  dialog.reject(new Error('dismissed'))
  expect(await asking).toBe(undefined)
  expect(await f.row()).toEqual([['idle', false]])
  expect(f.sent.at(-1)).toEqual({ type: 'decision.resolved', answeredBy: 'computer' })
})

test('a question answered on one phone clears the session, and its resolution goes to every phone, the other one too', async () => {
  for (const deviceId of ['iphone', 'pixel']) {
    const f = mirrored()
    const asking = f.session.question(f.dialog, PICK, new Promise(() => {}), new AbortController().signal, 'answer')
    expect(await f.row()).toEqual([['waiting', true]])
    f.phoneAnswers(deviceId, 'Personal')
    expect(await asking).toEqual({ [PICK.question]: 'Personal' })
    expect(await f.row()).toEqual([['working', false]])
    expect(f.sent).toEqual([{ type: 'decision.request' }, { type: 'decision.resolved', answeredBy: 'phone' }])
  }
})

test("answered on the computer while the phones' request is still on its way to a slow relay, it ends at once", async () => {
  const f = mirrored()
  const release = f.slowRelay()
  const dialog = deferred<unknown>()
  const asking = f.session.question(f.dialog, PICK, dialog.promise, new AbortController().signal, 'answer')
  expect(await f.row()).toEqual([['waiting', true]])
  dialog.resolve({ result: { answers: { [PICK.question]: 'Work' } } })
  // The tool that asked goes on, and no phone list reads waiting, before the relay took the request.
  expect(await asking).toBe(undefined)
  expect(await f.row()).toEqual([['working', false]])
  release()
  await settle()
  // The resolution follows the request on the decision's own outbox, so no card outlives it.
  expect(f.sent).toEqual([{ type: 'decision.request' }, { type: 'decision.resolved', answeredBy: 'computer' }])
})

test('a question settled on the computer before the phones could be asked is never sent to them', async () => {
  const f = mirrored()
  const asking = f.session.question(f.dialog, PICK, Promise.resolve({ result: {} }), new AbortController().signal, 'answer')
  expect(await asking).toBe(undefined)
  expect(f.sent).toEqual([])
  // Nor listed as waiting, even for a moment: no row was written for it.
  expect(await f.row()).toEqual([])
})

test("Claude Code's own word on the status, said while the question waits, is kept after it, in either order", async () => {
  // 2.1.335: session.state says waiting while the dialog is up, then busy once it closes.
  for (const busyFirst of [false, true]) {
    const f = mirrored()
    const dialog = deferred<unknown>()
    const asking = f.session.question(f.dialog, PICK, dialog.promise, new AbortController().signal, 'answer')
    f.session.setStatus('waiting', true)
    expect(await f.row()).toEqual([['waiting', true]])
    if (busyFirst) f.session.setStatus('working')
    dialog.resolve({ result: {} })
    await asking
    if (!busyFirst) f.session.setStatus('working')
    expect(await f.row()).toEqual([['working', false]])
  }
})

test("a session that ends while its question waits ends the phones' card with it and leaves no row behind", async () => {
  const f = mirrored()
  const asking = f.session.question(f.dialog, PICK, new Promise(() => {}), new AbortController().signal, 'answer')
  expect(await f.row()).toEqual([['waiting', true]])
  await f.session.close()
  expect(await asking).toBe(undefined)
  await settle()
  expect(f.sent).toEqual([{ type: 'decision.request' }, { type: 'decision.resolved', answeredBy: 'computer' }])
  expect(await f.row()).toEqual([])
})

/** `$.ui.ask` as Claude Code runs it: the mirror's tool.call hook (answerAsk) over a dialog that `dialog` settles. */
function engine(f: ReturnType<typeof mirrored> | undefined, dialog: Promise<string>, refused: string[]) {
  const ask = async (question: string, options: { options: string[]; header: string }) => {
    const phones = f && ((asked: Question, onComputer: Promise<unknown>, phone: 'answer' | 'show') =>
      f.session.question(f.dialog, asked, onComputer, new AbortController().signal, phone))
    const answered = await answerAsk(askInput(question, options.options, options.header), true,
      async () => ({ result: { answers: { [question]: await dialog } } }), phones) as
      { result: { answers: Record<string, string> } } | { deny: string }
    // A deny returned with the dialog still up closes it, and the ask rejects.
    if ('deny' in answered) {
      refused.push(answered.deny)
      throw new Error(answered.deny)
    }
    return answered.result.answers[question]!
  }
  return { ui: { ask } } as unknown as EngineInterface
}

test('a question withdrawn when its time is up closes the dialog, the phones\' card and the waiting, and the ask rejects', async () => {
  const f = mirrored()
  const refused: string[] = []
  const withdraw = new AbortController()
  const asking = askAnywhere(engine(f, new Promise(() => {}), refused), PICK.question,
    { options: ['Work', 'Personal'], header: 'Chrome', phone: 'answer', signal: withdraw.signal })
  asking.catch(() => {})
  expect(await f.row()).toEqual([['waiting', true]])
  withdraw.abort()
  await expect(asking).rejects.toThrow(WITHDRAWN_TEXT)
  await settle()
  expect(refused).toEqual([WITHDRAWN_TEXT])
  expect(await f.row()).toEqual([['working', false]])
  expect(f.sent).toEqual([{ type: 'decision.request' }, { type: 'decision.resolved', answeredBy: 'computer' }])
  expect(mirroredQuestion(askInput(PICK.question, ['Work', 'Personal'], 'Chrome'))).toBeUndefined()
})

test('a withdrawn question closes its dialog with no phone paired, and an ask answered first is not refused later', async () => {
  const refused: string[] = []
  const late = new AbortController()
  const alone = askAnywhere(engine(undefined, new Promise(() => {}), refused), PICK.question,
    { options: ['Work', 'Personal'], header: 'Chrome', phone: 'answer', signal: late.signal })
  alone.catch(() => {})
  await settle()
  late.abort()
  await expect(alone).rejects.toThrow(WITHDRAWN_TEXT)
  await settle()
  expect(refused).toEqual([WITHDRAWN_TEXT])

  const first = new AbortController()
  const answered = askAnywhere(engine(undefined, Promise.resolve('Work'), refused), PICK.question,
    { options: ['Work', 'Personal'], header: 'Chrome', phone: 'answer', signal: first.signal })
  expect(await answered).toBe('Work')
  first.abort()
  await settle()
  expect(refused).toEqual([WITHDRAWN_TEXT])
  // Withdrawn before it was asked, it is never asked.
  await expect(askAnywhere(engine(undefined, Promise.resolve('Work'), refused), PICK.question,
    { options: ['Work', 'Personal'], header: 'Chrome', phone: 'answer', signal: first.signal })).rejects.toThrow(WITHDRAWN_TEXT)
})

test('only a question every open ask of which can be withdrawn is withdrawn', async () => {
  const withdraw = new AbortController()
  const never = { ui: { ask: () => new Promise<string>(() => {}) } } as unknown as EngineInterface
  const words = 'Let it go?'
  const input = askInput(words, ['Let it go', 'Block it'], 'Browser')
  const timed = askAnywhere(never, words, { options: ['Let it go', 'Block it'], header: 'Browser', phone: 'answer', signal: withdraw.signal })
  timed.catch(() => {})
  expect(mirroredQuestion(input)?.withdrawn).toBeDefined()
  // The same words asked meanwhile with no time limit: a withdrawal would take that one's dialog too.
  const untimed = deferred<string>()
  const open = askAnywhere({ ui: { ask: () => untimed.promise } } as unknown as EngineInterface, words,
    { options: ['Let it go', 'Block it'], header: 'Browser', phone: 'answer' })
  expect(mirroredQuestion(input)?.withdrawn).toBeUndefined()
  withdraw.abort()
  await expect(timed).rejects.toThrow(WITHDRAWN_TEXT)
  untimed.resolve('Block it')
  expect(await open).toBe('Block it')
  expect(mirroredQuestion(input)).toBeUndefined()
})

test("a resolution no relay took goes again at the next ticks to each phone that had the card, never to one that did not", async () => {
  const decisions = approvals('s', { changed() {}, readAnswers: () => new Promise(() => {}) })
  const sent: string[] = []
  let isDown = true
  const dialog = {
    paired: async () => true,
    phones: async () => ['iphone', 'pixel', 'away'],
    // The request reached every phone but `away`; then the relay went down for the resolution.
    async send(m: Message) {
      sent.push(m.type)
      if (m.type === 'decision.request') return ['away']
      throw Error('relay-unreachable')
    },
    async sendTo(m: Message, to: string) {
      sent.push(`${m.type} ${to}`)
      if (isDown && m.type === 'decision.resolved') throw Error('relay-unreachable')
      return []
    },
    now: Date.now,
    pause: async () => false,
    note: async () => {},
    reader: {},
    wake: () => new Promise(() => {}),
  } as unknown as Parameters<typeof decisions.question>[0]
  const dialogUp = deferred<unknown>()
  const asking = decisions.question(dialog, PICK, dialogUp.promise, new AbortController().signal, 'answer')
  await settle()
  dialogUp.resolve({ result: {} })
  expect(await asking).toBe(undefined)
  await settle()
  expect(sent).toEqual(['decision.request', 'decision.resolved'])
  let at = Date.now()
  decisions.retry(at)
  await settle()
  expect(sent.slice(2)).toEqual(['decision.resolved iphone', 'decision.resolved pixel'])
  // Still down: tried again after a pause; up again, each gets it once.
  isDown = false
  decisions.retry(at += 1_000)
  await settle()
  expect(sent.length).toBe(4)
  decisions.retry(at += 10_000)
  await settle()
  decisions.retry(at += 60_000)
  await settle()
  expect(sent.slice(4)).toEqual(['decision.resolved iphone', 'decision.resolved pixel'])
  // A phone that moved relays meanwhile gets it there too.
  decisions.reoffer('pixel')
  await settle()
  expect(sent.at(-1)).toBe('decision.resolved pixel')
  decisions.close()
})

test("a browser question nobody answered in time is withdrawn: the computer's dialog, the phones' card and the waiting all clear", async () => {
  const f = mirrored()
  const refused: string[] = []
  let timeUp = () => {}
  const host = Object.assign(engine(f, new Promise(() => {}), refused),
    { clock: { sleep: () => new Promise<void>(resolve => { timeUp = resolve }) } })
  const asking = askInTime(host, 'After Claude clicked Pay, the page wants to submit a form. Let it go?', ['Let it go', 'Block it'],
    'Browser', 'answer')
  expect(await f.row()).toEqual([['waiting', true]])
  timeUp()
  expect(await asking).toBe(TIMED_OUT)
  await settle()
  // Refused in the dialog's place, which closes it on the computer; the card goes from every phone.
  expect(refused).toEqual([WITHDRAWN_TEXT])
  expect(await f.row()).toEqual([['working', false]])
  expect(f.sent).toEqual([{ type: 'decision.request' }, { type: 'decision.resolved', answeredBy: 'computer' }])

  // Answered in time, the time running out later withdraws nothing.
  const g = mirrored()
  const answered = Object.assign(engine(g, Promise.resolve('Let it go'), refused),
    { clock: { sleep: () => new Promise<void>(resolve => { timeUp = resolve }) } })
  expect(await askInTime(answered, 'Let it go?', ['Let it go', 'Block it'], 'Browser', 'answer')).toBe('Let it go')
  timeUp()
  await settle()
  expect(refused).toEqual([WITHDRAWN_TEXT])
})

/** A permission request Claude Code raised in the session, for its PermissionRequest hook. */
const RUN: ClassicHookInputs['PermissionRequest'] = { hook_event_name: 'PermissionRequest', session_id: 's', transcript_path: '',
  cwd: '/project', tool_name: 'Bash', tool_input: { command: 'npm test' } }

test("a permission request answered in Claude Code's own prompt, or on a phone, clears the session's waiting and every card", async () => {
  for (const by of ['computer', 'phone'] as const) {
    const f = mirrored()
    // The engine aborts the hook once the person answers its own prompt.
    const prompt = new AbortController()
    const deciding = f.session.permission(f.dialog, RUN, prompt.signal)
    expect(await f.row()).toEqual([['waiting', true]])
    if (by === 'computer') prompt.abort()
    else f.phoneAnswers('pixel', '', 'once')
    expect(await deciding).toEqual(by === 'computer' ? undefined : { behavior: 'allow' })
    expect(await f.row()).toEqual([['working', false]])
    expect(f.sent).toEqual([{ type: 'decision.request' }, { type: 'decision.resolved', answeredBy: by }])
  }
})

test("a permission request answered in Claude Code's own prompt clears every card once the engine stops waiting, though its hook goes on (2.1.340)", async () => {
  for (const after of ['working', 'idle'] as const) {
    const f = mirrored()
    // 2.1.340 leaves the hook's signal alone when the person answers (Yes) or dismisses (Esc) the prompt in the terminal.
    const deciding = f.session.permission(f.dialog, RUN, new AbortController().signal)
    f.session.setStatus('waiting', true)
    expect(await f.row()).toEqual([['waiting', true]])
    f.session.setStatus(after)
    expect(await deciding).toBe(undefined)
    expect(await f.row()).toEqual([[after, false]])
    expect(f.sent).toEqual([{ type: 'decision.request' }, { type: 'decision.resolved', answeredBy: 'computer' }])
  }
})

test('the engine busy before its prompt is up, or a request on the band, leaves the decision to the phones', async () => {
  // Busy said before the prompt ever showed: nothing closed yet.
  const f = mirrored()
  const deciding = f.session.permission(f.dialog, RUN, new AbortController().signal)
  f.session.setStatus('working')
  expect(await f.row()).toEqual([['waiting', true]])
  f.phoneAnswers('pixel', '', 'once')
  expect(await deciding).toEqual({ behavior: 'allow' })

  // No prompt of Claude Code's own (a background agent's request): the band is the computer's side, and the main
  // session's prompt closing elsewhere settles nothing of it.
  const g = mirrored()
  let closed = 0
  const band = Object.assign(g.dialog, { native: async () => false,
    band: () => ({ answer: new Promise<never>(() => {}), close: () => { closed++ } }) })
  const onBand = g.session.permission(band, RUN, new AbortController().signal)
  await settle()
  g.session.setStatus('waiting', true)
  g.session.setStatus('working')
  expect(await g.row()).toEqual([['waiting', true]])
  g.phoneAnswers('pixel', '', 'once')
  expect(await onBand).toEqual({ behavior: 'allow' })
  expect(closed).toBe(1)
})

test('a permission request with no window, which no phone answered in time, is refused and clears like an answer', async () => {
  const f = mirrored()
  let late = () => {}
  const deciding = refuseUnanswered((_ms, run) => { late = run; return { cancel() {} } }, 1_000, new AbortController().signal,
    signal => f.session.permission(f.dialog, RUN, signal))
  expect(await f.row()).toEqual([['waiting', true]])
  late()
  expect(await deciding).toEqual({ behavior: 'deny', message: WINDOWLESS_REFUSAL })
  expect(await f.row()).toEqual([['working', false]])
  expect(f.sent).toEqual([{ type: 'decision.request' }, { type: 'decision.resolved', answeredBy: 'computer' }])
})
