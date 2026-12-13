import type { EngineInterface } from 'claude-code'

import { identityLine, identityRows, type IdentityRow } from '../own-relay/net-accounts'
import { publicBase } from '../own-relay/net'
import { relayBase } from '../bridge/http'
import { directState } from '../bridge/direct'
import { socketState } from '../bridge/socket'
import { accountRows } from '../accounts/actions'
import { bundledCopy, coreTarget, machineOf, matchesPin, MAX_HELPER_BYTES } from '../browser/core-download'
import { CORE_RELEASE, type CorePin } from '../browser/core-release'
import { helperPath, namedHelper } from '../browser/folders'
import { namedHelperState } from '../browser/helper-trust'
import { fetchCompat } from '../compat/http'
import { MIN_ENGINE, isAtLeast } from '../engine'
import { createIdentity } from '../identity/index'
import { lastUpdate, updateWaits, type Updated } from '../own-relay/upgrade'
import { remoteControlLine, remoteControlState, SETTING, TURN_OFF_ACTION, type RemoteControlState } from '../privacy/remote-control'
import { isSshWithoutTmux, SSH_WARNING } from '../privacy/ssh'
import type { PairedPhone } from '../../types'
import type { PushDevice } from '../push/subscriptions'
import { deliveryView, routeStatus } from '../route'
import { ago, seen } from '../ui/time'
import { resyncs, type Resyncs } from '../mirror/resyncs'
import { setupFacts, type SetupFacts } from './status'
import { BUILD_ID, installedBuild } from '../build'
import { registry, type Member } from '../mirror/registry'
import { lastStart, type LastStart } from '../launch/last-start'
import { versionCheck } from '../update/index'

// `/afar doctor` and afar_doctor: every part Afar depends on, one line each,
// fine or what is wrong with the exact fix. It reads what afar_status reads,
// pings the relay once, and changes nothing. The report holds no secret: no
// key, token, room or pairing link.

/** `ok` fine, `fix` wrong and how to fix it, `note` not set up and only needed for what it names (its `fix` is a plain hint). */
export type Level = 'ok' | 'fix' | 'note'
export type Check = { name: string; level: Level; text: string; fix?: string }

/** What the relay answered to one `GET /v1/info`, and how far this computer's clock is from its `Date` header. */
type Ping = { isUp: boolean; skewMs?: number }

/** A clock this far off the relay's is worth a line: pushes and pairing carry times. */
const SKEW_MS = 120_000
const PING_MS = 5_000

/** The checks, in the order a person sets Afar up. `isQuick` skips the relay ping and hashing the helper (`/afar status`). */
export async function doctorChecks($: EngineInterface, options: { isQuick?: boolean; pin?: CorePin; now?: number; withSignIn?: boolean } = {}):
  Promise<Check[]> {
  const now = options.now ?? Date.now()
  const pin = options.pin ?? CORE_RELEASE
  const facts = await setupFacts($)
  const [version, ping, helper, delivery, devices, accounts, remote, isSsh, updated, isWaiting, identities] = await Promise.all([
    $.session.version().then(v => v.version).catch(() => undefined),
    options.isQuick ? Promise.resolve(undefined) : pingRelay($, facts.relay.relayUrl, now),
    helperCheck($, facts, pin, options.isQuick ?? false),
    deliveryView($, facts.relay.relayUrl).catch(() => undefined),
    createIdentity($).devices().then(list => list as PushDevice[]).catch(() => [] as PushDevice[]),
    accountRows($).catch(() => []),
    remoteControlState($).catch(() => 'unknown' as const),
    isSshWithoutTmux($).catch(() => false),
    lastUpdate($).catch(() => undefined),
    updateWaits($, now).catch(() => false),
    options.isQuick ? Promise.resolve([]) : identityRows($).catch(() => []),
  ])
  const [resynced, installed, members, started, release] = await Promise.all([resyncs($).catch(() => undefined),
    installedBuild($).catch(() => undefined), registry($).read().catch(() => [] as Member[]), lastStart($),
    versionCheck($).catch(() => undefined)])
  return [
    engineCheck(version),
    { name: 'Afar', level: 'ok', text: facts.isHidden
      ? 'loaded in this session, which is hidden from the phones. /afar show brings it back.' : 'loaded in this session.' },
    ...(release ? [release] : []),
    relayCheck(facts, ping),
    ...(isWaiting ? [WAITING_CHECK] : updated ? [updateCheck(updated)] : []),
    ...(ping?.skewMs !== undefined ? [clockCheck(ping.skewMs)] : []),
    helper,
    deliveryCheck(delivery),
    directCheck(facts),
    phonesCheck(facts, now),
    ...(facts.phones.length ? [pushCheck(facts, devices)] : []),
    keepCheck(facts.keep),
    chromeCheck(facts.chrome),
    accountsCheck(accounts),
    remoteCheck(remote),
    ...(installed ? [codeCheck(installed, members)] : []),
    ...(started ? [startCheck(started, now)] : []),
    ...(resynced ? [resyncCheck(resynced, now)] : []),
    ...(identities.length ? [identitiesCheck(identities, options.withSignIn === true, now)] : []),
    ...(isSsh ? [{ name: 'SSH', level: 'fix' as const, text: 'this session runs outside tmux or screen.', fix: SSH_WARNING }] : []),
  ]
}

