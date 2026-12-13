import type { EngineInterface } from 'claude-code'
import type { PairView } from '../../types'
import { setUpChrome } from '../browser/commands'
import { isInDesktopOnWindows } from '../browser/register-host'
import { TOOL_PREFIX } from '../browser/tools'
import { KEEP_ASK, keepView, notHere } from '../launch/keep-reachable'
import { askAnywhere } from '../mirror/asks'
import { deniedByRules } from '../tool-rules'
import { FAILURES } from '../ui/pair-pane'
import { doctorChecks, doctorReport } from './doctor'
import { setupFacts, setupReport } from './status'
import type { SetupToolName } from './tools'

// What each setup tool does. Every answer is text; a refusal is an error
// result whose words tell Claude what to tell the person instead. The
// questions are answered in Claude Code's own dialog on this computer alone,
// as the commands' are. Phones can display these questions. Chrome setup
// checks a newly named helper locally and otherwise reports the installation.

export type Reply = { result: string } | { deny: string }

/** What the Pair tab shows: the pairing's step, or the question it asks first (own-relay/first.ts) and whether its setup is under way. */
export type PairingShown = PairView | { step: 'choose-relay'; isSettingUp: boolean }

/**
 * What the Afar pane does for the tools, as the `/afar` command does it: the
 * hook in register.tsx binds each to the session (the engine refuses `$`
 * handed to a function it cannot see, such as one held in an object).
 */
export type SetupPane = {
  /** The pane open on Pair with a code made, unless one shows already or the question comes first: the step it reached. */
  openPairing(): Promise<PairingShown>
  /** Writes the login item and starts the host, the Devices row showing the outcome. */
  keepOn(): Promise<{ isOn: boolean; text: string }>
  /** Removes them, the Devices row showing the outcome. */
  keepOff(): Promise<{ isOff: boolean; text: string }>
  /** `/afar dashboard`: "opened", or one line saying why not; never the page's link. */
  dashboard(): Promise<string>
}

export type SetupDeps = {
  /** Someone can answer on this computer: the terminal REPL or Claude Desktop (browser/index.ts, canAsk). */
  isPersonHere: boolean
  pane: SetupPane
}

export const NOBODY_HERE = 'Nobody can answer on this computer in this session (claude -p, or an app driving Claude Code through the SDK)'

/** Each tool that needs the person: why, and the command they type instead in an interactive session. */
const NEEDS_PERSON: Record<Exclude<SetupToolName, 'afar_status' | 'afar_doctor'>, { why: string; command: string }> = {
  afar_pair_phone: { why: 'pairing needs the person there to scan a QR code with their phone', command: '/afar' },
  afar_keep_on: { why: 'turning this on asks the person first', command: '/afar keep-on' },
  afar_keep_off: { why: 'turning this off asks the person first', command: '/afar keep-off' },
  browser_connect: { why: 'the person then adds the extension in Chrome themselves', command: '/afar chrome connect' },
  afar_dashboard: { why: 'the dashboard opens in a browser for the person at this computer', command: '/afar dashboard' },
}

export const TURN_ON = 'Turn on'
export const TURN_OFF = 'Turn off'
export const NOT_NOW = 'Not now'

export const KEEP_ON_QUESTION = KEEP_ASK + ' Turn it on?'
export const KEEP_OFF_QUESTION = 'Afar will remove the background Claude Code it starts at login, so your phone reaches this ' +
  'computer only while a Claude Code session is open. Turn it off?'
const BY_TASK = 'In Claude Desktop it registered through a one-time scheduled task that removes itself.'

/** Said once a phone is paired and keep-on is off: nobody should find out from a phone that shows no computer. */
const OFFER_KEEP = ' The phone reaches this computer only while a Claude Code session is open here. Offer to keep it reachable ' +
  'with every session closed, and call afar_keep_on if they say yes.'

/** Said after keep-on is on: Afar keeps nobody's computer awake. */
const STAY_AWAKE = ' Tell the person to keep the computer awake and plugged in: Afar does not stop sleep, and a sleeping ' +
  'computer cannot be reached.'
const AFTER_CONNECT = 'Tell the person in a short message what Afar set up. Claude cannot add the extension: give them the steps ' +
  'above. Once they have, call browser_status (or afar_status) to check the link.'

/** Answers one call of a setup tool. */
export async function serveSetupTool($: EngineInterface, name: SetupToolName, deps: SetupDeps): Promise<Reply> {
  try {
    // Served ahead of Claude Code's permission dialog (setup/index.ts): its deny and ask rules still hold.
    const refused = await deniedByRules($, { tool: TOOL_PREFIX + name }, deps.isPersonHere)
    if (refused) return refused
    if (name === 'afar_status') return { result: setupReport(await setupFacts($)) }
    if (name === 'afar_doctor') return { result: doctorReport(await doctorChecks($)) }
    if (!deps.isPersonHere) {
      const { why, command } = NEEDS_PERSON[name]
      return { deny: `${NOBODY_HERE}, and ${why}. Ask them to type ${command} in Claude Code in a terminal or in Claude Desktop.` }
    }
    return await runTool($, name, deps.pane)
  } catch {
    return { deny: `Afar could not finish ${name}, so nothing more changed. The person can type /afar status to check.` }
  }
}

/** Runs one tool that needs the person; each is a function of its own, as the engine follows `$` only into those. */
function runTool($: EngineInterface, name: Exclude<SetupToolName, 'afar_status' | 'afar_doctor'>, pane: SetupPane): Promise<Reply> {
  switch (name) {
    case 'afar_pair_phone': return pairPhone($, pane)
    case 'afar_keep_on': return turnKeepOn($, pane)
    case 'afar_keep_off': return turnKeepOff($, pane)
    case 'browser_connect': return connectChrome($)
    case 'afar_dashboard': return openDashboardTool(pane)
  }
}

