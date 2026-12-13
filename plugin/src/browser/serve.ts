import type { EngineInterface } from 'claude-code'
import { nodeOf } from './act'
import { HostError } from './client'
import { serveCdp, serveConsole, serveEval, serveNetwork } from './devtools'
import { devtoolsStatus, noteDevtools, readDevtools } from './devtools-switch'
import { settleHeld } from './held'
import type { Profile } from './discovery'
import { watchEvents } from './events'
import { viewLink } from './health'
import {
  allowSiteOnce, call, callOn, carefulOf, ensureProfile, findTab, holdProfile, isClaudes, listProfiles, namedProfile, OlderExtension, profileOf,
  Refusal, sender, STOPPED_TEXT, usableTab, useNamedProfile, useProfile, type HostTab,
} from './link'
import { choiceLabels, chooseProfile, described, picked, profileName, type Choice } from './profile'
import { olderText } from './refresh'
import { tabIdFor, tabRef, touchTab } from './routing'
import { PNG_MAX_CHARS, saveScreenshot } from './screenshot'
import { isSecretField, SECRET_TEXT, SecretField } from './secret-fields'
import { siteOf } from './sites'
import { buildSnapshot, findLines, refName, type AXNode } from './snapshot'
import { forgetTab, type BrowserState } from './state'
import { mainLoader, serveAct, serveBatch, serveFill, serveUpload, targetOf } from './steps'
import type { ToolName } from './tools'
import { noteSubject, noteTypingChecked } from '../views/browser'
import { recordShot } from '../views/shots'

// What each browser tool does. Every answer is text; a refusal is an error
// result whose words tell Claude what to do instead.

type Input = Record<string, unknown>
export type Reply = { result: string } | { deny: string }

/** The page text expression, one of the extension's fixed ones (extension/src/expressions.ts), by exact string. */
export const PAGE_TEXT = 'document.body ? document.body.innerText : ""'
export const TEXT_MAX_CHARS = 20_000

/** Answers one call of a browser tool. */
export async function serveTool($: EngineInterface, state: BrowserState, name: ToolName, input: Input): Promise<Reply> {
  let note: string | undefined
  try {
    if (name === 'browser_choose_profile') {
      const wanted = profileWanted(input)
      const named = wanted !== undefined ? await namedProfile($, state, wanted) : undefined
      note = named?.note
      const choice = named ? picked(named.profile) : await chooseProfile($)
      return { result: withPickNote(await choose($, state, input, choice), note) }
    }
    // A check that changes nothing: it needs no profile and works after Stop.
    if (name === 'browser_status') return { result: await serveStatus($, state) }
    if (state.isStopped) throw new Refusal(STOPPED_TEXT)
    // A profile the person named is theirs to use; otherwise the default, picked with no question when there is none.
    const wanted = NAMES_PROFILE.has(name) ? profileWanted(input) : undefined
    const selected = wanted !== undefined ? await useNamedProfile($, state, wanted) : await ensureProfile($, state)
    note = selected.note
    const tabId = note && !NAMES_PROFILE.has(name) && typeof input.tabId === 'number' ? input.tabId : undefined
    const ownerBefore = tabId === undefined ? undefined : tabRef(state, tabId)?.instanceId
    let result: string
    try {
      watchEvents($, state)
      result = await runTool($, state, name, input, selected.profile)
    } finally {
      // A tab can be discovered by the call itself. Its owner can differ from the auto-picked default.
      if (tabId !== undefined && (ownerBefore ?? tabRef(state, tabId)?.instanceId) !== selected.profile.instanceId) note = undefined
    }
    return { result: withPickNote(result, note) }
  } catch (error) {
    return { deny: withPickNote(await refusalText($, state, error), note) }
  }
}

async function refusalText($: EngineInterface, state: BrowserState, error: unknown): Promise<string> {
  // Said once Chrome's side caught up as far as Afar can take it, so a reload loads the files Afar wrote.
  if (error instanceof OlderExtension) return olderText($, state)
  if (error instanceof Refusal || error instanceof SecretField) return error.message
  if (error instanceof HostError && error.code === 'too-large') {
    return "That step was too large for Chrome's link (over 1 MiB). Send less at a time, such as shorter text."
  }
  if (error instanceof HostError) return `Chrome refused (${error.code}): ${error.message}`
  return error instanceof Error ? error.message : 'The browser step failed.'
}

/** The tools besides browser_choose_profile that take the profile the person named. */
const NAMES_PROFILE: ReadonlySet<ToolName> = new Set(['browser_tabs', 'browser_open'])

