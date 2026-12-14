import { expect, test } from 'claude-code/testing'
import type { Said } from '../src/own-relay/flow'
import { deviceKeyCache } from '../src/bridge/device-keys'
import { PHONE_DECLINED } from '../src/mirror/approvals'
import { servePhoneCards, type PhoneMay } from '../src/mirror/asks'
import { answerRelay, freeEndedSetup, freeRelayRow, setUpRelay } from '../src/own-relay/pane'
import { BUILT_IN_STEPS, finalStep } from '../src/own-relay/steps'
import type { RelayView } from '../types'
import { computer } from './own-relay-fakes'

// The pane's Relay row while a relay is set up (own-relay/pane.ts): one setup
// at a time, a setup the person left, and a setup a reload ended.

/** A computer whose session values (`$.state`) are kept in memory, with the lines it puts in the transcript. */
async function row(start?: RelayView) {
  const c = await computer()
  const values = new Map<string, { value: unknown; version: number }>()
  const name = (ref: { plugin: string; key: string }) => ref.plugin + '/' + ref.key
  const logged: string[] = []
  Object.assign(c.$, {
    state: {
      get: async (ref: { plugin: string; key: string }) => values.get(name(ref)) ?? { value: undefined, version: 0 },
      set: async (ref: { plugin: string; key: string }, value: unknown, options: { ifVersion?: number } = {}) => {
        const now = values.get(name(ref)) ?? { value: undefined, version: 0 }
        if (options.ifVersion !== undefined && options.ifVersion !== now.version) return { isSet: false, version: now.version }
        values.set(name(ref), { value, version: now.version + 1 })
        return { isSet: true, version: now.version + 1 }
      },
    },
  })
  Object.assign(c.$.ui, { log: (text: string) => { logged.push(text) } })
  if (start) values.set('afar/relay', { value: { shape: 'relay-3', value: start }, version: 1 })
  const read = () => (values.get('afar/relay')?.value as { value: RelayView } | undefined)?.value
  return { ...c, logged, read }
}

/** A setup that waits for the test, with what it was given. */
function held() {
  let finish!: (said: Said) => void
  const given: { progress?: (text: string, link?: string) => void; log?: (text: string) => void; signal?: AbortSignal } = {}
  const run = (deps: { progress?: (text: string, link?: string) => void; log: (text: string) => void; signal?: AbortSignal }) => {
    Object.assign(given, deps)
    return new Promise<Said>(resolve => { finish = resolve })
  }
  return { run, given, finish: (said: Said) => finish(said) }
}

const settle = async () => { for (let i = 0; i < 50; i++) await Promise.resolve() }

test('a setup the person left frees the row at once and writes nothing more, on the row or in the transcript', async () => {
  const r = await row()
  const first = held()
  const stop = new AbortController()
  const running = setUpRelay(r.$, first.run, stop.signal)
  await settle()
  first.given.progress!('Sign in to Tailscale in your browser.', 'https://login.tailscale.com/a/abc')
  await settle()
  expect(r.read()).toMatchObject({ isAsking: true, progress: 'Sign in to Tailscale in your browser.' })
  // While it runs, a second setup waits its turn.
  expect(await setUpRelay(r.$, async () => ({ text: 'never run' }))).toMatchObject({ isError: true })
  // Another setup's signal frees nothing.
  await freeRelayRow(r.$, new AbortController().signal)
  expect(r.read()?.isAsking).toBe(true)
  stop.abort()
  await freeRelayRow(r.$, stop.signal)
  expect(r.read()).toMatchObject({ kind: 'shared' })
  expect(r.read()?.isAsking ?? r.read()?.progress ?? r.read()?.link).toBeUndefined()
  // The next setup takes the row; the one left goes on talking and ends, and none of it lands.
  const next = held()
  const nextRun = setUpRelay(r.$, next.run)
  await settle()
  next.given.progress!('Deploying your relay…')
  first.given.progress!('Turn on HTTPS and Funnel for your tailnet.')
  first.given.log!('The Cloudflare sign-in did not finish, so nothing changed.')
  first.finish({ text: 'Tailscale was not signed in within 15 minutes.', isError: true })
  await running
  await settle()
  expect(r.read()).toMatchObject({ isAsking: true, progress: 'Deploying your relay…' })
  expect(r.logged).toEqual([])
  next.finish({ text: 'Afar keeps the shared relay.' })
  await nextRun
  expect(r.read()).toMatchObject({ note: 'Afar keeps the shared relay.' })
  expect(r.read()?.isAsking).toBeUndefined()
})

