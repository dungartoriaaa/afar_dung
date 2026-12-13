import type { PushNote } from './sender'

/**
 * "Needs you" and "done" wait this long before they push, and stay quiet if the
 * person acted at the computer meanwhile (ux.md, "Quiet while you are at the
 * computer"). The same minute Claude Code waits before its own idle notice.
 */
export const QUIET_MS = 60_000

type Timer = { cancel(): void }
type Clock = { after(ms: number, run: () => void): Timer }

/**
 * One session's pushes. Errors and usage go at once; so does anything from a
 * turn the phone started, whose person is away from the computer by then. A
 * phone with the app open gets none of them (the sender's 60-second rule).
 */
export function quietPushes(clock: Clock, push: (note: PushNote) => void) {
  /** Counts what the person did at the computer: a key in the prompt box, a turn starting. */
  let acted = 0
  let isPhoneTurn = false
  const waiting = new Set<Timer>()

  return {
    /** A key typed in this terminal's prompt box. */
    typed() { acted++ },
    /** A turn started, from the phone or at the computer. */
    turnStarted(from: 'phone' | 'computer') {
      acted++
      isPhoneTurn = from === 'phone'
    },
    /** `isStillDue` is asked when the wait ends: a request answered meanwhile is not pushed. */
    send(note: PushNote, isStillDue: () => boolean = () => true) {
      if ((note.kind !== 'decision' && note.kind !== 'done') || isPhoneTurn) {
        push(note)
        return
      }
      const since = acted
      const wait = clock.after(QUIET_MS, () => {
        waiting.delete(wait)
        if (acted === since && isStillDue()) push(note)
      })
      waiting.add(wait)
    },
    close() {
      for (const wait of waiting) wait.cancel()
      waiting.clear()
    },
  }
}
