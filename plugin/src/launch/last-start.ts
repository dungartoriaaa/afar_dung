import type { EngineInterface } from 'claude-code'

// The last new session a device asked this computer for, as far as it got,
// for /afar doctor: which way it started (Claude Desktop or the CLI), the step
// it reached and what stopped it. Kept on this computer only, and holds no
// prompt or folder: a refusal's words from Desktop are cut short.

export const LAST_START_KEY = 'launch.lastStart'
/** Steps in order: the ask's checks, the folder, its trust, the start call, Desktop's own steps, the link to the new session. */
export type StartStep = 'checks' | 'folder' | 'trust' | 'start' | 'detach' | 'link' | 'opened'
export type StartRoute = 'desktop' | 'cli'
export type LastStart = { at: number; route: StartRoute; step: StartStep; reason?: string; detail?: string }

const DETAIL_MOST = 160

/** One attempt as it goes: each step reached, and what the start call answered or threw. */
export function startTrace(route: StartRoute) {
  let step: StartStep = 'checks'
  let detail: string | undefined
  return {
    step(next: StartStep) { step = next },
    /** What the start call answered or threw, for a failure. */
    detail(text: string | undefined) { detail = text?.replace(/\s+/g, ' ').trim().slice(0, DETAIL_MOST) || undefined },
    get route() { return route },
    /** The record of the attempt, ended by `reason` (none when it opened). */
    record(reason: string | undefined, at = Date.now()): LastStart {
      return { at, route, step: reason === undefined ? 'opened' : step,
        ...(reason !== undefined && { reason }), ...(reason !== undefined && detail && { detail }) }
    },
  }
}
export type StartTrace = ReturnType<typeof startTrace>

/** Keeps how the attempt ended. A function declared here: the engine follows its handle into such, never into a method. */
export async function saveStart($: EngineInterface, trace: StartTrace, reason: string | undefined): Promise<void> {
  // Never in the way of the answer: a host with no store keeps no record.
  try { await $.store.set(LAST_START_KEY, trace.record(reason)) } catch { /* nothing kept */ }
}

export async function lastStart($: EngineInterface): Promise<LastStart | undefined> {
  let value: LastStart | undefined
  try { value = await $.store.get(LAST_START_KEY) as LastStart | undefined } catch { return undefined }
  return value && typeof value.at === 'number' && typeof value.route === 'string' && typeof value.step === 'string' ? value : undefined
}
