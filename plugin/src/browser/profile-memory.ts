import type { EngineInterface } from 'claude-code'
import { discoverProfiles, type Profile } from './discovery'

// The Chrome profile picked or used last on this computer, so a new session
// starts there without asking while it is connected. Claude switches by
// passing the profile the person named; nothing here asks.

const LAST_PROFILE = 'chrome.lastProfile'

/** Keeps the profile for the next sessions on this computer. */
export async function keepLastProfile($: EngineInterface, profile: Profile): Promise<void> {
  await $.store.set(LAST_PROFILE, profile.instanceId).catch(() => {})
}

/** The profile kept last, while it is connected; undefined when none was kept or it is not connected now. */
export async function lastProfile($: EngineInterface): Promise<Profile | undefined> {
  const instanceId = await $.store.get(LAST_PROFILE).catch(() => undefined)
  if (typeof instanceId !== 'string') return undefined
  return (await discoverProfiles($)).find(profile => profile.instanceId === instanceId)
}
