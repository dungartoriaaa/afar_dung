import type { EngineInterface, On } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { installBrowser } from '../src/browser/index'
import { deviceKeyCache } from '../src/bridge/device-keys'
import { PHONE_DECLINED } from '../src/mirror/approvals'
import { answerAsk, askAnywhere, askPhones, DECLINED_TEXT, mirroredQuestion, servePhoneCards, type PhoneAsk, type PhoneMay } from '../src/mirror/asks'
import { installMirror, MIRROR_WAIT_MS } from '../src/mirror/index'
import { followEnvRelay, followQuestion } from '../src/own-relay/follow'
import { CHOICES, relayFlow, WHERE_QUESTION } from '../src/own-relay/flow'
import { browserHooks, fakeComputer, fakeHost } from './browser-fakes'
import { computer, own, shared } from './own-relay-fakes'

// The mod's own questions (`$.ui.ask`: the browser's, the relay's, the setup
// tools') reach no PermissionRequest hook; the mirror hears their tool.call
// and puts them to the phones as well, to answer or only to show.

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

const SITE = 'Claude wants to open example.com in Work. Allow example.com?'

/** AskUserQuestion's input as `$.ui.ask` makes it for one question. */
function askInput(question: string, options: string[], header = 'Site', multiSelect = false) {
  return { tool: 'AskUserQuestion', tool_use_id: 'ask-1',
    questions: [{ question, header, multiSelect, options: options.map(label => ({ label, description: '' })) }] }
}

test('only a question asked through askAnywhere, while it waits, is one a phone may answer', async () => {
  const answer = deferred<string>()
  const asked: unknown[] = []
  const host = { ui: { ask: (question: string, options: unknown) => { asked.push([question, options]); return answer.promise } } } as unknown as EngineInterface
  const input = askInput(SITE, ['Allow example.com', 'Not now'])
  expect(mirroredQuestion(input)).toBeUndefined()
  const asking = askAnywhere(host, SITE, { options: ['Allow example.com', 'Not now'], header: 'Site', phone: 'answer' })
  // Claude Code's dialog gets its own arguments alone.
  expect(asked).toEqual([[SITE, { options: ['Allow example.com', 'Not now'], header: 'Site' }]])
  expect(mirroredQuestion(input)).toEqual({ question: { header: 'Site', question: SITE, multiSelect: false,
    options: [{ label: 'Allow example.com' }, { label: 'Not now' }] }, phone: 'answer' })
  // Another question (the approvals' own Yes or No), several at once, or a multi-select one is not.
  expect(mirroredQuestion(askInput('Bash in /project\nrm -rf build\nAllow this call?', ['Yes', 'No']))).toBeUndefined()
  expect(mirroredQuestion({ questions: [...input.questions, ...input.questions] })).toBeUndefined()
  expect(mirroredQuestion(askInput(SITE, ['Allow example.com', 'Not now'], 'Site', true))).toBeUndefined()
  answer.resolve('Allow example.com')
  expect(await asking).toBe('Allow example.com')
  expect(mirroredQuestion(input)).toBeUndefined()

  // A dismissed dialog lets it go too.
  const dismissed = deferred<string>()
  const again = { ui: { ask: () => dismissed.promise } } as unknown as EngineInterface
  const failing = askAnywhere(again, SITE, { options: ['Allow example.com', 'Not now'], header: 'Site', phone: 'answer' })
  expect(mirroredQuestion(input)).toBeDefined()
  dismissed.reject(new Error('dismissed'))
  await expect(failing).rejects.toThrow('dismissed')
  expect(mirroredQuestion(input)).toBeUndefined()
})

test('a question only shown stays shown while any ask of the same words is open, and goes when they all settle', async () => {
  const shown = deferred<string>(), answered = deferred<string>()
  const input = askInput(SITE, ['Allow example.com', 'Not now'])
  const options = { options: ['Allow example.com', 'Not now'], header: 'Site' }
  const showing = askAnywhere({ ui: { ask: () => shown.promise } } as unknown as EngineInterface, SITE, { ...options, phone: 'show' })
  expect(mirroredQuestion(input)?.phone).toBe('show')
  // The same words asked to answer meanwhile: still only shown, the safer of the two.
  const answering = askAnywhere({ ui: { ask: () => answered.promise } } as unknown as EngineInterface, SITE, { ...options, phone: 'answer' })
  expect(mirroredQuestion(input)?.phone).toBe('show')
  shown.resolve('Not now')
  await showing
  expect(mirroredQuestion(input)?.phone).toBe('answer')
  answered.resolve('Not now')
  await answering
  expect(mirroredQuestion(input)).toBeUndefined()
})

