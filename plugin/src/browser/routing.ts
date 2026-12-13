import type { Profile } from './discovery'
import { choiceLabels, profileName } from './profile'
import type { BrowserState, TabRef } from './state'

// One session, several Chrome profiles: every tab id Claude is given names
// one profile's tab, so a step goes to the profile that owns it. Chrome
// numbers tabs per browser process, so ids of two processes (Chrome and Edge,
// two channels, two user data folders) can collide; within one process every
// profile shares one count. Claude's id is Chrome's own unless another
// profile's tab took it first in this session.

/** The id Claude uses for a profile's tab, made the first time the tab is seen. */
export function tabIdFor(state: BrowserState, instanceId: string, chromeTabId: number): number {
  const known = knownTabId(state, instanceId, chromeTabId)
  if (known !== undefined) return known
  let id = chromeTabId
  // Taken by another profile's tab: the next free number past every id in use.
  if (state.tabs.has(id)) id = Math.max(chromeTabId, ...state.tabs.keys()) + 1
  state.tabs.set(id, { instanceId, chromeTabId })
  return id
}

/** Claude's id for a profile's tab, if the session has seen it. */
export function knownTabId(state: BrowserState, instanceId: string, chromeTabId: number): number | undefined {
  for (const [id, ref] of state.tabs) if (ref.instanceId === instanceId && ref.chromeTabId === chromeTabId) return id
  return undefined
}

/** Where a tab id Claude gave lives; undefined for an id the session never handed out. */
export function tabRef(state: BrowserState, tabId: number): TabRef | undefined {
  return state.tabs.get(tabId)
}

/** Notes a profile the session reaches, keeping the default's record current when its helper moved. */
export function rememberProfile(state: BrowserState, profile: Profile): void {
  state.profiles.set(profile.instanceId, profile)
  if (state.profile?.instanceId === profile.instanceId) state.profile = profile
}

/** Notes a tab Claude just used, for the cap's least recently used. */
export function touchTab(state: BrowserState, tabId: number): void {
  state.used.set(tabId, ++state.useCount)
}

/**
 * The profiles a name given to Claude means: the name Chrome shows, the
 * signed-in email, or the label browser_tabs gives it, spelled whole, case
 * and the spaces around it aside. Several when a name is shared, none when
 * nothing is called that: naming a profile picks it, so a near miss does not.
 */
export function profilesNamed(profiles: readonly Profile[], name: string): Profile[] {
  const said = name.trim().toLowerCase()
  if (!said) return []
  const labels = choiceLabels(profiles)
  return profiles.filter((profile, i) => [profileName(profile), profile.email ?? '', labels[i]!]
    .some(known => known.trim().toLowerCase() === said))
}

/**
 * Held request ids as the mod hands them on: each extension counts its own
 * (`h1`, `h2`), so the profile's instance goes in front, and an answer goes
 * back to the profile that holds the request.
 */
export function holdIdFor(instanceId: string, holdId: string): string {
  return `${instanceId}/${holdId}`
}

/** The ids of `holdIdFor`, by the profile that holds them. */
export function holdIdsByProfile(holdIds: readonly string[]): Map<string, string[]> {
  const byProfile = new Map<string, string[]>()
  for (const id of holdIds) {
    const at = id.indexOf('/')
    if (at <= 0) continue
    const instanceId = id.slice(0, at)
    byProfile.set(instanceId, [...(byProfile.get(instanceId) ?? []), id.slice(at + 1)])
  }
  return byProfile
}
