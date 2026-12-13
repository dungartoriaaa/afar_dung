import type { EngineInterface } from 'claude-code'
import { dashboardPort } from '../dashboard/index'
import { askAnywhere } from '../mirror/asks'
import { refreshPhones } from '../mirror/index'
import type { Send } from './act'
import { OLDER_TEXT, remember, type CarefulView } from './careful'
import { callHost, HostError } from './client'
import { devtoolsOffText, readDevtools, noteDevtools } from './devtools-switch'
import { discoverProfiles, findAgain, type Profile } from './discovery'
import { markLink, showLink, watchLink } from './health'
import { NO_PROFILE_TEXT } from './extension'
import { bestProfile, choiceLabels, pickedText, profileName } from './profile'
import { keepLastProfile, lastProfile } from './profile-memory'
import { holdIdFor, holdIdsByProfile, profilesNamed, rememberProfile, tabIdFor, tabRef, touchTab } from './routing'
import { isLocalPort, siteOf } from './sites'
import type { BrowserState, ProfilePick, TabRef } from './state'

// The session's link to its Chrome profiles: calls that go to the profile
// owning the tab and find its host again after Chrome restarted, and the two
// gates every tab step passes, that the tab is one Claude can use (a web page
// the person is not using right now) and, in Careful mode only, that the
// person allowed its site.

/** A step Claude may not take; the message says why and what to do instead. */
export class Refusal extends Error {}

/** An extension too old for a method this mod called; the step's answer says how to bring it up to date (serve.ts). */
export class OlderExtension extends Refusal {
  constructor() {
    super(OLDER_TEXT)
  }
}

/** A tab as `tabs.list` describes it. */
export type HostTab = {
  tabId: number
  windowId?: number
  url?: string
  title?: string
  active?: boolean
  inGroup?: boolean
  handedOver?: boolean
  openedByClaude?: boolean
  /** The profile it is in, by instance ID. */
  profile?: string
}

/**
 * Holds the person's pick as the session's default profile and shows it in
 * the status line; profiles used before stay usable, tabs and all. The
 * transcript hears once if full DevTools access is on there.
 */
export async function holdProfile($: EngineInterface, state: BrowserState, profile: Profile): Promise<void> {
  rememberProfile(state, profile)
  state.profile = profile
  state.isDisconnected = false
  state.generation++
  await keepLastProfile($, profile)
  showLink(profileName(profile))
  // The mirror draws the status line; ui/status.ts adds the profile to it.
  await refreshPhones($).catch(() => {})
  watchLink($, state)
  noteDevtools($, state, await readDevtools($, profile))
}

/** The default profile, picked with no question when there is none; steps that run alongside share one pick. */
export async function ensureProfile($: EngineInterface, state: BrowserState): Promise<ProfilePick> {
  if (state.profile) return { profile: state.profile }
  state.choosing ??= pickProfile($, state).finally(() => { state.choosing = undefined })
  return state.choosing
}

/**
 * The profile used last on this computer while it is connected, else the
 * best connected one (profile.ts). When several are connected, the pick
 * carries what Claude tells the person about the profile and how to switch.
 */
async function pickProfile($: EngineInterface, state: BrowserState): Promise<ProfilePick> {
  const connected = await discoverProfiles($)
  const last = await lastProfile($)
  const best = last ? { profile: last, reason: 'kept' as const } : await bestProfile($, connected)
  if (!best) throw new Refusal(NO_PROFILE_TEXT)
  await holdProfile($, state, best.profile)
  // With one profile connected there was nothing to pick, so nothing is added.
  return { profile: best.profile, note: connected.length > 1 ? pickedText(best.profile, best.reason, connected) : undefined }
}

/**
 * The connected profile the person named in their request, which Claude
 * passes on (`profile`): naming it is picking it, so one that fits is used
 * with no question. Of several that fit, the one the person used most
 * recently is used and Claude is told which; none is refused with the
 * connected profiles' names.
 */
