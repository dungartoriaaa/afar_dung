import { expect, test } from 'claude-code/testing'

import { refuseUnanswered, WINDOWLESS_REFUSAL, WINDOWLESS_WAIT_MS } from '../src/mirror/index'

// A permission request in a session with no window (launch/headless.ts):
// nobody can answer it on the computer, so it waits for a phone a long while,
// then is refused, never left open for the life of the process.

type Allow = { behavior: 'allow' }

/** A clock whose timers run when the test says, and a request that waits for its signal or an answer. */
function setup() {
  const timers: { ms: number; run: () => void; cancelled: boolean }[] = []
  const after = (ms: number, run: () => void) => {
    const timer = { ms, run, cancelled: false }
    timers.push(timer)
    return { cancel() { timer.cancelled = true } }
  }
  let answer!: (decision: Allow | undefined) => void
  const ask = (signal: AbortSignal) => new Promise<Allow | undefined>(resolve => {
    answer = resolve
    if (signal.aborted) resolve(undefined)
    signal.addEventListener('abort', () => resolve(undefined), { once: true })
  })
  return { timers, after, ask, answer: (d: Allow | undefined) => answer(d) }
}

test('a request no phone answers is refused after the long wait, saying why', async () => {
  const s = setup()
  const decision = refuseUnanswered(s.after, WINDOWLESS_WAIT_MS, new AbortController().signal, s.ask)
  expect(s.timers.map(t => t.ms)).toEqual([WINDOWLESS_WAIT_MS])
  expect(WINDOWLESS_WAIT_MS >= 15 * 60_000).toBe(true)
  s.timers[0]!.run()
  expect(await decision).toEqual({ behavior: 'deny', message: WINDOWLESS_REFUSAL })
})

test("a phone's answer in time stands and ends the wait; the engine taking the request back refuses nothing", async () => {
  const answered = setup()
  const decision = refuseUnanswered(answered.after, WINDOWLESS_WAIT_MS, new AbortController().signal, answered.ask)
  answered.answer({ behavior: 'allow' })
  expect(await decision).toEqual({ behavior: 'allow' })
  expect(answered.timers[0]!.cancelled).toBe(true)
  const withdrawn = setup()
  const engine = new AbortController()
  const gone = refuseUnanswered(withdrawn.after, WINDOWLESS_WAIT_MS, engine.signal, withdrawn.ask)
  engine.abort()
  expect(await gone).toBeUndefined()
  // Taken back before it was asked: nothing is refused either.
  const before = setup()
  expect(await refuseUnanswered(before.after, WINDOWLESS_WAIT_MS, engine.signal, before.ask)).toBeUndefined()
})