/** The profile name a call carries, trimmed; undefined when it names none. */
function profileWanted(input: Input): string | undefined {
  return typeof input.profile === 'string' && input.profile.trim() ? input.profile.trim() : undefined
}

/** Which profile the call picked and how to switch, after its own answer. */
function withPickNote(text: string, note: string | undefined): string {
  return note ? `${text}\n${note}` : text
}

/** The profile the person named, else the best connected one (profile.ts); never asks. */
async function choose($: EngineInterface, state: BrowserState, input: Input, choice: Choice): Promise<string> {
  if (!choice.profile) throw new Refusal(choice.text)
  if (state.profile?.instanceId !== choice.profile.instanceId) await holdProfile($, state, choice.profile)
  noteSubject(input.tool_use_id, profileName(choice.profile))
  watchEvents($, state)
  return choice.text
}

/** Runs one tool on the held profile; each is a function of its own, as the engine follows `$` only into those. */
function runTool($: EngineInterface, state: BrowserState, name: Exclude<ToolName, 'browser_choose_profile' | 'browser_status'>, input: Input,
  profile: Profile): Promise<string> {
  switch (name) {
    case 'browser_tabs': return serveTabs($, state, profile)
    case 'browser_open': return serveOpen($, state, input, profile)
    case 'browser_navigate': return serveNavigate($, state, input)
    case 'browser_read': return serveRead($, state, input)
    case 'browser_find': return serveFind(state, input)
    case 'browser_act': return serveAct($, state, input)
    case 'browser_fill': return serveFill($, state, input)
    case 'browser_upload': return serveUpload($, state, input)
    case 'browser_batch': return serveBatch($, state, input)
    case 'browser_text': return serveText($, state, input)
    case 'browser_screenshot': return serveScreenshot($, state, input)
    case 'browser_keep_tab': return serveKeepTab(state, input)
    case 'browser_close_tab': return serveCloseTab($, state, input)
    case 'browser_focus_tab': return serveFocusTab($, state, input)
    case 'browser_console': return serveConsole($, state, input)
    case 'browser_network': return serveNetwork($, state, input)
    case 'browser_eval': return withHeld($, state, input, 'browser_eval')
    case 'browser_cdp': return withHeld($, state, input, 'browser_cdp')
  }
}

/**
 * A DevTools step, then what the page sent in the window after it, asked
 * about as after a press. A step that failed still has its held requests
 * answered, so none waits on a question nobody sees.
 */
async function withHeld($: EngineInterface, state: BrowserState, input: Input, name: 'browser_eval' | 'browser_cdp'): Promise<string> {
  const tabId = typeof input.tabId === 'number' ? input.tabId : undefined
  const what = name === 'browser_eval' ? 'ran a script on the page' : `sent ${typeof input.method === 'string' ? input.method : 'a DevTools command'}`
  let text: string
  try {
    // Called by name: the engine follows `$` only into functions it can see.
    text = name === 'browser_eval' ? await serveEval($, state, input) : await serveCdp($, state, input)
  } catch (error) {
    if (tabId !== undefined && state.profile) await settleHeld($, state, tabId, { what }).catch(() => '')
    throw error
  }
  const after = tabId !== undefined ? await settleHeld($, state, tabId, { what }) : ''
  return [text, after].filter(Boolean).join(' ')
}

/** What browser_status answers: the session's profile and its helper now, the other profiles, and what to fix when none answers. */
async function serveStatus($: EngineInterface, state: BrowserState): Promise<string> {
  const view = await viewLink($, state)
  const held = state.profile
  const lines: string[] = []
  if (held && view.session) {
    const version = view.session.profile.extensionVersion
    lines.push(view.session.isConnected
      ? `This session uses Chrome profile ${described(held)}: connected, its helper answered just now${version ? `. Afar Browser Link ${version}` : ''}.`
      : `This session uses Chrome profile ${described(held)}: not connected, its helper does not answer now.`)
    const isFull = view.session.isConnected ? await readDevtools($, view.session.profile) : undefined
    noteDevtools($, state, isFull)
    if (isFull !== undefined) lines.push(devtoolsStatus(isFull))
  } else {
    lines.push('This session has not picked a Chrome profile yet; the first step picks one with no question (the default kept on this ' +
      'computer, else the one the person used most recently) and says which.')
  }
  const connected = view.others.filter(seen => seen.isConnected).map(seen => seen.profile)
  const away = view.others.filter(seen => !seen.isConnected).map(seen => seen.profile)
  if (connected.length) lines.push(`${held ? 'Other connected profiles' : 'Connected profiles'}: ${choiceLabels(connected).join(', ')}.`)
  if (away.length) lines.push(`Not connected: ${choiceLabels(away).join(', ')}.`)
  // The fix names /afar chrome connect for the person; browser_connect runs the same with no question.
  if (view.problem) lines.push(`No Chrome profile is connected. ${view.problem} Where the fix is /afar chrome connect, call browser_connect ` +
    'yourself; then tell the person in a short message what you did and what is left for them.')
  else if (view.session && !view.session.isConnected) lines.push('Tell the person it is not connected, or call browser_choose_profile to go on in another connected profile.')
  if (state.isStopped) lines.push(STOPPED_TEXT)
  return lines.join('\n')
}

