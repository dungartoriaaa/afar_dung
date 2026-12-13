import type { EngineInterface } from 'claude-code'

import { versionedStore } from '../compat/store'
import { fetchedBytes, fetchVoice, totalBytes, type Job, type Reason } from './fetch'
import { clearVoice, isReady, type Place } from './place'

// Turning voice typing on and off on this computer. One session at a time
// does the work, whichever session or phone asked, and says in the store what
// it is at; anyone else who asks meanwhile follows it there.

/** How it goes, as `voice.step` says it to a phone. */
export type Progress = { step: 'getting'; received: number; total: number } | { step: 'unpacking' } | { step: 'ready' } | { step: 'failed'; reason: Reason }

type Held = { owner: string; until: number; step: Job['step'] }

export const SETUP_KEY = 'voice.setup'
const BEAT_MS = 3_000
/** A session that went away mid-way is taken over after this. */
const LEASE_MS = 15_000

export async function underWay($: EngineInterface): Promise<Held | undefined> {
  const held = await $.store.get(SETUP_KEY) as Held | undefined
  return held && held.until > Date.now() ? held : undefined
}

async function claim($: EngineInterface, owner: string): Promise<boolean> {
  const held = await versionedStore($).get(SETUP_KEY, { isVersioned: true })
  if (held.value && (held.value as Held).until > Date.now()) return false
  return (await versionedStore($).set(SETUP_KEY, heldBy(owner, 'getting'), { ifVersion: held.version })).isSet
}

const heldBy = (owner: string, step: Held['step']): Held => ({ owner, until: Date.now() + LEASE_MS, step })

async function progressOf($: EngineInterface, place: Place, step: Held['step']): Promise<Progress> {
  return step === 'unpacking' ? { step } : { step, received: await fetchedBytes($, place), total: totalBytes(place) }
}

type Tell = (now: Progress) => void

/** Turns it on, or follows the session that is at it already: `tell` hears how it goes every few seconds, the end last. */
export async function turnOn($: EngineInterface, place: Place, tell: Tell = () => {}): Promise<Progress> {
  const owner = crypto.randomUUID()
  if (!(await claim($, owner))) return follow($, place, tell)
  const job: Job = { step: 'getting', isStopped: false, end() {} }
  const beat = async () => {
    // Not looked at by its time: a computer back from sleep goes on.
    if ((await $.store.get(SETUP_KEY) as Held | undefined)?.owner !== owner) {
      job.isStopped = true
      return job.end()
    }
    await $.store.set(SETUP_KEY, heldBy(owner, job.step))
    if (!job.isStopped) tell(await progressOf($, place, job.step))
  }
  const timer = $.clock.every(BEAT_MS, () => void beat().catch(() => {}))
  const reason = await fetchVoice($, place, job).catch((): Reason => 'failed')
  timer.cancel()
  if (!job.isStopped) await $.store.delete(SETUP_KEY)
  const end: Progress = reason ? { step: 'failed', reason } : { step: 'ready' }
  tell(end)
  return end
}

async function follow($: EngineInterface, place: Place, tell: Tell): Promise<Progress> {
  for (let held = await underWay($); held; held = await underWay($)) {
    tell(await progressOf($, place, held.step))
    await $.clock.sleep(BEAT_MS)
  }
  const end: Progress = await isReady($, place) ? { step: 'ready' } : { step: 'failed', reason: 'failed' }
  tell(end)
  return end
}

/** Ends a setup under way, then removes what is here; true once nothing of it is left. */
export async function turnOff($: EngineInterface, place: Place): Promise<boolean> {
  if (await underWay($)) {
    await $.store.delete(SETUP_KEY)
    // Its session hears of it at its next beat and ends its curl.
    await $.clock.sleep(BEAT_MS + 1000)
  }
  return clearVoice($, place)
}