export async function namedProfile($: EngineInterface, state: BrowserState, name: string): Promise<ProfilePick> {
  const connected = await discoverProfiles($)
  for (const profile of connected) rememberProfile(state, profile)
  const named = profilesNamed(connected, name)
  if (named.length === 1) return { profile: named[0]! }
  if (named.length > 1) {
    const best = (await bestProfile($, named))!
    return { profile: best.profile, note: `Several connected profiles fit "${name}". ${pickedText(best.profile, best.reason, named)}` }
  }
  const names = choiceLabels(connected)
  throw new Refusal(`No connected Chrome profile is called "${name}". ${names.length ? `Connected: ${names.join(', ')}.` : 'None is connected.'}`)
}

/**
 * The named profile as the session's default: held as the person's pick when
 * the session has none yet, as the profile question would have, else made the
 * default as a profile Claude uses is (useProfile).
 */
export async function useNamedProfile($: EngineInterface, state: BrowserState, name: string): Promise<ProfilePick> {
  const pick = await namedProfile($, state, name)
  const { profile } = pick
  if (!state.profile) await holdProfile($, state, profile)
  else if (useProfile(state, profile)) void keepLastProfile($, profile)
  return pick
}

/**
 * The profile Claude used last becomes the default for browser_open, and the
 * status line names it; true when it changed, so the caller keeps it for the
 * next session on this computer (keepLastProfile).
 */
export function useProfile(state: BrowserState, profile: Profile): boolean {
  if (state.profile?.instanceId === profile.instanceId) return false
  state.profile = profile
  state.isDisconnected = false
  showLink(profileName(profile))
  return true
}

/** Host errors after which the profile's host is looked for again. */
const LOST = new Set(['unreachable', 'unauthorized', 'disconnected'])

/**
 * One method of the extension: a call naming a tab goes to the profile that
 * owns it, with Chrome's own id; held requests' answers go to the profiles
 * that hold them; anything else to the default profile.
 */
export async function call($: EngineInterface, state: BrowserState, method: string, params: Record<string, unknown>, timeoutMs?: number): Promise<unknown> {
  if (method === 'fetch.decide') return decideHeld($, state, params, timeoutMs)
  if (typeof params.tabId === 'number') {
    const { profile, ref } = routed(state, params.tabId)
    touchTab(state, params.tabId)
    if (useProfile(state, profile)) void keepLastProfile($, profile)
    const result = await callOn($, state, profile, method, { ...params, tabId: ref.chromeTabId }, timeoutMs)
    return method === 'fetch.held' ? withHoldIds(result, ref.instanceId) : result
  }
  const profile = state.profile
  if (!profile) throw new Refusal('No Chrome profile is chosen for this session. Call browser_tabs or browser_choose_profile first.')
  return callOn($, state, profile, method, params, timeoutMs)
}

/** The profile and Chrome's id behind a tab id Claude gave; an id no profile's tab has yet is the default profile's own. */
function routed(state: BrowserState, tabId: number): { profile: Profile; ref: TabRef } {
  if (!tabRef(state, tabId) && state.profile) {
    rememberProfile(state, state.profile)
    tabIdFor(state, state.profile.instanceId, tabId)
  }
  const ref = tabRef(state, tabId)
  const profile = ref && state.profiles.get(ref.instanceId)
  if (!ref || !profile) throw new Refusal(`There is no tab ${tabId} in this session. Call browser_tabs.`)
  return { profile, ref }
}