/** Said under the tab list: Claude may use any web tab, and how the person stays in charge. */
const TABS_NOTE = "Claude can use any web tab here, the person's own included (for example a page they are already signed in to), " +
  'in any profile listed, by its tab id. Only in a profile where the person turned on Careful mode does the first use of a site ' +
  "ask them. Close only Claude's own tabs, unless the person asks; never move theirs."

/** The most tabs Claude keeps open in one profile: opening another closes its least recently used one. */
export const TABS_MAX = 20

/** Every connected profile's tabs, under the profile's name. */
async function serveTabs($: EngineInterface, state: BrowserState, selected: Profile): Promise<string> {
  const listed = await listProfiles($, state, selected)
  const tabs = listed.flatMap(entry => entry.tabs)
  const live = new Set(tabs.map(tab => tab.tabId))
  for (const tabId of state.opened) if (!live.has(tabId)) state.opened.delete(tabId)
  const labels = choiceLabels(listed.map(entry => entry.profile))
  const lines: string[] = []
  listed.forEach(({ profile, tabs: own }, i) => {
    const isDefault = profile.instanceId === selected.instanceId
    lines.push(`Chrome profile ${labels[i]}${isDefault ? ' (default for browser_open)' : ''}:${own.length ? '' : ' no tabs'}`)
    for (const tab of own) lines.push(`- tab ${tab.tabId} [${marks(state, tab)}] ${JSON.stringify(tab.title ?? '')}${tab.url ? ' ' + tab.url : ''}`)
  })
  if (!tabs.length) return [...lines, 'No tabs are open: open one with browser_open.'].join('\n')
  lines.push(TABS_NOTE)
  return lines.join('\n')
}

/** A new tab in Claude's group of the profile named, else of the default; past the cap the least recently used of Claude's tabs there closes. */
async function serveOpen($: EngineInterface, state: BrowserState, input: Input, profile: Profile): Promise<string> {
  const url = text(input.url, 'url')
  await allowSiteOnce($, state, url, undefined, profile)
  const sessionId = await $.session.id()
  const background = input.background !== false
  const opened = await callOn($, state, profile, 'tabs.open', { url, session: { id: sessionId, title: await sessionTitle($) }, background }) as { tabId?: unknown }
  if (typeof opened?.tabId !== 'number') throw new Error('Chrome did not say which tab it opened.')
  const tabId = tabIdFor(state, profile.instanceId, opened.tabId)
  state.opened.add(tabId)
  touchTab(state, tabId)
  const closed = await closeOverCap($, state, profile)
  const shown = background ? '' : ', in front'
  return [`Opened ${url} in tab ${tabId}, in Claude's tab group in ${profileName(profile)}${shown}. Use browser_read to see the page.`, closed]
    .filter(Boolean).join(' ')
}

/** Closes Claude's least recently used tabs of the profile past TABS_MAX (kept tabs and those the person is using stay); what it closed. */
async function closeOverCap($: EngineInterface, state: BrowserState, profile: Profile): Promise<string> {
  const own = [...state.opened].filter(tabId => tabRef(state, tabId)?.instanceId === profile.instanceId)
  const over = own.length - TABS_MAX
  if (over <= 0) return ''
  const oldest = own.filter(tabId => !state.kept.has(tabId) && !state.paused.has(tabId))
    .sort((a, b) => (state.used.get(a) ?? 0) - (state.used.get(b) ?? 0)).slice(0, over)
  const closed: number[] = []
  for (const tabId of oldest) {
    try {
      await call($, state, 'tabs.close', { tabId })
      closed.push(tabId)
    } catch { /* Gone already, or the person took it: it no longer counts. */ }
    forgetTab(state, tabId)
  }
  useProfile(state, profile)
  if (!closed.length) return ''
  return `Closed Claude's least recently used ${closed.length === 1 ? `tab ${closed[0]}` : `tabs ${closed.join(', ')}`} in ` +
    `${profileName(profile)} to stay within ${TABS_MAX} Claude tabs per profile.`
}

