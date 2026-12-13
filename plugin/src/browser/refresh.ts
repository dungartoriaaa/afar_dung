import type { EngineInterface } from 'claude-code'
import { OLDER_TEXT } from './careful'
import { callHost, HostError } from './client'
import { CORE_RELEASE, type CorePin } from './core-release'
import { pinnedHelper, type Helper } from './core-download'
import { discoverProfiles, INFO_MS } from './discovery'
import { afarFolders } from './folders'
import { namedHelperState, noteNamedHelper } from './helper-trust'
import { registerHost } from './register-host'
import type { BrowserState } from './state'

// Keeping Chrome's side in step with Afar (docs/chrome-link.md, "Keeping
// Chrome up to date"). Once the person has said yes to setting up the Chrome
// helper, each session start compares the extension build the helper carries
// with the one written to the extension folder; when they differ it sets up
// again as /afar chrome connect does (in Claude Desktop on Windows through the
// one-time scheduled task), without asking, then asks every connected
// extension of another build to reload itself. An extension too old to reload
// gets one line saying how to reload it by hand, once per build. A setup from
// before the yes was kept (the helper wrote the extension's folder) counts as
// that yes. A helper AFAR_CORE_BIN names must match its accepted path and SHA-256.

const SET_UP_KEY = 'chrome.setUpYes'
/** The extension build the person was last told to reload Afar Browser Link for: one line per build. */
const TOLD_KEY = 'chrome.reloadToldFor'

/** The person said yes to setting up the Chrome helper: typed /afar chrome connect, or asked for something browser_connect set up. */
export async function recordSetUp($: EngineInterface): Promise<void> {
  await $.store.set(SET_UP_KEY, true).catch(() => {})
}

export async function hasSetUpYes($: EngineInterface): Promise<boolean> {
  return (await $.store.get(SET_UP_KEY).catch(() => undefined)) === true
}

/** What a session start did, for its tests and the transcript. */
export type Refreshed = { registered: boolean; reloaded: string[]; older: string[] } | undefined

/**
 * Brings the helper's registration and the extensions in Chrome up to the
 * helper's build; nothing without the person's yes on record, or a setup of
 * theirs from before it was kept.
 */
export async function refreshChrome($: EngineInterface, pin: CorePin = CORE_RELEASE): Promise<Refreshed> {
  if (!(await hasSetUpYes($)) && !(await wroteExtension($))) return undefined
  const named = await namedHelperState($)
  if (named && !named.accepted) {
    await noteNamedHelper($, named)
    return undefined
  }
  const helper: Helper = named ? { binary: named.path, acceptedSha256: named.sha256 } : await pinnedHelper($, pin, true)
  if ('problem' in helper) return undefined
  const bundled = await bundledBuild($, helper.binary)
  if (!bundled) return undefined
  let registered = false
  if (helper.downloaded || helper.fromBundle || (await writtenBuild($)) !== bundled) {
    if ('problem' in (await registerHost($, helper.binary, helper.acceptedSha256))) return undefined
    registered = true
  }
  const reloaded: string[] = []
  const older: string[] = []
  for (const profile of await discoverProfiles($)) {
    if (profile.buildId === bundled) continue
    const name = profile.profileName || profile.profileDir || 'Chrome'
    try {
      const got = await callHost($, profile, 'extension.reload', { buildId: bundled }, INFO_MS) as { reloading?: unknown } | undefined
      if (got?.reloading === true) reloaded.push(name)
    } catch (error) {
      if (error instanceof HostError && error.code === 'unknown-method') older.push(name)
    }
  }
  if (older.length) await tellReload($, bundled, older)
  return { registered, reloaded, older }
}

/** The line the person reads when a connected extension cannot reload itself to the files Afar wrote. */
export function reloadNotice(profiles: readonly string[]): string {
  return `Afar: Afar Browser Link was updated on this computer. Reload Afar Browser Link in chrome://extensions (Chrome profile ${profiles.join(', ')}).`
}

/** Tells the person once per extension build, not at every session start; a host with no transcript tells nobody, so a later start tells. */
async function tellReload($: EngineInterface, buildId: string, profiles: readonly string[]): Promise<void> {
  if ((await $.store.get(TOLD_KEY).catch(() => undefined)) === buildId) return
  try {
    $.ui.log(reloadNotice(profiles))
  } catch {
    return
  }
  await $.store.set(TOLD_KEY, buildId).catch(() => {})
}

/** Said when an extension older than Afar meets a step and Afar could not bring its folder up to date by itself. */
export const OLDER_CONNECT_TEXT = 'Afar Browser Link in Chrome is older than Afar, and Afar could not update it by itself: ask the person to run ' +
  '/afar chrome connect, then press reload on Afar Browser Link in chrome://extensions.'

/** refreshChrome settling undefined whatever went wrong: what a session start begins and a step may wait for. */
export function catchUp($: EngineInterface): Promise<Refreshed> {
  return refreshChrome($).catch(() => undefined)
}

/**
 * What a step that met an extension older than Afar answers, once this
 * session's refresh is done (one starts when none did): press reload when
 * Afar's folder is current, so the reload loads the new files; run
 * /afar chrome connect first when Afar could not check or update it.
 */
export async function olderText($: EngineInterface, state: BrowserState): Promise<string> {
  const done = await (state.catchingUp ??= catchUp($))
  return done ? OLDER_TEXT : OLDER_CONNECT_TEXT
}

/** Whether the helper has written the extension's folder on this computer, which only a setup the person made does. */
async function wroteExtension($: EngineInterface): Promise<boolean> {
  const { folders, separator } = await afarFolders($)
  for (const folder of folders) {
    if (await $.fs.exists([folder, 'extension', 'manifest.json'].join(separator)).catch(() => false)) return true
  }
  return false
}

/** The extension build the helper carries (`afar-core bundle-info`); undefined from a helper without one or too old to say. */
async function bundledBuild($: EngineInterface, binary: string): Promise<string | undefined> {
  const run = await $.process.run([binary, 'bundle-info'], { timeoutMs: 10_000 }).catch(() => undefined)
  if (!run || run.exitCode !== 0) return undefined
  try {
    const buildId = (JSON.parse(run.stdout) as { extension?: { buildId?: unknown } }).extension?.buildId
    return typeof buildId === 'string' && /^[0-9a-z]{3,64}$/.test(buildId) ? buildId : undefined
  } catch {
    return undefined
  }
}

/** The build written to `<Afar folder>/extension/build.json`, which the extension Chrome loads is read from. */
async function writtenBuild($: EngineInterface): Promise<string | undefined> {
  const { folders, separator } = await afarFolders($)
  for (const folder of folders) {
    const text = await $.fs.read([folder, 'extension', 'build.json'].join(separator)).catch(() => undefined)
    if (text === undefined) continue
    try {
      const buildId = (JSON.parse(text) as { buildId?: unknown }).buildId
      return typeof buildId === 'string' ? buildId : undefined
    } catch {
      return undefined
    }
  }
  return undefined
}