test("the mod's own question races the phones beside Claude Code's dialog; any other ask passes by", async () => {
  const dialog = deferred<string>()
  const pending = askAnywhere({ ui: { ask: () => dialog.promise } } as unknown as EngineInterface, SITE,
    { options: ['Allow example.com', 'Not now'], header: 'Site', phone: 'answer' })
  const input = askInput(SITE, ['Allow example.com', 'Not now'])
  const asks: unknown[] = []
  const phoneFirst: PhoneAsk = async asked => { asks.push(asked.question); return { [asked.question]: 'Allow example.com' } }
  let dialogs = 0
  const beneath = (result: object = new Promise<never>(() => {})) => () => { dialogs++; return Promise.resolve(result) }

  // The model's own AskUserQuestion (its PermissionRequest reaches the phones already), another
  // plugin's, or no phone to ask: Claude Code's dialog alone, as it was.
  const dialogOnly = { result: { answers: { [SITE]: 'Not now' } } }
  expect(await answerAsk(input, false, beneath(dialogOnly), phoneFirst)).toBe(dialogOnly)
  expect(await answerAsk(input, true, beneath(dialogOnly), undefined)).toBe(dialogOnly)
  expect(await answerAsk(askInput('Allow this call?', ['Yes', 'No']), true, beneath(dialogOnly), phoneFirst)).toBe(dialogOnly)
  expect([asks, dialogs]).toEqual([[], 3])

  // A phone first: its answer is the dialog's result, while the dialog beneath is left to close.
  const neverAnswered = new Promise<object>(() => {})
  expect(await answerAsk(input, true, () => { dialogs++; return neverAnswered }, phoneFirst))
    .toEqual({ result: { questions: input.questions, answers: { [SITE]: 'Allow example.com' } } })
  expect([asks, dialogs]).toEqual([[SITE], 4])

  // The computer first: the phones learn the dialog settled and give nothing; its own result stands.
  const computerFirst: PhoneAsk = async (_asked, onComputer) => { await onComputer.catch(() => {}); return undefined }
  expect(await answerAsk(input, true, beneath(dialogOnly), computerFirst)).toBe(dialogOnly)
  // A failing phone side leaves the dialog's answer too.
  expect(await answerAsk(input, true, beneath(dialogOnly), async () => { throw new Error('relay down') })).toBe(dialogOnly)
  dialog.resolve('Not now')
  await pending
})

test("a question only shown goes to the phones as such, and an answer coming back from them anyway never replaces the dialog's", async () => {
  const dialog = deferred<string>()
  const pending = askAnywhere({ ui: { ask: () => dialog.promise } } as unknown as EngineInterface, SITE,
    { options: ['Allow example.com', 'Not now'], header: 'Site', phone: 'show' })
  const input = askInput(SITE, ['Allow example.com', 'Not now'])
  const modes: PhoneMay[] = []
  // A phone side that answers whatever it is told: the dialog's own result still stands.
  const answersAnyway: PhoneAsk = async (asked, _onComputer, phone) => { modes.push(phone); return { [asked.question]: 'Allow example.com' } }
  const onComputer = { result: { answers: { [SITE]: 'Not now' } } }
  expect(await answerAsk(input, true, () => Promise.resolve(onComputer), answersAnyway)).toBe(onComputer)
  expect(modes).toEqual(['show'])
  // A phone's Cancel refuses in the dialog's place, which closes it: the asker reads no answer, so nothing changes.
  const declines: PhoneAsk = async () => PHONE_DECLINED
  expect(await answerAsk(input, true, () => new Promise(() => {}), declines)).toEqual({ deny: DECLINED_TEXT })
  dialog.resolve('Not now')
  await pending
})