test('a setup left while it was taking the row lets go of it as it ends, and one left before it starts takes nothing', async () => {
  const r = await row()
  const stop = new AbortController()
  const seen: (boolean | undefined)[] = []
  const taking = setUpRelay(r.$, async deps => { seen.push(deps.signal?.aborted); return { text: 'Nothing changed.' } }, stop.signal)
  stop.abort()
  await freeRelayRow(r.$, stop.signal)
  expect(await taking).toEqual({ text: 'Nothing changed.' })
  expect(seen).toEqual([true])
  expect(r.read()?.isAsking).toBeUndefined()
  expect(await setUpRelay(r.$, async () => { seen.push(false); return { text: 'never run' } }, stop.signal)).toEqual({ text: 'Nothing changed.' })
  expect(seen).toEqual([true])
  expect(await setUpRelay(r.$, async () => ({ text: 'Afar keeps the shared relay.' }))).toEqual({ text: 'Afar keeps the shared relay.' })
})

test('at a load, a row an earlier module left open is freed so setups run again; one this module runs is kept', async () => {
  const r = await row({ kind: 'shared', host: '', level: 'ok', isAsking: true, progress: 'Sign in to Tailscale in your browser.' })
  await freeEndedSetup(r.$)
  expect(r.read()).toEqual({ kind: 'shared', host: '', level: 'ok' })
  const ran: string[] = []
  expect(await setUpRelay(r.$, async () => { ran.push('setup'); return { text: 'Afar keeps the shared relay.' } }))
    .toEqual({ text: 'Afar keeps the shared relay.' })
  expect(ran).toEqual(['setup'])

  const live = held()
  const running = setUpRelay(r.$, live.run)
  await settle()
  await freeEndedSetup(r.$)
  expect(r.read()?.isAsking).toBe(true)
  live.finish({ text: 'Nothing changed.' })
  await running
})

/** A step's line as a setup puts it in the transcript: the step, then its page. */
const SIGN_IN_LINE = 'Sign in to Tailscale to publish your relay.\nhttps://login.tailscale.com/a/abc'

test('a setup started in the pane shows its steps as a checklist there, and the transcript gets only its outcome', async () => {
  const r = await row()
  const ticks: (() => void)[] = []
  Object.assign(r.$.clock, { every: (_ms: number, tick: () => void) => { ticks.push(tick); return { cancel() { ticks.length = 0 } } } })
  const said = setUpRelay(r.$, async deps => {
    deps.stage!(BUILT_IN_STEPS, 1, 'yours')
    deps.progress!('Sign in to Tailscale to publish your relay.', 'https://login.tailscale.com/a/abc')
    deps.log(SIGN_IN_LINE)
    await settle()
    expect(r.read()?.steps).toEqual({ names: [...BUILT_IN_STEPS, 'Show the QR'], at: 1, isYours: true })
    expect(ticks).toHaveLength(0)
    deps.stage!(BUILT_IN_STEPS, 4, 'network')
    await settle()
    expect(r.read()?.steps).toEqual({ names: [...BUILT_IN_STEPS, 'Show the QR'], at: 4, waitedS: 0 })
    // A step that waits on the network is timed each second.
    expect(ticks).toHaveLength(1)
    finalStep(deps.stage)
    await settle()
    expect(r.read()?.steps?.at).toBe(5)
    expect(ticks).toHaveLength(0)
    deps.log('Afar now uses https://afar.example.ts.net.')
    return { text: 'Afar now uses https://afar.example.ts.net.' }
  }, undefined, { isInPane: true, last: 'qr' })
  await said
  expect(r.logged).toEqual(['Afar now uses https://afar.example.ts.net.'])
  // Done: the row shows the relay again, with no checklist.
  expect(r.read()?.steps).toBeUndefined()
})

