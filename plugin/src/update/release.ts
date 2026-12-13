import type { EngineInterface } from 'claude-code'

import { fetchCompat } from '../compat/http'
import { versionedStore } from '../compat/store'

// Which Afar is released, and which one this process runs (docs/updating.md). The newest release is the `version` in plugin.json on the public
// repository's default branch, read without a sign-in at most once a day by
// all sessions together, and again on /afar when the last look is older than
// LOOK_AGAIN_MS. Offline, a rate limit or a private repository (404) changes
// nothing and says nothing: the last answer stands.

export const REPOSITORY = 'nk-batman21/afar'
export const MANIFEST_URL = `https://raw.githubusercontent.com/${REPOSITORY}/main/plugin/.claude-plugin/plugin.json`
/** What the sessions last learned: when they looked, and the newest version GitHub served then, if any. */
export const RELEASE_KEY = 'update.release'
/** A background look waits this long after the last one, whichever session made it. */
export const CHECK_EVERY_MS = 24 * 60 * 60_000
/** /afar looks again when the last look is older than this. */
export const LOOK_AGAIN_MS = 10 * 60_000
/** As a gap: never look, only read what is known. */
export const NEVER_LOOK = Number.POSITIVE_INFINITY

export type Release = { at: number; latest?: string }

/** Plain `1.2.3`, with an optional `-pre` part that sorts before the plain one. */
const VERSION = /^(\d{1,9})\.(\d{1,9})\.(\d{1,9})(?:-([0-9A-Za-z.-]{1,20}))?$/

/** Whether `candidate` is a later version than `current`; false when either is not a plain version. */
export function isNewer(candidate: string | undefined, current: string | undefined): boolean {
  const a = candidate === undefined ? null : VERSION.exec(candidate)
  const b = current === undefined ? null : VERSION.exec(current)
  if (!a || !b) return false
  for (let i = 1; i <= 3; i++) {
    const diff = Number(a[i]) - Number(b[i])
    if (diff !== 0) return diff > 0
  }
  // 1.2.3-beta comes before 1.2.3; two pre-releases compare as text.
  if (a[4] === b[4]) return false
  if (a[4] === undefined) return true
  if (b[4] === undefined) return false
  return a[4] > b[4]
}

export function isVersion(text: unknown): text is string {
  return typeof text === 'string' && VERSION.test(text)
}

const running = new Map<string, string | undefined>()

/**
 * The version in the plugin.json of the folder this process loaded its code
 * from. A session keeps that folder until /reload-plugins, so after an update
 * it still says the version it runs. Undefined when it cannot be read.
 */
export async function runningVersion($: EngineInterface): Promise<string | undefined> {
  let root: string
  try { root = $.plugin.root } catch { return undefined }
  if (typeof root !== 'string' || !root) return undefined
  if (running.has(root)) return running.get(root)
  const separator = root.includes('\\') ? '\\' : '/'
  const text = await $.fs.read(root.replace(/[\\/]+$/, '') + separator + '.claude-plugin' + separator + 'plugin.json').catch(() => undefined)
  let version: string | undefined
  try { version = typeof text === 'string' ? (JSON.parse(text) as { version?: unknown }).version as string : undefined } catch { /* unreadable */ }
  const found = isVersion(version) ? version : undefined
  running.set(root, found)
  return found
}

/** The newest version GitHub serves now; undefined offline, rate limited, private (404) or unreadable. */
export async function fetchLatest($: EngineInterface): Promise<string | undefined> {
  const response = await fetchCompat($, MANIFEST_URL, { timeoutMs: 10_000, headers: { accept: 'application/json' } }).catch(() => undefined)
  if (!response?.ok) return undefined
  try {
    const version = (JSON.parse(response.text) as { version?: unknown }).version
    return isVersion(version) ? version : undefined
  } catch {
    return undefined
  }
}

function releaseRecord(value: unknown): Release | undefined {
  const kept = value as Release | undefined
  return kept && typeof kept.at === 'number' ? kept : undefined
}

/** What the sessions last learned, with no look. */
export async function lastRelease($: EngineInterface): Promise<Release | undefined> {
  return releaseRecord(await $.store.get(RELEASE_KEY).catch(() => undefined))
}

/**
 * The newest release as known, looking again first when the last look is
 * older than `gapMs`. The look is noted before it is made, so sessions that
 * start together make one; a failed look keeps the last version learned.
 */
export async function latestRelease($: EngineInterface, gapMs = CHECK_EVERY_MS, now = Date.now()): Promise<string | undefined> {
  // NEVER_LOOK: what is known, with no request (a phone's ping must not wait on GitHub).
  if (gapMs === NEVER_LOOK) return (await lastRelease($))?.latest
  const store = versionedStore($)
  const record = await store.get(RELEASE_KEY, { isVersioned: true })
  const kept = releaseRecord(record.value)
  if (kept && now - kept.at < gapMs) return kept.latest
  const claim = await store.set(RELEASE_KEY, { at: now, ...(kept?.latest && { latest: kept.latest }) } satisfies Release, { ifVersion: record.version })
  if (!claim.isSet) return (await lastRelease($))?.latest
  const latest = await fetchLatest($)
  if (!latest) return kept?.latest
  const saved = await store.set(RELEASE_KEY, { at: now, latest } satisfies Release, { ifVersion: claim.version })
  return saved.isSet ? latest : (await lastRelease($))?.latest
}