/**
 * The Tailscale identities publishing the relay here (own-relay/net-accounts.ts):
 * a fix while one waits on the person. Its one-time sign-in page shows only
 * when the person typed /afar doctor, never in Claude's afar_doctor.
 */
export function identitiesCheck(rows: readonly IdentityRow[], withSignIn: boolean, now: number): Check {
  const waiting = rows.filter(row => !publicBase(row.status))
  const lines = rows.map(row => identityLine(row, withSignIn, now)).join('\n')
  return { name: 'Tailscale', level: waiting.length ? 'fix' : 'ok', text: `${rows.length - waiting.length} of ${rows.length} publish the relay:\n${lines}` }
}

export const RELOAD_FIX = 'Type /reload-plugins in each of them, or start it again. Until then it keeps its older Afar, ' +
  'and a session on the newer code takes over reading the phones.'

/**
 * Sessions on older Afar code than the plugin folder holds (build.ts): this
 * one, and those whose registry row names another build or none (an Afar from
 * before builds were named).
 */
export function codeCheck(installed: string, members: readonly Member[], own: string = BUILD_ID): Check {
  const old = members.filter(m => m.build !== installed)
  const isOwnOld = own !== installed
  if (!old.length && !isOwnOld) return { name: 'Code', level: 'ok', text: 'every session runs the Afar code in the plugin folder.' }
  const names = old.map(m => '"' + (m.summary.title?.trim() || m.summary.sessionId.slice(0, 8)) + '"')
  const listed = names.slice(0, 5).join(', ') + (names.length > 5 ? ', ...' : '')
  const count = old.length === 1 ? '1 session' : old.length + ' sessions'
  const who = isOwnOld && old.length ? 'this session and ' + count + ' (' + listed + ') run'
    : isOwnOld ? 'this session runs' : count + ' (' + listed + ') ' + (old.length === 1 ? 'runs' : 'run')
  return { name: 'Code', level: 'fix', text: who + ' older Afar code than the plugin folder holds.', fix: RELOAD_FIX }
}

const STEP_WORDS: Record<LastStart['step'], string> = {
  checks: 'checking the ask', folder: 'checking the folder', trust: 'trusting the folder', start: 'starting it',
  detach: 'detaching it from this session', link: 'linking to the new session', opened: 'opened',
}