/** One method of the extension in one profile; its host is found again once if it moved. */
export async function callOn($: EngineInterface, state: BrowserState, profile: Profile, method: string, params: Record<string, unknown>,
  timeoutMs?: number): Promise<unknown> {
  state.isUsed = true
  const isDefault = () => state.profile?.instanceId === profile.instanceId
  let result: unknown
  try {
    result = await callLinkedHost($, state, profile, method, params, timeoutMs)
  } catch (error) {
    // An extension from before this mod's methods: the one fix is the person's.
    if (error instanceof HostError && error.code === 'unknown-method') throw new OlderExtension()
    // Gone, restarted on another port, or its extension went away (a new host follows when it comes back).
    if (!(error instanceof HostError) || !LOST.has(error.code)) throw error
    const again = await findAgain($, profile)
    if (!again) {
      if (isDefault()) await markLink($, state, false)
      throw new Refusal(`Chrome on ${profileName(profile)} is not connected any more (it may have been closed). ` +
        'Tell the person, or call browser_choose_profile to go on in another connected profile.')
    }
    rememberProfile(state, again)
    result = await callLinkedHost($, state, again, method, params, timeoutMs)
  }
  // Its helper answered: a status line that said otherwise is drawn again.
  if (isDefault()) await markLink($, state, true)
  return result
}

/** The DevTools refusal names the host that answered, even if another call changed the default meanwhile. */
async function callLinkedHost($: EngineInterface, state: BrowserState, profile: Profile, method: string, params: Record<string, unknown>,
  timeoutMs?: number): Promise<unknown> {
  try {
    return await callHost($, profile, method, params, timeoutMs)
  } catch (error) {
    if (error instanceof HostError && error.code === 'devtools-off') {
      if (state.profile?.instanceId === profile.instanceId) state.fullDevtools = false
      throw new Refusal(devtoolsOffText(profile))
    }
    throw error
  }
}

/** `fetch.held` with each request's id made unique across profiles. */
function withHoldIds(result: unknown, instanceId: string): unknown {
  const held = (result as { held?: unknown } | undefined)?.held
  if (!Array.isArray(held)) return result
  return { ...(result as object), held: held.map(h => {
    const id = (h as { holdId?: unknown } | null)?.holdId
    return typeof id === 'string' ? { ...(h as object), holdId: holdIdFor(instanceId, id) } : h
  }) }
}

/** `fetch.decide` sent to each profile holding some of the requests; the outcomes under the ids Claude's side knows. */
async function decideHeld($: EngineInterface, state: BrowserState, params: Record<string, unknown>, timeoutMs?: number): Promise<unknown> {
  const holdIds = Array.isArray(params.holdIds) ? params.holdIds.filter((id): id is string => typeof id === 'string') : []
  const outcomes: Record<string, unknown> = {}
  await Promise.all([...holdIdsByProfile(holdIds)].map(async ([instanceId, ids]) => {
    const profile = state.profiles.get(instanceId)
    if (!profile) return
    const got = await callOn($, state, profile, 'fetch.decide', { ...params, holdIds: ids }, timeoutMs) as { outcomes?: Record<string, unknown> } | undefined
    for (const [id, outcome] of Object.entries(got?.outcomes ?? {})) outcomes[holdIdFor(instanceId, id)] = outcome
  }))
  return { outcomes }
}

/**
 * CDP commands on one tab, through the extension; `timeoutMs` for a step that
 * may take longer than a call's default. `isOrdinary`: a step Afar judged
 * ordinary (typing, a plain click), after which Careful mode holds only a
 * form, an upload or a download.
 */
export function sender($: EngineInterface, state: BrowserState, tabId: number, timeoutMs?: number, isOrdinary = false): Send {
  return async (method, params = {}) => {
    state.attached.add(tabId)
    try {
      // The session, so the extension marks a tab of the person's as this session's (and lets it go at its end).
      const sessionId = await $.session.id()
      const step = isOrdinary ? { step: 'ordinary' } : {}
      return (await call($, state, 'cdp.send', { tabId, method, params, sessionId, ...step }, timeoutMs)) as Record<string, unknown> ?? {}
    } catch (error) {
      // The extension paused the tab before its userInput event reached this session.
      if (error instanceof HostError && error.code === 'not-allowed' && /using this tab/.test(error.message)) {
        state.paused.add(tabId)
        throw new Refusal(pausedText(tabId))
      }
      throw error
    }
  }
}