/** Claude Code as it runs `$.ui.ask` for a computer: a tool.call of AskUserQuestion the mirror hears, beside a dialog left up. */
function throughMirror(c: { $: EngineInterface }, phone: PhoneAsk, dialog: (question: string) => Promise<string> = () => new Promise(() => {})) {
  const ui = (c.$ as unknown as { ui: { ask: (question: string, options: { options: string[]; header: string }) => Promise<string> } }).ui
  ui.ask = async (question, options) => {
    const answered = await answerAsk(askInput(question, options.options, options.header), true,
      async () => ({ result: { answers: { [question]: await dialog(question) } } }), phone)
    return (answered as { result: { answers: Record<string, string> } }).result.answers[question]!
  }
}

test("/afar relay's question reaches a paired phone, which may pick where the relay runs", async () => {
  const c = await computer()
  await c.phone('iphone')
  const offered: [string, string[], PhoneMay][] = []
  throughMirror(c, async (asked, _onComputer, phone) => {
    offered.push([asked.question, asked.options.map(o => o.label), phone])
    return { [asked.question]: CHOICES.keep }
  })
  const said = await relayFlow(c.$, { identity: c.identity, log: () => {} })
  expect(offered).toEqual([[WHERE_QUESTION, [CHOICES.home, CHOICES.cloudflare, CHOICES.server, CHOICES.keep], 'answer']])
  expect(said).toEqual({ text: 'Afar keeps the shared relay.' })
})

test("AFAR_RELAY_URL's move shows on a paired phone, but only the computer's answer moves anything", async () => {
  const c = await computer({ env: { AFAR_RELAY_URL: own } })
  await c.phone('iphone')
  const offered: PhoneMay[] = []
  const reached = deferred<void>(), answered = deferred<string>()
  // A modified phone app answers yes at once; the person says no on the computer later.
  throughMirror(c, async (asked, _onComputer, phone) => {
    offered.push(phone)
    reached.resolve()
    return { [asked.question]: 'Yes, move' }
  }, () => answered.promise)
  const following = followEnvRelay(c.$, c.identity)
  await reached.promise
  expect(offered).toEqual(['show'])
  answered.resolve('No')
  expect((await following)?.text).toContain(`Your phones stay on Afar's shared relay`)
  expect(followQuestion({ from: shared, to: own })).toContain(own)
  expect(await c.$.store.get('relay.url')).toBeUndefined()
})

test('a site allowed from the phone opens the page and holds for this session alone, as one allowed on the computer', async () => {
  const hooks = browserHooks(installBrowser)
  const work = fakeHost(6700, 'Work', { careful: { on: true, sites: [], actions: [] } })
  const computer = fakeComputer({ version: '2.1.335', hosts: [work], answers: [] })
  // Claude Code as it runs `$.ui.ask`: a tool.call of AskUserQuestion the mirror hears, whose
  // dialog stays up unanswered here; the phone answers every question it is offered.
  const offered: string[] = []
  const modes: PhoneMay[] = []
  const phone: PhoneAsk = async (asked, _onComputer, may) => {
    offered.push(asked.question)
    modes.push(may)
    const allow = asked.options.find(o => o.label.startsWith('Allow') || o.label.startsWith('Use'))!
    return { [asked.question]: allow.label }
  }
  const ui = computer.$.ui as unknown as { ask: (question: string, options: { options: string[]; header: string }) => Promise<string> }
  ui.ask = async (question, options) => {
    const answered = await answerAsk(askInput(question, options.options, options.header), true, () => new Promise<never>(() => {}), phone)
    return (answered as { result: { answers: Record<string, string> } }).result.answers[question]!
  }
  await hooks.start(computer.$)
  expect((await hooks.tool(computer.$, 'browser_open', { url: 'https://example.com/a' })).result).toContain('Opened https://example.com/a')
  expect((await hooks.tool(computer.$, 'browser_open', { url: 'https://www.example.com/b' })).result).toContain('Opened')
  expect(offered).toEqual([SITE])
  expect(modes).toEqual(['answer'])
  // Nothing kept outside the session: the next one asks again.
  expect(JSON.stringify(await computer.$.store.keys())).not.toContain('example.com')
  await hooks.start(computer.$)
  await hooks.tool(computer.$, 'browser_open', { url: 'https://example.com/c' })
  expect(offered.filter(q => q === SITE).length).toBe(2)
})