/** The last new session a device asked for (launch/last-start.ts): the way, the step reached and what stopped it. */
export function startCheck(last: LastStart, now: number): Check {
  const way = last.route === 'desktop' ? 'in Claude Desktop' : 'with the Claude Code CLI'
  if (last.reason === undefined) return { name: 'New session', level: 'ok', text: 'the last one a device asked for opened ' + way + ', ' + ago(last.at, now) + '.' }
  const detail = last.detail ? ' (' + last.detail + ')' : ''
  return { name: 'New session', level: 'note',
    text: 'the last one a device asked for, ' + ago(last.at, now) + ', stopped at ' + STEP_WORDS[last.step] + ' ' + way + ': ' + last.reason + detail + '.',
    fix: 'The device was told why; send it again once that is fixed.' }
}

/** How often a phone found a thread out of step with this computer and read it again by itself. */
export function resyncCheck(held: Resyncs, now: number): Check {
  const times = held.count === 1 ? 'once' : held.count + ' times'
  return { name: 'Sync', level: 'note', text: `a phone found a thread out of step and read it again ${times}, last ${ago(held.lastAt, now)}.`,
    fix: 'Nothing to do; if it keeps happening, the link to the phones drops messages.' }
}

/** The report: a first line that counts what needs fixing, then one line per check; only a fix is labelled one. */
export function doctorReport(checks: readonly Check[]): string {
  const wrong = checks.filter(check => check.level === 'fix').length
  const head = wrong === 0 ? 'Afar doctor: nothing to fix.' : `Afar doctor: ${wrong} ${wrong === 1 ? 'thing' : 'things'} to fix.`
  const mark: Record<Level, string> = { ok: '[ok] ', fix: '[fix]', note: '[--] ' }
  const hint = (check: Check) => (check.fix ? (check.level === 'fix' ? ` Fix: ${check.fix}` : ` ${check.fix}`) : '')
  return [head, ...checks.map(check => `${mark[check.level]} ${check.name}: ${check.text}${hint(check)}`)].join('\n')
}

/** The line `/afar status` ends with when something needs fixing. */
export function doctorHint(checks: readonly Check[]): string | undefined {
  const wrong = checks.filter(check => check.level === 'fix').map(check => check.name)
  return wrong.length ? `Needs a look: ${wrong.join(', ')}. Type /afar doctor for each problem and its fix.` : undefined
}

/** `/afar status`: its short lines, then one line pointing to /afar doctor when something needs fixing (no relay ping). */
export async function statusWithHint($: EngineInterface, phones: readonly PairedPhone[]): Promise<string> {
  const [status, checks] = await Promise.all([routeStatus($, phones), doctorChecks($, { isQuick: true }).catch(() => [])])
  const hint = doctorHint(checks)
  return hint ? `${status}
${hint}` : status
}

function engineCheck(version: string | undefined): Check {
  if (!version) return { name: 'Claude Code', level: 'fix', text: 'could not say its version.', fix: 'run claude update.' }
  return isAtLeast(version, MIN_ENGINE)
    ? { name: 'Claude Code', level: 'ok', text: `${version}, supported (${MIN_ENGINE} or newer).` }
    : { name: 'Claude Code', level: 'fix', text: `${version} is older than ${MIN_ENGINE}, which Afar needs.`, fix: 'run claude update.' }
}

/** One `GET /v1/info`: whether an Afar relay answers, and the clock difference its `Date` header shows. */
async function pingRelay($: EngineInterface, relayUrl: string, now: number): Promise<Ping> {
  try {
    const response = await fetchCompat($, relayBase(relayUrl) + '/v1/info', { timeoutMs: PING_MS, redirect: 'manual' })
    const date = Date.parse(response.headers.date ?? '')
    const isUp = response.ok && (JSON.parse(response.text) as { afar?: unknown }).afar === 1
    return { isUp, ...(Number.isFinite(date) && { skewMs: now - date }) }
  } catch {
    return { isUp: false }
  }
}