function pausedText(tabId: number): string {
  return `The person is using tab ${tabId} themselves. Wait until they hand it back with "Let Claude use this tab".`
}

/**
 * Every tab of every connected profile, with Claude's ids and the profile
 * each is in; a profile connected since joins the session. A profile whose
 * helper does not answer now is left out.
 */
export async function listTabs($: EngineInterface, state: BrowserState): Promise<HostTab[]> {
  return (await listProfiles($, state)).flatMap(listed => listed.tabs)
}

/** listTabs by profile: each connected profile that answered, the default first, with its tabs. */
export async function listProfiles($: EngineInterface, state: BrowserState, selected?: Profile): Promise<{ profile: Profile; tabs: HostTab[] }[]> {
  const found = await discoverProfiles($)
  for (const profile of found) rememberProfile(state, profile)
  const held = selected ?? state.profile
  const listed = held ? [held, ...found.filter(profile => profile.instanceId !== held.instanceId)] : found
  const lists = await Promise.all(listed.map(profile => {
    const tabs = chromeTabs($, state, profile)
    // The default profile's failure is Claude's to hear (Chrome may have closed); another's leaves it out.
    return profile.instanceId === held?.instanceId ? tabs : tabs.catch(() => undefined)
  }))
  // Ids given in a fixed order, the default profile first, so its tabs keep Chrome's own.
  return listed.flatMap((profile, i) => (lists[i] ? [{ profile: state.profiles.get(profile.instanceId) ?? profile, tabs: withIds(state, profile, lists[i]!) }] : []))
}

/** One profile's tabs, as its extension lists them, with Claude's ids. */
export async function profileTabs($: EngineInterface, state: BrowserState, profile: Profile): Promise<HostTab[]> {
  return withIds(state, profile, await chromeTabs($, state, profile))
}

async function chromeTabs($: EngineInterface, state: BrowserState, profile: Profile): Promise<HostTab[]> {
  const listed = await callOn($, state, profile, 'tabs.list', {}) as { tabs?: HostTab[] } | undefined
  return (listed?.tabs ?? []).filter(tab => typeof tab.tabId === 'number')
}

function withIds(state: BrowserState, profile: Profile, tabs: HostTab[]): HostTab[] {
  return tabs.map(tab => ({ ...tab, tabId: tabIdFor(state, profile.instanceId, tab.tabId), profile: profile.instanceId }))
}

/** The tab behind Claude's id as its profile lists it now; undefined once it is gone. An id not seen yet is looked for in every profile. */
export async function findTab($: EngineInterface, state: BrowserState, tabId: number): Promise<HostTab | undefined> {
  const ref = tabRef(state, tabId)
  const profile = ref && state.profiles.get(ref.instanceId)
  const tabs = profile ? await profileTabs($, state, profile) : await listTabs($, state)
  return tabs.find(tab => tab.tabId === tabId)
}

/** Whether this session opened the tab or the person handed it over, as against a tab of the person's own. */
export function isClaudes(state: BrowserState, tab: HostTab): boolean {
  return state.opened.has(tab.tabId) || tab.handedOver === true
}

/** The profile a listed tab is in, else the session's default. */
export function profileOf(state: BrowserState, tab: HostTab): Profile | undefined {
  return (tab.profile !== undefined ? state.profiles.get(tab.profile) : undefined) ?? state.profile
}

/**
 * The tab, once Claude may use it and, in Careful mode, its site is allowed.
 * Any tab of the profile will do unless the person is using it; a tab of the
 * person's own must be a web page, and in Careful mode its site asks them
 * once, naming the tab. A tab they handed over brings its site with it.
 */