test('the mirror hears AskUserQuestion calls by a matcher of their own, and passes them on with no session mirrored', async () => {
  type Handler = (h: EngineInterface, e: object, next: object) => Promise<unknown>
  const hooks: { name: string; matcher: unknown; handler: Handler }[] = []
  const on = ((name: string, ...rest: unknown[]) => {
    hooks.push({ name, matcher: rest.length > 1 ? rest[0] : undefined, handler: rest.at(-1) as Handler })
  }) as unknown as On
  installMirror(on, { identity: { devices: async () => [] } as never })
  const asks = hooks.filter(hook => hook.name === 'tool.call' && JSON.stringify(hook.matcher)?.includes('AskUserQuestion'))
  // A matcher of its own, beside the stream's one hook without one, which the engine allows once per event.
  expect(asks.map(hook => hook.matcher)).toEqual([{ tool: 'AskUserQuestion' }])
  expect(hooks.filter(hook => hook.name === 'tool.call' && hook.matcher === undefined).length).toBe(1)
  const dialog = { result: { answers: {} } }
  const next = Object.assign(async () => dialog, { origin: { plugin: 'afar', tier: 'user' }, signal: new AbortController().signal,
    budget: { remainingMs: 10_000 } })
  expect(await asks[0]!.handler({} as EngineInterface, askInput(SITE, ['Allow example.com', 'Not now']), next)).toBe(dialog)
})

test("one of the mod's questions asked while the mirror starts waits for it a moment at most; another plugin's never waits", async () => {
  type Handler = (h: EngineInterface, e: object, next: object) => Promise<unknown>
  const hooks = new Map<string, Handler>()
  const on = ((name: string, ...rest: unknown[]) => {
    if (name === 'session.start' || (name === 'tool.call' && JSON.stringify(rest[0])?.includes('AskUserQuestion'))) {
      hooks.set(name, rest.at(-1) as Handler)
    }
  }) as unknown as On
  installMirror(on, { identity: { devices: async () => [] } as never })
  // A start that has not finished: the engine has not said its version yet.
  const starting = { session: { version: () => new Promise(() => {}) } } as unknown as EngineInterface
  void hooks.get('session.start')!(starting, {}, async () => ({}))
  const slept: number[] = []
  const host = { clock: { sleep: async (ms: number) => { slept.push(ms) } } } as unknown as EngineInterface
  const dialog = { result: { answers: {} } }
  const next = (plugin: string) => Object.assign(async () => dialog, { origin: { plugin, tier: 'user' },
    signal: new AbortController().signal, budget: { remainingMs: 10_000 } })
  const ask = askInput(SITE, ['Allow example.com', 'Not now'])
  expect(await hooks.get('tool.call')!(host, ask, next('another'))).toBe(dialog)
  expect(slept).toEqual([])
  expect(await hooks.get('tool.call')!(host, ask, next('afar'))).toBe(dialog)
  expect(slept).toEqual([MIRROR_WAIT_MS])
})

test('askPhones puts a question to the phones with no dialog: an answer comes back only where a phone may answer, and none once cancelled', async () => {
  const { $ } = await computer()
  Object.assign($.ui, { ask: async () => { throw new Error('no dialog') } })
  // No mirror running: nothing anywhere, and nothing to wait for.
  expect(await askPhones($, 'Go ahead?', ['No', 'Yes'], 'answer').answer).toBeUndefined()
  const seen: [string, string[], PhoneMay][] = []
  servePhoneCards(() => ({ url: 'https://relay.example', keys: deviceKeyCache(), question: async (_dialog, asked, _onComputer, signal, phone) => {
    seen.push([asked.question, asked.options.map(o => o.label), phone])
    if (asked.question === 'Wait?') await new Promise(resolve => signal.addEventListener('abort', () => resolve(undefined), { once: true }))
    return { [asked.question]: 'Yes' }
  } }))
  try {
    expect(await askPhones($, 'Go ahead?', ['No', 'Yes'], 'answer').answer).toBe('Yes')
    expect(await askPhones($, 'Run it?', ['No', 'Yes'], 'show').answer).toBeUndefined()
    const waiting = askPhones($, 'Wait?', ['No', 'Yes'], 'answer')
    waiting.cancel()
    expect(await waiting.answer).toBeUndefined()
    expect(seen).toEqual([['Go ahead?', ['No', 'Yes'], 'answer'], ['Run it?', ['No', 'Yes'], 'show'], ['Wait?', ['No', 'Yes'], 'answer']])
  } finally {
    servePhoneCards(undefined)
  }
})
