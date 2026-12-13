import type { EngineInterface } from 'claude-code'
import { CAREFUL_PLACE, forget, readCareful, rememberedLines, setCareful, type CarefulView } from './careful'
import { CORE_RELEASE, type CorePin } from './core-release'
import { pinnedHelper } from './core-download'
import { discoverProfiles, type Profile, type SeenProfile } from './discovery'
import { readDevtools, SWITCH_PLACE } from './devtools-switch'
import { installSteps } from './extension'
import { viewLink } from './health'
import { checkNamedHelper } from './helper-trust'
import { endBrowserSession, stopBrowser } from './link'
import { choiceLabels, profileName } from './profile'
import { lastProfile } from './profile-memory'
import { recordSetUp } from './refresh'
import { registerHost } from './register-host'
import type { BrowserState } from './state'

// `/afar chrome connect | status | stop | careful | forget`, the person's
// side of the browser. Typed on this computer only: a phone never sends
// slash commands (mirror/commands.ts).

export const CHROME_USAGE = 'Use /afar chrome connect, /afar chrome status, /afar chrome stop, /afar chrome careful on|off ' +
  'or /afar chrome forget <site> | <kind> on <host> | all.'

/** The words after `/afar chrome`; the text the command prints. */
export async function chromeCommand($: EngineInterface, state: BrowserState, args: string): Promise<string> {
  const word = args.trim().toLowerCase()
  if (word === 'connect') return connectChrome($)
  if (word === 'status' || word === '') return status($, state)
  const careful = /^careful\s+(on|off)$/.exec(word)
  if (careful) return switchCareful($, state, careful[1] === 'on')
  const forgot = /^forget\s+(.+)$/.exec(word)
  if (forgot) return forgetCommand($, state, forgot[1]!.trim())
  if (word === 'stop') {
    const detached = await stopBrowser($, state)
    // Claude's tabs close too, except those it was asked to keep.
    await endBrowserSession($, state)
    return detached
      ? `Stopped Afar's Chrome control, detached ${detached} ${detached === 1 ? 'tab' : 'tabs'} and closed Claude's tabs. Claude waits for your next message.`
      : "Stopped Afar's Chrome control and closed Claude's tabs. Claude waits for your next message."
  }
  return CHROME_USAGE
}

/**
 * Gets the helper (downloading the pinned release when it is missing), which
 * writes the extension out and registers the native host with every Chromium
 * browser for this user (from a one-shot scheduled task in Claude Desktop on
 * Windows, register-host.ts), then says how to add the extension from the
 * folder its summary names.
 */
export async function connectChrome($: EngineInterface, pin: CorePin = CORE_RELEASE): Promise<string> {
  const done = await setUpChrome($, pin)
  return 'problem' in done ? done.problem : done.text
}

/**
 * The profile a Careful mode command is about: the session's, else the one
 * picked last while connected, else the only one connected.
 */
async function targetProfile($: EngineInterface, state: BrowserState): Promise<Profile | string> {
  if (state.profile) return state.profile
  const remembered = await lastProfile($)
  if (remembered) return remembered
  const connected = await discoverProfiles($)
  if (connected.length === 1) return connected[0]!
  return connected.length
    ? 'Several Chrome profiles are connected and this session has not picked one. Switch it in the Afar Browser Link toolbar popup of the profile you mean.'
    : 'No Chrome profile is connected. Open Chrome, or run /afar chrome connect.'
}

/** `/afar chrome careful on|off`: Afar asks before new sites and risky clicks in that profile, or Claude decides. */
async function switchCareful($: EngineInterface, state: BrowserState, on: boolean): Promise<string> {
  const profile = await targetProfile($, state)
  if (typeof profile === 'string') return profile
  try {
    await setCareful($, profile, on)
  } catch {
    return `Afar could not reach Chrome profile ${profileName(profile)}, so Careful mode did not change.`
  }
  state.carefuls.delete(profile.instanceId)
  return on
    ? `Careful mode is on in Chrome profile ${profileName(profile)}: Afar asks before Claude uses a new site or clicks something that pays, sends, deletes or submits.`
    : `Careful mode is off in Chrome profile ${profileName(profile)}: Claude decides on its own. It is still told never to type into password, code or card fields.`
}

/** `/afar chrome forget <site> | <kind> on <host> | all`. */
async function forgetCommand($: EngineInterface, state: BrowserState, what: string): Promise<string> {
  const profile = await targetProfile($, state)
  if (typeof profile === 'string') return profile
  const action = /^(sending|deleting|sharing|submitting forms|send|delete|share|submit)\s+on\s+(\S+)$/.exec(what)
  const kind = action ? ({ sending: 'send', deleting: 'delete', sharing: 'share', 'submitting forms': 'submit' } as Record<string, string>)[action[1]!] ?? action[1]! : undefined
  const entry = what === 'all' ? { all: true as const } : action ? { kind: kind!, host: action[2]! } : { site: what }
  try {
    await forget($, profile, entry)
  } catch {
    return `Afar could not reach Chrome profile ${profileName(profile)}, so nothing was forgotten.`
  }
  state.carefuls.delete(profile.instanceId)
  return what === 'all' ? `Forgot every "Always allow" in Chrome profile ${profileName(profile)}.` : `Forgot "Always allow ${what}" in Chrome profile ${profileName(profile)}.`
}

