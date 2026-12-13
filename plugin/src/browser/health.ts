import type { EngineInterface } from 'claude-code'
import { host } from '../compat/host'
import { PRESENCE_CHECK_MS } from '../devices/presence'
import { noteChrome, refreshPhones } from '../mirror/index'
import { setChromeStatus } from '../ui/status'
import { hostInfo } from './client'
import { findAgain, INFO_MS, surveyProfiles, withKnownName, type SeenProfile } from './discovery'
import { afarFolders, helperBinary } from './folders'
import { profileName } from './profile'
import { rememberProfile } from './routing'
import type { BrowserState } from './state'

// Whether the session's Chrome profile still answers: for the status line,
// browser_status and `/afar chrome status`, and, when no profile answers at
// all, the likely cause with its fix in one line.

/** The host manifest `register-native-host` writes into the Afar folder on Windows (docs/chrome-link.md). */
const MANIFEST_FILE = 'dev.afar.chrome.json'

const NOT_SET_UP = "Afar's Chrome helper is not set up on this computer. Fix: run /afar chrome connect."
const NOT_REGISTERED = "Afar's Chrome helper is not registered with Chrome. Fix: run /afar chrome connect."
const CLOSED_OR_OFF = 'Chrome is closed, or the Afar Browser Link extension is off or missing in the profile. ' +
  'Fix: open Chrome and turn the extension on in chrome://extensions; if it is not there, run /afar chrome connect to add it.'

/** Shows the session's profile, connected or not, on the status line and in the phones' session sheet; none clears both. */
export function showLink(name: string | undefined, isConnected = true): void {
  setChromeStatus(name, isConnected)
  noteChrome(name === undefined ? undefined : { profile: name, isConnected })
}

/** Notes whether the held profile's helper answers; the status line is drawn again only when that changed. */
export async function markLink($: EngineInterface, state: BrowserState, isConnected: boolean): Promise<void> {
  const profile = state.profile
  if (!profile || state.isDisconnected === !isConnected) return
  state.isDisconnected = !isConnected
  showLink(profileName(profile), isConnected)
  await refreshPhones($, true).catch(() => {})
}

/** Asks the held profile's helper whether it answers now (`/v1/info`), following a helper that restarted elsewhere. */
export async function checkLink($: EngineInterface, state: BrowserState): Promise<boolean> {
  const profile = state.profile
  if (!profile) return false
  const answers = await hostInfo($, profile, INFO_MS)
    .then(info => info.instanceId === profile.instanceId && info.connected === true, () => false)
  const found = answers ? profile : await findAgain($, profile).catch(() => undefined)
  // The person picked another profile meanwhile.
  if (state.profile !== profile) return false
  if (found) rememberProfile(state, found)
  await markLink($, state, found !== undefined)
  return found !== undefined
}

/** Checks the held profile on the phones' presence clock, until the session or its pick changes. */
export function watchLink($: EngineInterface, state: BrowserState): void {
  const generation = state.generation
  const timer = $.clock.every(PRESENCE_CHECK_MS, () => {
    if (state.generation !== generation || !state.profile) timer.cancel()
    else void checkLink($, state).catch(() => {})
  })
}

/** What this session and this computer have of Chrome right now. */
export type LinkView = {
  /** The session's profile as its host answered just now. */
  session?: SeenProfile
  /** The other profiles whose hosts left a discovery file. */
  others: SeenProfile[]
  /** When no profile answers at all: the likely cause and its fix. */
  problem?: string
}

/** Looks at every profile's helper now; the held one's answer also sets the status line. */
export async function viewLink($: EngineInterface, state: BrowserState): Promise<LinkView> {
  const seen = await surveyProfiles($)
  const held = state.profile
  const own = held && seen.find(entry => entry.profile.instanceId === held.instanceId)
  const session = held && { profile: own ? withKnownName(held, own.profile) : held, isConnected: own?.isConnected === true }
  if (session) await markLink($, state, session.isConnected)
  const others = seen.filter(entry => entry.profile.instanceId !== held?.instanceId)
  const problem = seen.some(entry => entry.isConnected) ? undefined : await linkProblem($, seen)
  return { ...(session && { session }), others, ...(problem && { problem }) }
}

/** Why no profile answers, most likely, and its fix, in one line. */
export async function linkProblem($: EngineInterface, seen: readonly SeenProfile[]): Promise<string> {
  // A host wrote its file, so the helper is set up: Chrome or the extension is what went away.
  if (seen.length) return CLOSED_OR_OFF
  const registered = await isRegistered($)
  if (registered === false) return (await helperBinary($)) ? NOT_REGISTERED : NOT_SET_UP
  if (registered === undefined && !(await helperBinary($))) return NOT_SET_UP
  return CLOSED_OR_OFF
}

/**
 * On Windows, whether the helper's manifest is where it registers it;
 * undefined elsewhere, where each browser keeps its own copy.
 */
async function isRegistered($: EngineInterface): Promise<boolean | undefined> {
  if (!(await host($)).isWindows) return undefined
  const { folders, separator } = await afarFolders($)
  if (!folders[0]) return undefined
  return $.fs.exists(folders[0] + separator + MANIFEST_FILE).catch(() => undefined)
}