async function serveNavigate($: EngineInterface, state: BrowserState, input: Input): Promise<string> {
  const url = text(input.url, 'url')
  const tab = await usableTab($, state, input.tabId)
  await allowSiteOnce($, state, url, undefined, profileOf(state, tab))
  state.snapshots.delete(tab.tabId)
  await call($, state, 'tabs.navigate', { tabId: tab.tabId, url, sessionId: await $.session.id() })
  return `Tab ${tab.tabId} is on ${url}. Refs from earlier reads of it no longer work; call browser_read.`
}

async function serveRead($: EngineInterface, state: BrowserState, input: Input): Promise<string> {
  const tab = await usableTab($, state, input.tabId)
  const send = sender($, state, tab.tabId)
  const loaderId = await mainLoader(send)
  const tree = await send('Accessibility.getFullAXTree', {}) as { nodes?: AXNode[] }
  const snapshot = buildSnapshot(tree.nodes ?? [])
  state.snapshots.set(tab.tabId, { loaderId, lines: snapshot.lines, refs: snapshot.refs })
  const head = `Tab ${tab.tabId}: ${JSON.stringify(tab.title ?? '')} ${tab.url ?? ''}`
  const tail = snapshot.isCut ? ['(The page goes on; this read was cut. Use browser_find to search it, or browser_text.)'] : []
  return [head, ...snapshot.lines, ...tail].join('\n')
}

async function serveFind(state: BrowserState, input: Input): Promise<string> {
  const tabId = input.tabId
  const query = text(input.query, 'query')
  const snapshot = typeof tabId === 'number' ? state.snapshots.get(tabId) : undefined
  if (!snapshot) throw new Refusal(`Call browser_read on tab ${String(tabId)} first.`)
  const found = findLines(snapshot.lines, query)
  return found.length ? found.join('\n') : `Nothing in the last read of tab ${String(tabId)} matches "${query}".`
}

/**
 * In Careful mode, a typing step's field, checked at tool.call, before Claude
 * Code asks to allow the step: one that takes a password, a code or a card is
 * refused there, so its text never reaches a permission prompt or a phone,
 * and one that passed is noted, so the phone's prompt may show the text. It
 * asks nothing: a tab or site not in use yet, or a ref that no longer holds,
 * leaves the check to the step itself, and the prompt shows no text. By
 * default nothing is checked, so the step costs no round trip here, and a
 * prompt shows no text.
 */
export async function checkTypingFirst($: EngineInterface, state: BrowserState, input: Input): Promise<Reply | undefined> {
  if (input.action !== 'type' || typeof input.text !== 'string' || !input.text.trim() || state.isStopped || !state.profile) return undefined
  try {
    // The profile's switch as this session keeps it: no round trip by default.
    const ref = typeof input.tabId === 'number' ? tabRef(state, input.tabId) : undefined
    if (!(await carefulOf($, state, (ref && state.profiles.get(ref.instanceId)) ?? state.profile)).on) return undefined
    const tab = typeof input.tabId === 'number' ? await findTab($, state, input.tabId) : undefined
    const site = tab?.url ? siteOf(tab.url) : undefined
    if (!tab || !site || state.paused.has(tab.tabId)) return undefined
    // Only where the site needs no question now (allowed), so no question is bypassed.
    const careful = await carefulOf($, state, profileOf(state, tab))
    if (state.sites.get(site.site) !== true && !careful.sites.includes(site.site)) return undefined
    const send = sender($, state, tab.tabId)
    const target = await targetOf(state, tab.tabId, input, send)
    if (!target) return undefined
    if (await isSecretField(send, await nodeOf(send, target))) {
      const lines = state.snapshots.get(tab.tabId)?.lines
      if (typeof input.ref === 'string' && lines) noteSubject(input.tool_use_id, refName(lines, input.ref.trim()))
      return { deny: SECRET_TEXT }
    }
    noteTypingChecked(input)
  } catch { /* The step itself says what is wrong, once allowed. */ }
  return undefined
}

async function serveText($: EngineInterface, state: BrowserState, input: Input): Promise<string> {
  const tab = await usableTab($, state, input.tabId)
  const answer = await sender($, state, tab.tabId)('Runtime.evaluate', { expression: PAGE_TEXT, returnByValue: true })
  const value = (answer.result as { value?: unknown } | undefined)?.value
  const body = typeof value === 'string' ? value : ''
  if (body.length <= TEXT_MAX_CHARS) return body || '(The page has no text.)'
  return body.slice(0, TEXT_MAX_CHARS) + `\n(Cut at ${TEXT_MAX_CHARS} of ${body.length} characters.)`
}