/** Claude reads only whether it opened: the link carries a one-time token for the browser alone. */
async function openDashboardTool(pane: SetupPane): Promise<Reply> {
  const said = await pane.dashboard()
  return said === 'opened' ? { result: 'opened' } : { deny: said }
}

/** Said after the QR shows: the person's part, never the link in the QR or the code the phone shows. */
const SCAN_STEPS = " Claude cannot pair a phone by itself: ask the person to scan the QR code with their phone's camera " +
  '(or open the Afar app on the phone and tap Scan code), then type the 6-digit code the phone shows into the pane (where ' +
  'the pane has no field, /afar code followed by the digits). Do not ask them to tell you the code.'

/**
 * Before the first QR the pane asks how the phone reaches this computer: the
 * choice is the person's, so Claude is told the ways and that the QR follows.
 */
function relayFirst(isSettingUp: boolean): Reply {
  const now = isSettingUp
    ? 'The person chose in the Afar pane how their phone reaches this computer, and Afar is setting that up there; the pane ' +
      'shows each step.'
    : "The Afar pane on this computer first asks how the phone should reach this computer: the quick start on Afar's " +
      'shared relay (recommended, one press), the relay on this computer with Tailscale Funnel, their own free Cloudflare ' +
      "relay, Docker on this computer when it has Docker, or their own server's https address. The choice is theirs: do not " +
      'choose for them. If they ask, the quick start works now and they can switch later with no new scan.'
  return { result: now + ' The QR code shows in the pane once the relay is ready.' + SCAN_STEPS +
    ' Call afar_status afterwards to check the phone is paired.' }
}

/** The pane on Pair; what Claude reads names the step, never the link in the QR or the code the phone shows. */
async function pairPhone($: EngineInterface, pane: SetupPane): Promise<Reply> {
  const view = await pane.openPairing()
  if (view.step === 'choose-relay') return relayFirst(view.isSettingUp)
  if (view.step === 'failed') return { deny: `Afar could not show a pairing code: ${FAILURES[view.reason]}` }
  if (view.step === 'code') {
    return { result: `A phone (${view.phone}) has scanned the QR code. Ask the person to type the 6-digit code it shows into the ` +
      'Afar pane on this computer (where the pane has no field, /afar code followed by the digits). Do not ask them to tell you the code.' }
  }
  if (view.step === 'done') {
    const isKept = (await keepView($)).isOn
    return { result: `${view.phone} is paired with this computer.` + (isKept ? '' : OFFER_KEEP) }
  }
  const shown = view.step === 'scan'
    ? `The Afar pane on this computer shows a QR code for pairing, good for about ${minutesLeft(view.expiresAt)}.`
    : 'The Afar pane on this computer is open on its Pair tab and is still making the QR code.'
  return { result: shown + SCAN_STEPS + ' A new code is one press of New code in the pane. Call afar_status afterwards to check ' +
    'the phone is paired.' }
}

function minutesLeft(expiresAt: number): string {
  const minutes = Math.max(1, Math.round((expiresAt - Date.now()) / 60_000))
  return minutes === 1 ? '1 minute' : `${minutes} minutes`
}

/** `/afar keep-on`'s question, asked in Claude Code's dialog on this computer; nothing is written before the yes. */
async function turnKeepOn($: EngineInterface, pane: SetupPane): Promise<Reply> {
  if ((await keepView($)).isOn) return { result: 'This computer already stays reachable from the phones with every Claude Code session closed.' }
  const refused = await notHere($)
  if (refused) return { deny: refused }
  if (await askHere($, KEEP_ON_QUESTION, TURN_ON) !== TURN_ON) return { deny: 'The person did not turn it on, so nothing changed.' }
  const done = await pane.keepOn()
  return done.isOn ? { result: done.text + STAY_AWAKE } : { deny: done.text }
}

async function turnKeepOff($: EngineInterface, pane: SetupPane): Promise<Reply> {
  const now = await keepView($)
  // A host still running without the setting (one a failed keep-off left) is still taken down.
  if (!now.isOn && !now.isRunning) return { result: 'This computer is not kept reachable now, so there is nothing to turn off.' }
  if (await askHere($, KEEP_OFF_QUESTION, TURN_OFF) !== TURN_OFF) return { deny: 'The person kept it on, so nothing changed.' }
  const done = await pane.keepOff()
  return done.isOff ? { result: done.text } : { deny: done.text }
}

/**
 * `/afar chrome connect` as a tool, with no question: Claude calls it because
 * the person's request needs Chrome, as typing the command is their yes. The
 * install keeps its own safety (the pinned SHA-256, a helper AFAR_CORE_BIN
 * names only from a path the person accepted); the result says what was done
 * and ends with what only the person can do.
 */
async function connectChrome($: EngineInterface): Promise<Reply> {
  const done = await setUpChrome($)
  if ('problem' in done) return { deny: done.problem }
  const byTask = await isInDesktopOnWindows($) ? [BY_TASK] : []
  return { result: [done.text, ...byTask, AFTER_CONNECT].join('\n') }
}

/**
 * The person's answer on this computer, which the phones only show (mirror/asks.ts); undefined when dismissed.
 * Not now comes first, so a program that picks the first option changes nothing.
 */
async function askHere($: EngineInterface, question: string, yes: string): Promise<string | undefined> {
  return askAnywhere($, question, { options: [NOT_NOW, yes], header: 'Afar', phone: 'show' }).catch(() => undefined)
}
