import type { EngineInterface } from 'claude-code'

// The times a phone found a thread out of step with the computer's revision
// and read it again (history.get with `reason: 'resync'`), for /afar doctor.

const KEY = 'mirror.resyncs'
export type Resyncs = { count: number; lastAt: number }

/** Counts one resync a phone asked for. */
export async function noteResync($: EngineInterface, at = Date.now()): Promise<void> {
  const held = (await $.store.get(KEY)) as Resyncs | undefined
  await $.store.set(KEY, { count: (held?.count ?? 0) + 1, lastAt: at })
}

/** The resyncs counted on this computer, or none yet. */
export async function resyncs($: EngineInterface): Promise<Resyncs | undefined> {
  const held = (await $.store.get(KEY)) as Resyncs | undefined
  return held && held.count > 0 ? held : undefined
}