test('a setup started by a command still puts each page in the transcript, where the pane may not show', async () => {
  const r = await row()
  await setUpRelay(r.$, async deps => {
    deps.progress!('Sign in to Tailscale to publish your relay.', 'https://login.tailscale.com/a/abc')
    deps.log(SIGN_IN_LINE)
    return { text: 'Nothing changed.' }
  })
  expect(r.logged).toEqual([SIGN_IN_LINE])
})

test('a setup started in the pane asks on the Relay row, not in a dialog, and Cancel answers as a dismissed dialog would', async () => {
  const r = await row()
  const answers: string[] = []
  const said = setUpRelay(r.$, async deps => {
    const asking = deps.ask!('Go ahead?', ['No', 'Yes, set it up'])
    await settle()
    const question = r.read()!.question!
    expect(question).toMatchObject({ text: 'Go ahead?', options: ['No', 'Yes, set it up'] })
    expect(question.isTyped).toBeUndefined()
    answerRelay(question.id, 'Yes, set it up')
    answers.push(await asking)
    await settle()
    expect(r.read()!.question).toBeUndefined()
    // An answer to a question already settled changes nothing.
    answerRelay(question.id, 'No')
    const next = deps.ask!("Type your relay's https address under Other.", ['Not now', 'Cancel'])
    await settle()
    const typed = r.read()!.question!
    expect(typed.isTyped).toBe(true)
    answerRelay(typed.id, undefined)
    answers.push(await next.catch(() => 'dismissed'))
    return { text: 'Nothing changed.' }
  }, undefined, { isInPane: true, canType: true })
  await said
  expect(answers).toEqual(['Yes, set it up', 'dismissed'])
  expect(r.asked).toEqual([])
})

test('where the pane draws no field, a question that takes a typed address goes to the dialog; others stay on the row', async () => {
  const r = await row()
  await setUpRelay(r.$, async deps => {
    await deps.ask!("Type your relay's https address under Other.", ['Not now', 'Cancel']).catch(() => '')
    void deps.ask!('Go ahead?', ['No', 'Yes']).catch(() => '')
    await settle()
    expect(r.read()!.question).toMatchObject({ text: 'Go ahead?' })
    return { text: 'Nothing changed.' }
  }, undefined, { isInPane: true, canType: false })
  expect(r.asked.map(a => a.question)).toEqual(["Type your relay's https address under Other."])
  // Its setup ended: the question left open goes with it.
  expect(r.read()!.question).toBeUndefined()
})

test('a setup the person left ends its open question on the row', async () => {
  const r = await row()
  const stop = new AbortController()
  let ended = ''
  const running = setUpRelay(r.$, async deps => {
    ended = await deps.ask!('Go ahead?', ['No', 'Yes']).then(() => 'answered', () => 'ended')
    return { text: 'Nothing changed.' }
  }, stop.signal, { isInPane: true, canType: true })
  await settle()
  expect(r.read()!.question).toBeDefined()
  stop.abort()
  await running
  expect(ended).toBe('ended')
})