function relayCheck(facts: SetupFacts, ping: Ping | undefined): Check {
  const where = facts.relay.relayUrl
  if (ping && !ping.isUp) {
    return { name: 'Relay', level: 'fix', text: `${where} did not answer as an Afar relay.`,
      fix: "check this computer's internet connection" + (facts.relay.kind === 'shared' ? '' : ' and that your relay is running') +
        ', then type /afar doctor again. /afar relay picks another relay.' }
  }
  const answered = ping ? 'answers' : 'in use'
  if (facts.relay.kind === 'home') return { name: 'Relay', level: 'ok', text: `${where} (on this computer) ${answered}, no daily limit.` }
  if (facts.relay.load === 'ok') return { name: 'Relay', level: 'ok', text: `${where} ${answered}; its day is fine.` }
  return { name: 'Relay', level: 'fix', text: `${where} ${answered}, but its day is ${facts.relay.load === 'full' ? 'full' : 'past 80%'}; ` +
    'live text on open phones pauses when it fills.', fix: 'it resets at 00:00 UTC, or /afar relay sets up your own relay with a whole day to itself.' }
}

function clockCheck(skewMs: number): Check {
  const seconds = Math.round(Math.abs(skewMs) / 1000)
  if (Math.abs(skewMs) < SKEW_MS) return { name: 'Clock', level: 'ok', text: `within ${seconds} s of the relay's.` }
  return { name: 'Clock', level: 'fix', text: `${Math.round(seconds / 60)} min ${skewMs > 0 ? 'ahead of' : 'behind'} the relay's, ` +
    'which can make notifications fail.', fix: 'turn on automatic date and time in the system settings.' }
}

/**
 * What the person turned on that runs in afar-core: Chrome control once a
 * profile was connected, and the relay on this computer. The direct link and
 * instant delivery fall back to the relay without it, so they need nothing.
 */
function helperNeeds(facts: SetupFacts): string[] {
  return [
    ...(facts.chrome.connected.length || facts.chrome.away.length ? ['Chrome control'] : []),
    ...(facts.relay.kind === 'home' ? ['the relay on this computer'] : []),
  ]
}

/** A helper that is not here: a fix only where something turned on needs it, else a quiet note on what it adds. */
function missingHelper(needs: readonly string[], text: string, fix: string): Check {
  if (needs.length) return { name: 'Helper', level: 'fix', text: `${text}, and ${needs.join(' and ')} ${needs.length === 1 ? 'needs' : 'need'} it.`, fix }
  return { name: 'Helper', level: 'note', text: 'afar-core is not on this computer yet. Nothing you turned on needs it: it only adds ' +
    'Chrome control, the direct link, instant delivery and /afar dashboard.' }
}

