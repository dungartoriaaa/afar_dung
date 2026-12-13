import type { EngineInterface } from 'claude-code'
import { versionedStore } from '../compat/store'
import { keepLastEnvironment, seenEnvironments } from '../launch/environments'
import { registry, shortenFolder, type Member } from '../mirror/registry'
import { DEFAULT_ID, listProfiles, type Profile } from './profiles'
import { accountRoots, type AccountRoots } from './roots'
import { described, transcripts } from './transcripts'

// The dashboard's Accounts page: a card per sign-in (Claude Desktop's, read
// only, and each terminal profile's) with the sessions live on it now, the
// account new sessions from phones start under, and the conversations that
// can move to another account. Only what Claude Code recorded is read, never
// a credential.

const PREFERRED = 'accounts.preferred'
/** How many closed conversations the Move list offers, newest first, beside every live one. */
const RECENT_MOST = 40
/** Where a Desktop session is listed: Desktop signs in by itself, apart from every profile. */
export const DESKTOP_ID = 'desktop'

export type LiveRef = { sessionId: string; title: string; folder?: string }

export type AccountCard = {
  id: string
  label: string
  folder: string
  email?: string
  organization?: string
  /** A Team, Enterprise or Console organization's: a conversation leaves it only after the person says yes. */
  isOrganization: boolean
  isDefault: boolean
  /** The profile of the session serving the dashboard: it is never removed from here. */
  isCurrent: boolean
  /** No sign-in recorded yet: the card waits for the person's /login in the terminal Afar opened. */
  isWaiting: boolean
  /** New sessions from phones start under it. */
  isPreferred: boolean
  live: LiveRef[]
}

export type DesktopCard = { email?: string; live: LiveRef[] }
export type AccountBoard = { desktop?: DesktopCard; accounts: AccountCard[] }

export type MovableSession = {
  sessionId: string
  title: string
  /** Its project folder, shortened to `~`, which the page filters by. */
  folder: string
  cwd?: string
  /** The account it is on now: a profile's id, or `desktop`. */
  from: string
  isLive: boolean
  /** The live session runs in a terminal, which Afar can ask to end; Desktop and VS Code are ended by the person. */
  canStop: boolean
  usedAt: number
}

const liveRef = (m: Member): LiveRef => ({ sessionId: m.summary.sessionId, title: m.summary.title,
  ...(m.summary.folder && { folder: m.summary.folder }) })

/** The account a live session runs on: `desktop`, or its profile's id (the default when its summary names none). */
export function liveAccount(m: Member): string {
  return m.summary.surface === 'desktop' ? DESKTOP_ID : m.summary.account ?? DEFAULT_ID
}

/** The account new sessions from phones start under, when it is still listed and signed in; else the default. */
export function preferredOf(profiles: readonly Profile[], stored: unknown): string {
  const picked = profiles.find(p => p.id === stored && p.email)
  return picked?.id ?? DEFAULT_ID
}

export async function preferredAccount($: EngineInterface, profiles: readonly Profile[]): Promise<string> {
  return preferredOf(profiles, await versionedStore($).get(PREFERRED).catch(() => undefined))
}

/**
 * New sessions from phones start under this account: the phone's picker
 * preselects it in the terminal (docs/environments.md). Running sessions are
 * untouched. Undefined when it is not a signed-in profile.
 */
export async function setPreferred($: EngineInterface, profiles: readonly Profile[], id: string): Promise<Profile | undefined> {
  const profile = profiles.find(p => p.id === id && p.email)
  if (!profile) return undefined
  await versionedStore($).set(PREFERRED, profile.id)
  await keepLastEnvironment($, 'terminal')
  return profile
}

export function boardOf(profiles: readonly Profile[], live: readonly Member[], preferredId: string, hasDesktop: boolean,
  home?: string): AccountBoard {
  const on = (id: string) => live.filter(m => liveAccount(m) === id).map(liveRef)
  const desktopLive = live.filter(m => liveAccount(m) === DESKTOP_ID)
  // What the engine says of a Desktop session's own sign-in (accounts/index.ts sessionEmail), never the CLI's.
  const desktopEmail = desktopLive.find(m => m.summary.email)?.summary.email
  return {
    ...((hasDesktop || desktopLive.length > 0) && { desktop: { ...(desktopEmail && { email: desktopEmail }), live: desktopLive.map(liveRef) } }),
    accounts: profiles.map(p => ({
      id: p.id, label: p.label, folder: shortenFolder(p.config, home),
      ...(p.email && { email: p.email }), ...(p.organization && { organization: p.organization }),
      isOrganization: p.isOrganization, isDefault: p.isDefault, isCurrent: p.isCurrent, isWaiting: !p.email, isPreferred: p.id === preferredId, live: on(p.id),
    })),
  }
}

export async function accountBoard($: EngineInterface): Promise<AccountBoard> {
  const roots = await accountRoots($)
  if (!roots) return { accounts: [] }
  const [profiles, live, seen] = await Promise.all([listProfiles($, roots), registry($).read().catch(() => []),
    seenEnvironments($).catch((): Record<string, number> => ({}))])
  return boardOf(profiles, live, await preferredAccount($, profiles), Boolean(seen.desktop), roots.current.home)
}

/**
 * The conversations that can move: every live one with a transcript, and the
 * newest closed ones, of every profile. Desktop's are kept in the default
 * profile's folder and listed as Desktop's by how their Claude Code started.
 */
export async function movableSessions($: EngineInterface, roots: AccountRoots, profiles: readonly Profile[]): Promise<MovableSession[]> {
  const { separator, isWindows, home } = roots.current
  const live = new Map((await registry($).read().catch(() => [])).map(m => [m.summary.sessionId, m]))
  const all = (await Promise.all(profiles.map(p => transcripts($, p, separator)))).flat().sort((a, b) => b.usedAt - a.usedAt)
  const closedIds = new Set(all.filter(c => !live.has(c.sessionId)).slice(0, RECENT_MOST).map(c => c.sessionId))
  const picked = all.filter(c => live.has(c.sessionId) || closedIds.has(c.sessionId))
  const seen = new Set<string>()
  return (await described($, picked, isWindows)).flatMap(c => {
    // One row per conversation: a copy already carried to another profile is not offered twice.
    if (seen.has(c.sessionId)) return []
    seen.add(c.sessionId)
    const member = live.get(c.sessionId)
    const from = member ? liveAccount(member) : c.entrypoint === 'claude-desktop' ? DESKTOP_ID : c.profile.id
    const folder = c.cwd ? shortenFolder(c.cwd, home) : ''
    return [{
      sessionId: c.sessionId, title: c.title || member?.summary.title || 'Untitled session', folder, ...(c.cwd && { cwd: c.cwd }),
      from, isLive: Boolean(member), canStop: member?.summary.surface === 'cli', usedAt: c.usedAt,
    }]
  })
}

/** The profile a conversation's transcript is kept in: Desktop's are in the default profile's folder. */
export function holderOf(profiles: readonly Profile[], from: string): Profile | undefined {
  return profiles.find(p => p.id === (from === DESKTOP_ID ? DEFAULT_ID : from))
}