export async function usableTab($: EngineInterface, state: BrowserState, tabId: unknown): Promise<HostTab> {
  if (typeof tabId !== 'number' || !Number.isInteger(tabId)) throw new Refusal('Give the tabId from browser_tabs or browser_open.')
  if (state.isStopped) throw new Refusal(STOPPED_TEXT)
  const tab = await findTab($, state, tabId)
  if (!tab) {
    state.opened.delete(tabId)
    const ref = tabRef(state, tabId)
    const profile = (ref && state.profiles.get(ref.instanceId)) ?? state.profile
    throw new Refusal(`There is no tab ${tabId}${profile ? ` in ${profileName(profile)}` : ''} any more. Call browser_tabs.`)
  }
  if (state.paused.has(tabId)) throw new Refusal(pausedText(tabId))
  refuseDashboard(tab.url)
  if (!isClaudes(state, tab)) {
    if (!tab.url || !siteOf(tab.url)) throw new Refusal(`Tab ${tabId} is not a web page (http or https), so Claude cannot use it.`)
    await allowSiteOnce($, state, tab.url, tab, profileOf(state, tab))
    return tab
  }
  const site = tab.url ? siteOf(tab.url) : undefined
  if (site && tab.handedOver && !state.sites.has(site.site)) state.sites.set(site.site, true)
  else if (site) await allowSiteOnce($, state, tab.url!, undefined, profileOf(state, tab))
  return tab
}

/**
 * allowSite, one question per site at a time: steps running alongside on a
 * site not answered yet wait for the first one's answer instead of asking again.
 */
export async function allowSiteOnce($: EngineInterface, state: BrowserState, url: string, theirs?: HostTab, owner?: Profile): Promise<void> {
  const site = siteOf(url)?.site
  const earlier = site !== undefined ? state.siteAsks.get(site) : undefined
  if (earlier) await earlier
  const asking = allowSite($, state, url, theirs, owner)
  if (site !== undefined && !earlier && !state.sites.has(site)) {
    const settled = asking.then(() => {}, () => {})
    state.siteAsks.set(site, settled)
    void settled.then(() => { if (state.siteAsks.get(site) === settled) state.siteAsks.delete(site) })
  }
  return asking
}

export const STOPPED_TEXT = "The person stopped Afar's Chrome control. Do not use the browser again until they ask."
export const DASHBOARD_TEXT = "That page is Afar's dashboard, which is for the person at this computer alone. Claude cannot open or use it."

/** Afar's dashboard (127.0.0.1 at its port) is the person's: no browser step reaches it, whatever the site answers. */
function refuseDashboard(url: string | undefined): void {
  if (url && isLocalPort(url, dashboardPort())) throw new Refusal(DASHBOARD_TEXT)
}

export const ALLOW_SESSION = 'Allow for this session'

/** A profile's Careful mode as its extension says, read once and again when the person changes it (events.ts). */
export async function carefulOf($: EngineInterface, state: BrowserState, profile: Profile | undefined = state.profile): Promise<CarefulView> {
  if (!profile) throw new Refusal('No Chrome profile is chosen for this session. Call browser_tabs or browser_choose_profile first.')
  let careful = state.carefuls.get(profile.instanceId)
  if (!careful) {
    const got = await callOn($, state, profile, 'careful.get', {}) as Partial<CarefulView> | undefined
    careful = { on: got?.on === true, sites: got?.sites ?? [], actions: got?.actions ?? [] }
    state.carefuls.set(profile.instanceId, careful)
  }
  return careful
}

/**
 * Passes when Careful mode is off in the profile (Claude decides), or when the
 * person allowed the URL's site: always in that profile, or in this session.
 * Otherwise the first visit to a site asks them once, on the computer or a
 * paired phone, naming their tab when it is one of theirs Claude wants to use;
 * "Always allow" is kept in the profile.
 */