/** afar-core: named by AFAR_CORE_BIN, or the pinned release in the plugin's data folder (downloaded, or set up from the plugin folder), and whether a hub runs it now. */
async function helperCheck($: EngineInterface, facts: SetupFacts, pin: CorePin, isQuick: boolean): Promise<Check> {
  const base = relayBase(facts.relay.relayUrl)
  const [named, socket, direct] = await Promise.all([namedHelperState($), socketState($, base).catch(() => undefined),
    directState($, base).catch(() => undefined)])
  const running = socket?.live || direct ? ', running now' : ', not running now (it starts when a phone or Chrome needs it)'
  // A path not accepted yet is never run by itself (bridge/socket.ts, hubHelper): phones use the pinned helper or the relay.
  if (named && !named.accepted) {
    return { name: 'Helper', level: 'note', text: `afar-core from AFAR_CORE_BIN (${named.path}) is not accepted on this computer${named.isDeclined ? ': it was declined' : ''}, ` +
      'so Afar does not run it; phones use the pinned helper or the relay meanwhile.',
      fix: 'press Use it in the Afar pane (/afar), or run /afar chrome connect.' }
  }
  // namedHelperState matched these bytes to the saved SHA-256.
  const hash = named?.accepted?.sha256 ? `, accepted with SHA-256 ${named.accepted.sha256.slice(0, 12)}` : ', accepted'
  if (named) return { name: 'Helper', level: 'ok', text: `afar-core from AFAR_CORE_BIN${hash}${running}.` }
  const needs = helperNeeds(facts)
  if (!pin.version) {
    return missingHelper(needs, 'afar-core has no release pinned in this Afar build',
      'set AFAR_CORE_BIN to the full path of an afar-core build, or update Afar.')
  }
  // A pin with no download address is a test build's: its helpers come in the plugin folder.
  if (isQuick) return { name: 'Helper', level: 'ok', text: `afar-core ${pin.version} pinned${pin.baseUrl ? '' : ', bundled with this Afar'}${running}.` }
  const machine = await machineOf($).catch(() => undefined)
  const target = machine && coreTarget(machine.sysname, machine.machine)
  const sha256 = target && pin.sha256[target]
  if (!sha256) return missingHelper(needs, 'afar-core has no build for this computer', 'set AFAR_CORE_BIN to an afar-core built for it.')
  const path = await helperPath($)
  const [isHere, bundle] = await Promise.all([
    path ? matchesPin($, path, sha256.toLowerCase(), MAX_HELPER_BYTES).catch(() => false) : false,
    bundledCopy($, 'afar-core', target, sha256.toLowerCase(), MAX_HELPER_BYTES).catch(() => undefined)])
  const isBundled = bundle?.matches === true
  if (isHere) {
    return { name: 'Helper', level: 'ok', text: `afar-core ${pin.version}${isBundled ? ', bundled with this Afar,' : ''} is here and matches its pinned SHA-256${running}.` }
  }
  if (isBundled) {
    return needs.length
      ? { name: 'Helper', level: 'fix', text: `afar-core ${pin.version} is bundled with this Afar and matches its pinned SHA-256, but is not set up yet.`,
        fix: '/afar chrome connect sets it up and checks it again before it runs.' }
      : { name: 'Helper', level: 'note', text: `afar-core ${pin.version} is bundled with this Afar and matches its pinned SHA-256. ` +
        'Afar sets it up the first time something needs it.' }
  }
  if (!pin.baseUrl) {
    return missingHelper(needs, bundle ? `afar-core in the plugin folder (${bundle.file}) does not match its pinned SHA-256`
      : 'afar-core for this computer is not in the plugin folder', 'install this Afar build again from its zip, or set AFAR_CORE_BIN to the full path of afar-core.')
  }
  return needs.length
    ? { name: 'Helper', level: 'fix', text: `afar-core ${pin.version} is not downloaded yet, or is out of date.`,
      fix: '/afar chrome connect downloads it and checks it before it runs.' }
    : { name: 'Helper', level: 'note', text: `afar-core ${pin.version} is not downloaded yet. Afar fetches it and checks it the first time something needs it.` }
}

/** A newer relay waits for quiet (own-relay/upgrade.ts), and how to have it now. */
const WAITING_CHECK: Check = { name: 'Relay update', level: 'ok', text: 'A newer relay is ready. It updates when sessions are quiet.',
  fix: '/afar relay update updates it now.' }

/** The relay on this computer's last update (own-relay/upgrade.ts): what it says, and the day. */
function updateCheck(updated: Updated): Check {
  return { name: 'Relay update', level: updated.level, text: `${updated.text} (${new Date(updated.at).toISOString().slice(0, 10)})` }
}

/** Remote Control: a fix only where every session connects by itself; Claude Code's default is a note with the way to turn it off. */
function remoteCheck(remote: RemoteControlState): Check {
  const line = remoteControlLine(remote)
  const turnOff = `type /afar and press ${TURN_OFF_ACTION}, or add "${SETTING}": true to your Claude Code settings file.`
  if (remote === 'every') return { name: 'Remote Control', level: line.level, text: line.text, fix: turnOff }
  if (remote === 'allowed') return { name: 'Remote Control', level: line.level, text: line.text, fix: `To keep it off for good, ${turnOff}` }
  return { name: 'Remote Control', level: line.level, text: line.text }
}

