// How long the phone waits for the computer's answer to a read (an agent, a
// step, a session's settings or commands, a longer history page) before it
// says the computer did not answer. A slow link or a busy session is not a
// lost one: the read is sent again while it waits, and only a read the
// computer answers the same way twice is (nothing it runs, no prompt).

/** A read still unanswered after this shows as not answered, with a retry. */
export const ANSWER_WAIT_MS = 20_000;
/** When a read with no answer yet goes again: a message lost on the way costs this, not the whole wait. */
export const ASK_AGAIN_MS = [5_000, 12_000] as const;

type Timers = { after(ms: number, run: () => void): () => void };
const realTimers: Timers = {
  after(ms, run) {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
};

/**
 * Sends `ask` now, again at each ASK_AGAIN_MS while `isWaiting()`, and calls
 * `gaveUp` at ANSWER_WAIT_MS if it still waits. Returns a cancel.
 */
export function askPatiently(ask: () => void, isWaiting: () => boolean, gaveUp: () => void, timers: Timers = realTimers): () => void {
  const cancels = [
    ...ASK_AGAIN_MS.map(ms => timers.after(ms, () => { if (isWaiting()) ask(); })),
    timers.after(ANSWER_WAIT_MS, () => { if (isWaiting()) gaveUp(); }),
  ];
  ask();
  return () => { for (const cancel of cancels) cancel(); };
}
