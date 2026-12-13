import type { EngineInterface } from 'claude-code'
import { removeFile } from '../compat/files'
import { HostError, hostInfo, type Endpoint } from './client'
import { afarFolders } from './folders'

// Finding the Chrome profiles that are open and connected: each native host
// writes `<Afar folder>/chrome/<instanceId>.json` and removes it when it
// exits. A file left by a host that died is stale: Afar removes it once its
// host plainly does not answer, and keeps it while the host is merely slow.

/** One connected profile: its host's address and what Chrome calls the profile. */
export type Profile = Endpoint & {
  instanceId: string
  browser: string
  profileDir?: string
  profileName?: string
  email?: string
  /** Chrome's colour for the profile, `#rrggbb`. */
  profileColor?: string
  extensionVersion?: string
  /** The extension's build, as its hello said; missing from an extension older than the version handshake. */
  buildId?: string
  startedAt: number
  /** The discovery file it was found through. */
  file: string
}

/** How long `/v1/info` may take; a local host answers at once. */
export const INFO_MS = 2_000
/** An instance ID names its discovery file: 16 to 128 of these characters (a UUID fits). */
const INSTANCE_ID = /^[A-Za-z0-9_-]{16,128}$/
const FILE_NAME = /^[A-Za-z0-9_-]{16,128}\.json$/

/** A profile whose host left a discovery file, and whether that host answers as connected right now. */
export type SeenProfile = { profile: Profile; isConnected: boolean }

/**
 * The connected profiles, one per instance, newest host first; stale
 * discovery files are removed. `clock` tells a slow host from a dead one.
 */
export async function discoverProfiles($: EngineInterface, clock: () => number = Date.now): Promise<Profile[]> {
  return (await surveyProfiles($, clock)).filter(seen => seen.isConnected).map(seen => seen.profile)
}

/**
 * Every profile with a live discovery file, one per instance (a connected
 * host first, then the newest): connected, or not (its host is slow, or its
 * extension went away). Stale files are removed, as in discoverProfiles.
 */
export async function surveyProfiles($: EngineInterface, clock: () => number = Date.now): Promise<SeenProfile[]> {
  const { folders, separator } = await afarFolders($)
  const found: SeenProfile[] = []
  for (const folder of folders) {
    const dir = folder + separator + 'chrome'
    const entries = await $.fs.list(dir).catch(() => [])
    const records = await Promise.all(entries
      .filter(entry => entry.kind === 'file' && FILE_NAME.test(entry.name))
      .map(async entry => {
        const file = dir + separator + entry.name
        return parseRecord(await $.fs.read(file).catch(() => ''), file)
      }))
    const checked = await Promise.all(records.map(record => (record ? check($, record, clock) : undefined)))
    for (const seen of checked) if (seen) found.push(seen)
  }
  const best = new Map<string, SeenProfile>()
  found.sort((a, b) => Number(b.isConnected) - Number(a.isConnected) || b.profile.startedAt - a.profile.startedAt)
  for (const seen of found) if (!best.has(seen.profile.instanceId)) best.set(seen.profile.instanceId, seen)
  return [...best.values()]
}

/** A discovery file's record; undefined for one half written or of another version, which is left alone. */
export function parseRecord(text: string, file: string): Profile | undefined {
  let raw: Record<string, unknown>
  try {
    raw = JSON.parse(text) as Record<string, unknown>
  } catch {
    return undefined
  }
  if (!raw || raw.v !== 1 || typeof raw.instanceId !== 'string' || !INSTANCE_ID.test(raw.instanceId)) return undefined
  const port = raw.port
  if (typeof port !== 'number' || !Number.isInteger(port) || port < 1 || port > 65535) return undefined
  if (typeof raw.token !== 'string' || raw.token.length < 16) return undefined
  return {
    instanceId: raw.instanceId, port, token: raw.token,
    browser: typeof raw.browser === 'string' ? raw.browser : 'chrome',
    ...strings(raw),
    startedAt: typeof raw.startedAt === 'number' ? raw.startedAt : 0,
    file,
  }
}

type Names = Pick<Profile, 'profileDir' | 'profileName' | 'email' | 'profileColor' | 'extensionVersion' | 'buildId'>

/** The optional names, where they are text, and the colour where it is one. */
function strings(raw: Record<string, unknown>): Names {
  const out: Names = {}
  for (const key of ['profileDir', 'profileName', 'email', 'extensionVersion', 'buildId'] as const) {
    const value = raw[key]
    if (typeof value === 'string' && value) out[key] = value
  }
  if (typeof raw.profileColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.profileColor)) out.profileColor = raw.profileColor
  return out
}

/**
 * The profile as its host describes it now, or undefined once its file is
 * gone. The file goes when the host refuses the token, names another
 * instance, or fails before the wait is up (nothing listens there); a host
 * that only ran out of time keeps it, as not connected.
 */
async function check($: EngineInterface, record: Profile, clock: () => number): Promise<SeenProfile | undefined> {
  const started = clock()
  try {
    const info = await hostInfo($, record, INFO_MS)
    if (info.instanceId !== record.instanceId) {
      await removeFile($, record.file)
      return undefined
    }
    if (info.connected !== true) return { profile: record, isConnected: false }
    return { profile: { ...record, ...strings(info), ...(typeof info.browser === 'string' && { browser: info.browser }) }, isConnected: true }
  } catch (error) {
    const isSlow = error instanceof HostError && error.code === 'unreachable' && clock() - started >= INFO_MS - 100
    if (isSlow) return { profile: record, isConnected: false }
    await removeFile($, record.file)
    return undefined
  }
}

/**
 * The profile found again by its instance, connected: its host may have
 * restarted on another port. A name already known is kept when the new host
 * could not read one.
 */
export async function findAgain($: EngineInterface, profile: Profile): Promise<Profile | undefined> {
  const again = (await discoverProfiles($)).find(found => found.instanceId === profile.instanceId)
  return again && withKnownName(profile, again)
}

/** A profile as found now, with the name it was known by when its host could not read one. */
export function withKnownName(known: Profile, found: Profile): Profile {
  return { ...found, ...(known.profileName && !found.profileName && { profileName: known.profileName }) }
}
