import type { AppAsk } from '../views/app-asks'
import type { After } from './engine-waits'

// A call to one of the Claude app's own tools can wait on a card only the app
// shows (views/app-asks.ts). Once it has run longer than one that needs no
// answer, phones get the question beside it: "Needs you", a notification, and a
// card with a No that refuses the call, so a session never sits on a question
// nobody away from the computer can see. The app's card stays the only Yes. The
// call runs on untouched beneath; its result, whoever answered there, ends it all.

/** How often a question that found another one open on the phones looks again, at the least. */
const AGAIN_MS = 3_000

/** The running mirror, as these questions need it. */
export type AppAskMirror = {
  /** What Claude reads at once where a phone said not to wait on such questions; undefined to ask. */
  refusal(asked: AppAsk): string | undefined
  /** A decision waits on the phones already: one question at a time. */
  isWaiting(): boolean
  /** Puts the question to the phones until `ended`; what Claude reads for a phone's No, or undefined. */
  ask(asked: AppAsk, ended: Promise<unknown>): Promise<string | undefined>
}

/** The phones' side of one running call: their refusal, or undefined once it ended without one. */
async function askBeside(after: After, asked: AppAsk, running: Promise<unknown>, mirror: () => AppAskMirror | undefined,
  signal: AbortSignal): Promise<string | undefined> {
  let isOver = false
  const ended = running.then(() => { isOver = true }, () => { isOver = true })
  let timer: { cancel(): void } | undefined
  const wait = (ms: number) => Promise.race([ended, new Promise<void>(resolve => { timer = after(ms, resolve) })])
  try {
    await wait(asked.afterMs)
    while (!isOver && !signal.aborted) {
      const open = mirror()
      if (!open) return undefined
      // Only now, not before the call: the app answers by itself for what it was allowed earlier.
      const refusal = open.refusal(asked)
      if (refusal !== undefined) return refusal
      if (!open.isWaiting()) return await open.ask(asked, ended)
      // A call that was only queued behind that question gets its whole time again.
      await wait(Math.max(AGAIN_MS, asked.afterMs))
    }
    return undefined
  } finally { timer?.cancel() }
}

/**
 * A `tool.call` of the app's own tools: the call's own result, or a phone's
 * refusal in its place, which leaves the call aborted beneath and takes the
 * app's card down with it.
 */
export async function answerApp<R>(after: After, asked: AppAsk, next: () => Promise<R>, mirror: () => AppAskMirror | undefined,
  signal: AbortSignal): Promise<R | { deny: string }> {
  const running = next()
  // Settled either way: awaited below, or left to the abort.
  running.catch(() => {})
  const refusal = await askBeside(after, asked, running, mirror, signal).catch(() => undefined)
  return refusal === undefined ? running : { deny: refusal }
}
