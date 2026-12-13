import type { EngineInterface } from 'claude-code'
import { callHost } from './client'
import { INFO_MS, type Profile } from './discovery'
import { profileName } from './profile'
import type { BrowserState } from './state'

// The person's "Full DevTools access" switch, as the extension in a profile
// reports it (docs/chrome-link.md). Only the extension enforces it and only
// its popup changes it; the mod reads it to tell Claude and the person where
// things stand.

/** Where the person turns it on or off. */
export const SWITCH_PLACE = 'the Afar Browser Link toolbar popup in Chrome ("Full DevTools access")'

/** The DevTools tools, named in what the mod says about the switch. */
const DEVTOOLS_TOOLS = 'browser_console, browser_network, browser_eval and browser_cdp'

/** The switch in a profile; undefined from an extension too old to have one, or a helper that does not answer. */
export async function readDevtools($: EngineInterface, profile: Profile): Promise<boolean | undefined> {
  try {
    const got = await callHost($, profile, 'settings.get', {}, INFO_MS) as { fullDevtools?: unknown } | undefined
    return typeof got?.fullDevtools === 'boolean' ? got.fullDevtools : undefined
  } catch {
    return undefined
  }
}

/**
 * Keeps what the extension said for the session; the first time this session
 * hears it on, one line in the transcript says so and where to turn it off.
 */
export function noteDevtools($: EngineInterface, state: BrowserState, isOn: boolean | undefined): void {
  if (isOn === undefined) return
  state.fullDevtools = isOn
  if (!isOn || state.isDevtoolsNoted || !state.profile) return
  state.isDevtoolsNoted = true
  try {
    $.ui.log(devtoolsNotice(state.profile))
  } catch { /* A host with no transcript has nowhere to show it. */ }
}

export function devtoolsNotice(profile: Profile): string {
  return `Afar: full DevTools access is on in Chrome profile ${profileName(profile)}. Claude can inspect and control everything ` +
    `in the pages it may use there, signed-in data included. Turn it off in ${SWITCH_PLACE}.`
}

/** browser_status's line about the switch. */
export function devtoolsStatus(isOn: boolean): string {
  return isOn
    ? `Full DevTools access is on in this profile, so ${DEVTOOLS_TOOLS} work. The person can turn it off in ${SWITCH_PLACE}.`
    : `Full DevTools access is off in this profile, so ${DEVTOOLS_TOOLS} are refused until the person turns it on in ${SWITCH_PLACE}.`
}

/** The refusal when the extension answers that the switch is off. */
export function devtoolsOffText(profile: Profile | undefined): string {
  const where = profile ? ` in Chrome profile ${profileName(profile)}` : ''
  return `Full DevTools access is off${where}, so ${DEVTOOLS_TOOLS} cannot work there. Ask the person whether to turn it on in ` +
    `${SWITCH_PLACE}; until then use browser_read, browser_text and browser_screenshot.`
}