export async function allowSite($: EngineInterface, state: BrowserState, url: string, theirs?: HostTab, owner: Profile | undefined = state.profile): Promise<void> {
  refuseDashboard(url)
  const found = siteOf(url)
  if (!found) throw new Refusal('Only http and https pages can be opened.')
  const careful = await carefulOf($, state, owner)
  if (!careful.on || careful.sites.includes(found.site)) return
  const answered = state.sites.get(found.site)
  if (answered === true) return
  if (answered === false) throw new Refusal(`The person did not allow ${found.site} in this session. Ask them before trying it again.`)
  const always = `Always allow ${found.site}`
  const question = theirs
    ? `Claude wants to use your tab ${tabTitle(theirs)}on ${found.host}. Allow ${found.site}?`
    : `Claude wants to open ${found.host} in ${profileName(owner!)}. Allow ${found.site}?`
  let answer: string
  try {
    answer = await askAnywhere($, question, { options: [ALLOW_SESSION, always, 'Not now'], header: 'Site', phone: 'answer' })
  } catch {
    throw new Refusal(`The person was not there to allow ${found.site}, so Claude did not ${theirs ? 'use their tab' : 'open it'}.`)
  }
  const isAllowed = answer === ALLOW_SESSION || answer === always
  state.sites.set(found.site, isAllowed)
  if (answer === always) {
    await remember($, owner!, { site: found.site }).catch(() => {})
    careful.sites.push(found.site)
  }
  if (!isAllowed) throw new Refusal(`The person did not allow ${found.site} in this session.`)
}

const TITLE_CHARS = 60

/** A tab's title as a question quotes it, then a space: one line, cut at 60 characters; nothing for an untitled tab. */
function tabTitle(tab: HostTab): string {
  const title = (tab.title ?? '').split(/[\r\n]/, 1)[0]!.replace(/\s+/g, ' ').trim()
  if (!title) return ''
  return `“${title.length > TITLE_CHARS ? title.slice(0, TITLE_CHARS - 1).trimEnd() + '…' : title}” `
}

/**
 * The turn's end: Claude's tabs stay open, in every profile, with their
 * reads; only the tabs it attached to are let go, so Chrome's debugging bar
 * shows while Claude acts.
 */
export async function endBrowserTurn($: EngineInterface, state: BrowserState): Promise<void> {
  if (!state.isUsed) return
  state.isUsed = false
  await detachAll($, state)
}

/**
 * The session's end, or /afar chrome stop: in each profile the extension
 * detaches every tab, closes the tabs Claude opened except those it keeps,
 * releases the handed-over ones and leaves the person's own tabs as they were.
 */
export async function endBrowserSession($: EngineInterface, state: BrowserState, sessionId?: string): Promise<void> {
  const ending = sessionId ?? await $.session.id()
  await Promise.all([...state.profiles.values()].map(profile => {
    const keep = [...state.kept].flatMap(tabId => {
      const ref = tabRef(state, tabId)
      return ref?.instanceId === profile.instanceId ? [ref.chromeTabId] : []
    })
    return callHost($, profile, 'session.end', { sessionId: ending, keep }).catch(() => {})
  }))
  state.opened.clear()
  state.snapshots.clear()
  state.paused.clear()
  state.attached.clear()
  state.isUsed = false
}

/** Stop: no more browser steps this turn, and every tab Claude touched, in any profile, is detached at once. */
export async function stopBrowser($: EngineInterface, state: BrowserState): Promise<number> {
  state.isStopped = true
  return detachAll($, state)
}

/** Lets go of every tab Claude attached to; how many there were. */
async function detachAll($: EngineInterface, state: BrowserState): Promise<number> {
  const tabs = [...state.attached]
  state.attached.clear()
  await Promise.all(tabs.map(async tabId => {
    const ref = tabRef(state, tabId)
    const profile = ref && state.profiles.get(ref.instanceId)
    if (profile) await callHost($, profile, 'cdp.detach', { tabId: ref.chromeTabId }).catch(() => {})
  }))
  return tabs.length
}