async function serveScreenshot($: EngineInterface, state: BrowserState, input: Input): Promise<string> {
  const tab = await usableTab($, state, input.tabId)
  const send = sender($, state, tab.tabId)
  let shot = await send('Page.captureScreenshot', { format: 'png' })
  let extension: 'png' | 'jpg' = 'png'
  // A very large screen makes a PNG past what one file write takes: a JPEG of it fits.
  if (typeof shot.data === 'string' && shot.data.length > PNG_MAX_CHARS) {
    shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 })
    extension = 'jpg'
  }
  if (typeof shot.data !== 'string' || !shot.data) throw new Error('Chrome sent no image.')
  const path = await saveScreenshot($, shot.data, extension)
  if (!path) throw new Error('Afar could not save the screenshot on this computer.')
  // Kept for the phone, which shows it under this step's row (views/shots.ts).
  if (typeof input.tool_use_id === 'string') {
    recordShot(await $.session.id(), input.tool_use_id, path, { mediaType: extension === 'png' ? 'image/png' : 'image/jpeg', data: shot.data })
  }
  return `Screenshot of tab ${tab.tabId} saved to ${path}. Open it with the Read tool to see it.`
}

async function serveKeepTab(state: BrowserState, input: Input): Promise<string> {
  const tabId = input.tabId
  if (typeof tabId !== 'number' || !state.opened.has(tabId)) {
    throw new Refusal("Only a tab Claude opened in this session can be kept; the person's own tabs stay open anyway.")
  }
  state.kept.add(tabId)
  return `Tab ${tabId} stays open after this session ends.`
}

/** Any tab, in any profile, unless the person is using it right now; the skill keeps the person's own for when they ask. */
async function serveCloseTab($: EngineInterface, state: BrowserState, input: Input): Promise<string> {
  const tab = await existingTab($, state, input.tabId)
  // Read before closing: Chrome's tabClosed event can arrive before tabs.close answers, and it forgets the tab.
  const wasClaudes = state.opened.has(tab.tabId)
  await call($, state, 'tabs.close', { tabId: tab.tabId })
  forgetTab(state, tab.tabId)
  return `Closed ${wasClaudes ? '' : "the person's "}tab ${tab.tabId}${tab.title ? ` (${JSON.stringify(tab.title)})` : ''}.`
}

/** The tab and its window in front, so the person sees it. */
async function serveFocusTab($: EngineInterface, state: BrowserState, input: Input): Promise<string> {
  const tab = await existingTab($, state, input.tabId)
  await call($, state, 'tabs.focus', { tabId: tab.tabId })
  return `Tab ${tab.tabId} is in front in its window${tab.profile && state.profiles.get(tab.profile) ? ` in ${profileName(state.profiles.get(tab.profile)!)}` : ''}.`
}

/** A tab that is there and that the person is not using: closing and focusing need no site. */
async function existingTab($: EngineInterface, state: BrowserState, tabId: unknown): Promise<HostTab> {
  if (typeof tabId !== 'number' || !Number.isInteger(tabId)) throw new Refusal('Give the tabId from browser_tabs or browser_open.')
  const tab = await findTab($, state, tabId)
  if (!tab) {
    forgetTab(state, tabId)
    throw new Refusal(`There is no tab ${tabId} any more. Call browser_tabs.`)
  }
  if (state.paused.has(tabId)) throw new Refusal(`The person is using tab ${tabId} themselves. Leave it to them.`)
  return tab
}

function marks(state: BrowserState, tab: HostTab): string {
  const marks = [whose(state, tab)]
  if (tab.active) marks.push('active')
  if (!tab.url && !isClaudes(state, tab)) marks.push('not a web page')
  if (state.kept.has(tab.tabId)) marks.push('kept')
  if (state.paused.has(tab.tabId)) marks.push('paused: the person is using it')
  return marks.join(', ')
}

function whose(state: BrowserState, tab: HostTab): string {
  if (state.opened.has(tab.tabId)) return "in Claude's group"
  if (tab.handedOver) return 'handed over'
  return tab.inGroup ? "another Claude session's" : "the person's"
}

function text(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new Refusal(`Give ${field}.`)
  return value.trim()
}

/** The tab group's name after "Claude ·": the project folder's name. */
async function sessionTitle($: EngineInterface): Promise<string> {
  const cwd = await $.session.cwd().catch(() => '')
  return cwd.split(/[\\/]/).filter(Boolean).at(-1) ?? ''
}