/** The same steps for the browser_connect tool, which tells a failure apart from the steps to add the extension. */
export async function setUpChrome($: EngineInterface, pin: CorePin = CORE_RELEASE): Promise<{ text: string } | { problem: string }> {
  const helper = await checkNamedHelper($) ?? await pinnedHelper($, pin, true)
  if ('problem' in helper) return helper
  const registered = await registerHost($, helper.binary, helper.acceptedSha256)
  if ('problem' in registered) return registered
  // The person said yes once: Afar refreshes this setup by itself when it updates (refresh.ts).
  await recordSetUp($)
  return { text: [
    ...(helper.downloaded ? [`Downloaded Afar's Chrome helper ${helper.downloaded} and checked it against its pinned SHA-256.`] : []),
    ...(helper.fromBundle ? [`Set up the Chrome helper ${helper.fromBundle} that came with Afar and checked it against its pinned SHA-256.`] : []),
    "Afar's Chrome helper is registered for this user's Chromium browsers.",
    installSteps(extensionFolder(registered.summary)),
  ].join('\n') }
}

/** The folder the helper wrote the extension to, from its JSON summary; undefined from a helper with none bundled. */
function extensionFolder(summary: string): string | undefined {
  try {
    const folder = (JSON.parse(summary) as { extension?: { folder?: unknown } }).extension?.folder
    return typeof folder === 'string' && folder ? folder : undefined
  } catch {
    return undefined
  }
}

/**
 * The session's profile, then each profile as connected or not (with its
 * full DevTools access switch), asking each helper now; what to fix when
 * none answers.
 */
async function status($: EngineInterface, state: BrowserState): Promise<string> {
  const view = await viewLink($, state)
  const lines = [state.profile ? `This session uses Chrome profile ${profileName(state.profile)}.` : 'This session has not picked a Chrome profile.']
  const listed: SeenProfile[] = [...(view.session ? [view.session] : []), ...view.others]
  const labels = choiceLabels(listed.map(seen => seen.profile))
  const switches = await Promise.all(listed.map(seen => (seen.isConnected ? readDevtools($, seen.profile) : undefined)))
  const carefuls = await Promise.all(listed.map(seen => (seen.isConnected ? readCareful($, seen.profile).catch(() => 'older' as const) : undefined)))
  listed.forEach((seen, i) => {
    const careful = carefuls[i]
    const facts = [
      seen.profile.extensionVersion && `Afar Browser Link ${seen.profile.extensionVersion}`,
      switches[i] !== undefined && `full DevTools access ${switches[i] ? 'on' : 'off'}`,
      careful && careful !== 'older' && `Careful mode ${careful.on ? 'on' : 'off'}`,
      careful === 'older' && 'extension older than Afar: press reload on Afar Browser Link in chrome://extensions',
    ].filter(Boolean)
    lines.push(`${labels[i]}: ${seen.isConnected ? `connected${facts.length ? ` (${facts.join(', ')})` : ''}` : 'not connected'}`)
    if (careful && careful !== 'older') lines.push(...alwaysAllowed(labels[i]!, careful))
  })
  if (switches.some(isOn => isOn !== undefined)) {
    lines.push(`Full DevTools access lets Claude inspect and control everything in the pages it may use; switch it in ${SWITCH_PLACE}.`)
  }
  if (carefuls.some(careful => careful && careful !== 'older')) {
    lines.push(`Careful mode makes Afar ask before Claude uses a new site or clicks something that pays, sends, deletes or submits; off, Claude decides. Switch it with ${CAREFUL_PLACE}.`)
  }
  if (view.problem) lines.push(`No Chrome profile is connected. ${view.problem}`)
  const sites = [...state.sites].filter(([, isAllowed]) => isAllowed).map(([site]) => site)
  if (sites.length) lines.push(`Sites allowed in this session: ${sites.join(', ')}.`)
  return lines.join('\n')
}

/** A profile's "Always allow" answers, and how to forget one. */
function alwaysAllowed(label: string, careful: CarefulView): string[] {
  const remembered = rememberedLines(careful)
  if (!remembered.length) return []
  return [`  Always allowed in ${label}: ${remembered.join(', ')}. Forget one with /afar chrome forget <site>, /afar chrome forget sending on <host>, or all with /afar chrome forget all.`]
}