function deliveryCheck(delivery: Awaited<ReturnType<typeof deliveryView>> | undefined): Check {
  if (delivery?.way === 'socket') return { name: 'Transport', level: 'ok', text: "WebSocket: the helper holds one open to the relay, so phones' messages arrive at once." }
  if (delivery?.way === 'here') return { name: 'Transport', level: 'ok', text: 'the relay runs on this computer, so messages arrive at once.' }
  return { name: 'Transport', level: 'ok', text: `polling the relay (every 3 s while a phone is open)${delivery?.why ? ', since ' + delivery.why : ''}.` }
}

function directCheck(facts: SetupFacts): Check {
  const direct = facts.direct
  if (!direct) return { name: 'Direct link', level: 'note', text: 'could not be read.' }
  if (direct.isOff) return { name: 'Direct link', level: 'note', text: 'off, so everything goes through the relay.', fix: '/afar direct on turns it back on.' }
  if (direct.unavailable) return { name: 'Direct link', level: 'note', text: `not possible here: ${direct.unavailable}. Everything goes through the relay.` }
  const linked = facts.phones.filter(phone => direct.links[phone.deviceId]).map(phone => phone.label)
  return { name: 'Direct link', level: 'ok', text: linked.length ? `on, ${linked.join(', ')} linked straight to this computer now.` : 'on.' }
}

function phonesCheck(facts: SetupFacts, now: number): Check {
  if (!facts.phones.length) return { name: 'Phones', level: 'fix', text: 'none paired yet.', fix: 'type /afar and scan the QR code with your phone.' }
  const each = facts.phones.map(phone => `${phone.label} (${phone.isConnected ? 'connected now' : seen(phone.lastSeen, now)})`)
  return { name: 'Phones', level: 'ok', text: `${facts.phones.length} paired: ${each.join(', ')}.` }
}

/** Notifications: a phone with no push subscription is never notified. */
function pushCheck(facts: SetupFacts, devices: readonly PushDevice[]): Check {
  const quiet = facts.phones.filter(phone => !devices.find(device => device.deviceId === phone.deviceId)?.subscription)
  if (!quiet.length) return { name: 'Notifications', level: 'ok', text: 'every paired phone has them on.' }
  return { name: 'Notifications', level: 'fix', text: `off on ${quiet.map(phone => phone.label).join(', ')}.`,
    fix: 'on the phone, open Afar and turn notifications on in its settings (on iPhone, in the Home Screen app).' }
}

function keepCheck(keep: SetupFacts['keep']): Check {
  if (!keep.isOn) {
    return { name: 'Keep-on', level: 'note', text: 'off, so phones reach this computer only while a session is open.',
      fix: '/afar keep-on keeps it reachable with every session closed.' }
  }
  return keep.isRunning
    ? { name: 'Keep-on', level: 'ok', text: 'on, and the background Claude Code is running.' }
    : { name: 'Keep-on', level: 'fix', text: 'on, but the background Claude Code is not running.', fix: 'type /afar keep-off, then /afar keep-on.' }
}

function chromeCheck(chrome: SetupFacts['chrome']): Check {
  if (chrome.connected.length) {
    const away = chrome.away.length ? ` Not connected now: ${chrome.away.join(', ')}.` : ''
    return { name: 'Chrome', level: 'ok', text: `connected (${chrome.connected.join(', ')}).${away}` }
  }
  // What stops it matters only for a profile connected before; never set up, the note is all there is to say.
  const problem = chrome.away.length && chrome.problem ? ' ' + chrome.problem : ''
  return { name: 'Chrome', level: 'note', text: `not connected, only needed for Claude to use Chrome here.${problem}` }
}

function accountsCheck(rows: readonly { label: string; isCurrent: boolean }[]): Check {
  if (rows.length < 2) return { name: 'Accounts', level: 'ok', text: 'one Claude Code account. /afar account add <name> adds another.' }
  return { name: 'Accounts', level: 'ok', text: `${rows.length}: ${rows.map(row => row.isCurrent ? `${row.label} (this session)` : row.label).join(', ')}.` }
}