/** Paired phones as the mirror serves them: each card offered, answered by the test, cleared when the computer answers. */
function phones() {
  const cards: { question: string; options: string[]; phone: PhoneMay; mayDecline: boolean; isCleared: () => boolean;
    answer: (label: string) => void; decline: () => void }[] = []
  servePhoneCards(() => ({ url: 'https://relay.example', keys: deviceKeyCache(),
    question: async (_dialog, asked, _onComputer, signal, phone, _isQuiet, mayDecline) => new Promise(resolve => {
      cards.push({ question: asked.question, options: asked.options.map(o => o.label), phone, mayDecline: mayDecline === true,
        isCleared: () => signal.aborted, answer: label => resolve({ [asked.question]: label }), decline: () => resolve(PHONE_DECLINED) })
      signal.addEventListener('abort', () => resolve(undefined), { once: true })
    }) }))
  return cards
}

test("a question on the pane's Relay row goes to the paired phones too, and a phone's answer settles it there", async () => {
  const cards = phones()
  try {
    const r = await row()
    let answered = ''
    await setUpRelay(r.$, async deps => {
      const asking = deps.ask!('Where should your relay run?', ['On this computer', 'Keep the shared relay'])
      await settle()
      expect(cards.map(c => [c.question, c.options, c.phone])).toEqual([['Where should your relay run?',
        ['On this computer', 'Keep the shared relay'], 'answer']])
      cards[0]!.answer('Keep the shared relay')
      answered = await asking
      await settle()
      expect(r.read()!.question).toBeUndefined()
      return { text: 'Nothing changed.' }
    }, undefined, { isInPane: true, canType: true })
    expect(answered).toBe('Keep the shared relay')
    expect(r.asked).toEqual([])
  } finally {
    servePhoneCards(undefined)
  }
})

test("answered on the pane first, the phone's card clears and a late phone answer changes nothing", async () => {
  const cards = phones()
  try {
    const r = await row()
    let answered = ''
    await setUpRelay(r.$, async deps => {
      const asking = deps.ask!('Go ahead?', ['No', 'Yes'])
      await settle()
      answerRelay(r.read()!.question!.id, 'No')
      answered = await asking
      expect(cards[0]!.isCleared()).toBe(true)
      cards[0]!.answer('Yes')
      await settle()
      return { text: 'Nothing changed.' }
    }, undefined, { isInPane: true, canType: true })
    expect(answered).toBe('No')
  } finally {
    servePhoneCards(undefined)
  }
})

test('a question for the computer alone is shown on the phones, and a phone answer coming back anyway is refused', async () => {
  const cards = phones()
  try {
    const r = await row()
    let answered = ''
    await setUpRelay(r.$, async deps => {
      const asking = deps.ask!('Afar will run the program at /opt/afar/afar-core, which AFAR_CORE_BIN names. Go ahead?', ['No', 'Yes'], 'show')
      await settle()
      expect(cards[0]!.phone).toBe('show')
      cards[0]!.answer('Yes')
      await settle()
      // Still open on the row: only the computer answers it.
      const question = r.read()!.question!
      expect(question).toBeDefined()
      answerRelay(question.id, 'No')
      answered = await asking
      return { text: 'Nothing changed.' }
    }, undefined, { isInPane: true, canType: true })
    expect(answered).toBe('No')
  } finally {
    servePhoneCards(undefined)
  }
})

test("a question for the computer alone can be cancelled from a phone, as the row's Cancel would", async () => {
  const cards = phones()
  try {
    const r = await row()
    let outcome = ''
    await setUpRelay(r.$, async deps => {
      const asking = deps.ask!('Type another relay for this computer under Other.', ['Cancel'], 'show')
      await settle()
      expect(cards.map(c => [c.phone, c.mayDecline])).toEqual([['show', true]])
      cards[0]!.decline()
      outcome = await asking.then(answer => 'answered ' + answer, () => 'cancelled')
      await settle()
      // The row is free again, and the card cleared on every phone.
      expect(r.read()!.question).toBeUndefined()
      expect(cards[0]!.isCleared()).toBe(true)
      return { text: 'Nothing changed.' }
    }, undefined, { isInPane: true, canType: true })
    expect(outcome).toBe('cancelled')
  } finally {
    servePhoneCards(undefined)
  }
})
