import type { EngineInterface } from 'claude-code'
import { callHost } from './client'
import { discoverProfiles, INFO_MS, type Profile } from './discovery'
import { NO_PROFILE_TEXT } from './extension'
import { lastProfile } from './profile-memory'

// Choosing the profile (architecture.md, "Choosing a profile"), with no
// question: the profile the person named, else the default kept on this
// computer (link.ts), else the connected profile the person used most
// recently, else the newest. What Claude reads names the profile used and
// how to switch, so Claude can tell the person instead of asking.

/** What Chrome calls the profile, as the person knows it. */
export function profileName(profile: Profile): string {
  return profile.profileName || profile.profileDir || 'Chrome'
}

/** One label per profile, told apart by email, browser or folder when names repeat. */
export function choiceLabels(profiles: readonly Profile[]): string[] {
  const names = profiles.map(profileName)
  const labels = profiles.map((profile, i) => {
    if (names.indexOf(names[i]!) === names.lastIndexOf(names[i]!)) return names[i]!
    return `${names[i]} (${profile.email || [profile.browser, profile.profileDir].filter(Boolean).join(' ')})`
  })
  return labels.map((label, i) => (labels.indexOf(label) === i ? label : `${label} ${i + 1}`))
}

export type Choice = { profile?: Profile; text: string }

/** Why a profile was picked without the person naming it, as Claude is told. */
export type PickReason = 'only' | 'kept' | 'recent' | 'newest'

const REASONS: Record<PickReason, string> = {
  only: 'the only one connected',
  kept: 'the default kept on this computer',
  recent: 'the one the person used most recently',
  newest: 'the one opened most recently',
}

/**
 * The connected profile to use when the person named none, among `among` (the
 * profiles a name fits) or every connected one: the only one, else the one
 * whose tab the person switched to last (as each extension's tab list says),
 * else the newest host. Never asks.
 */
export async function bestProfile($: EngineInterface, among?: readonly Profile[]): Promise<{ profile: Profile; reason: PickReason } | undefined> {
  const profiles = among ?? await discoverProfiles($)
  if (profiles.length <= 1) return profiles[0] && { profile: profiles[0], reason: 'only' }
  const used = await Promise.all(profiles.map(profile => lastUsedAt($, profile)))
  const newest = Math.max(...used)
  // Discovery lists the newest host first, which breaks a tie and stands in when no extension says.
  if (newest <= 0) return { profile: profiles[0]!, reason: 'newest' }
  return { profile: profiles[used.indexOf(newest)]!, reason: 'recent' }
}

/** When the person last switched to a tab of the profile (Chrome's `lastAccessed`); 0 when its extension does not say. */
async function lastUsedAt($: EngineInterface, profile: Profile): Promise<number> {
  try {
    const listed = await callHost($, profile, 'tabs.list', {}, INFO_MS) as { tabs?: { lastAccessed?: unknown }[] } | undefined
    return Math.max(0, ...(listed?.tabs ?? []).map(tab => (typeof tab.lastAccessed === 'number' && Number.isFinite(tab.lastAccessed) ? tab.lastAccessed : 0)))
  } catch {
    return 0
  }
}

/** The default kept on this computer while connected, else bestProfile, as Claude reads it: the pick and how to switch, or why there is none. */
export async function chooseProfile($: EngineInterface): Promise<Choice> {
  const connected = await discoverProfiles($)
  const last = connected.length > 1 ? await lastProfile($) : undefined
  const best = last ? { profile: last, reason: 'kept' as const } : await bestProfile($, connected)
  if (!best) return { text: NO_PROFILE_TEXT }
  return { profile: best.profile, text: pickedText(best.profile, best.reason, connected) }
}

/**
 * What Claude is told of a profile it was given without the person naming
 * one: which, why, and how the person switches, so Claude says it instead of asking.
 */
export function pickedText(profile: Profile, reason: PickReason, connected: readonly Profile[]): string {
  const labels = choiceLabels(connected)
  const at = connected.findIndex(other => other.instanceId === profile.instanceId)
  const otherLabels = labels.filter((_, i) => i !== at)
  const switching = otherLabels.length
    ? ` Also connected: ${otherLabels.join(', ')}. Tell the person which profile you used; to use another they can say "use my ${otherLabels[0]} profile", and you pass it as profile.`
    : ' To use another profile, the person adds the Afar Browser Link extension there (/afar chrome connect sets Chrome up).'
  return `Using Chrome profile ${labels[at] ?? profileName(profile)}, ${REASONS[reason]}.${switching}`
}

/** The profile's name with its account, as the person knows it. */
export function described(profile: Profile): string {
  return profile.email ? `${profileName(profile)} (${profile.email})` : profileName(profile)
}

/** The pick, and what Claude is told of it. */
export function picked(profile: Profile): Choice {
  const email = profile.email ? ` (${profile.email})` : ''
  return { profile, text: `Using Chrome profile ${profileName(profile)}${email} for this session.` }
}
