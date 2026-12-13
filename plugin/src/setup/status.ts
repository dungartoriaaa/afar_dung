import type { EngineInterface } from 'claude-code'
import type { PairedPhone } from '../../types'
import type { LoadLevel } from '../bridge/load'
import { surveyProfiles } from '../browser/discovery'
import { linkProblem } from '../browser/health'
import { choiceLabels } from '../browser/profile'
import { keepView } from '../launch/keep-reachable'
import { isHidden, refreshPhones } from '../mirror/index'
import { currentRelay, directView, routeText, type DirectView, type RelayKind } from '../route'

// afar_status: what Afar has set up on this computer and what is left, each
// missing step with the tool that does it, for Claude to read and tell the
// person. It reads what `/afar status`, the Devices tab and `/afar chrome
// status` read, and changes nothing.

export type SetupFacts = {
  relay: { relayUrl: string; appOrigin: string; kind: RelayKind; load: LoadLevel }
  phones: readonly PairedPhone[]
  /** Direct links: off here, or which phones hold one now. */
  direct?: DirectView
  keep: { isOn: boolean; isRunning: boolean }
  /** Profiles by the names Chrome shows; `problem` when none answers: the likely cause and its fix. */
  chrome: { connected: string[]; away: string[]; problem?: string }
  /** This session is kept off the phones (`/afar hide`). */
  isHidden: boolean
}

/** Everything afar_status reports, read now. */
export async function setupFacts($: EngineInterface): Promise<SetupFacts> {
  const [relay, phones, keep, seen, hidden] = await Promise.all([
    currentRelay($),
    refreshPhones($),
    keepView($),
    surveyProfiles($).catch(() => []),
    isHidden($).catch(() => false),
  ])
  const connected = seen.filter(entry => entry.isConnected).map(entry => entry.profile)
  const away = seen.filter(entry => !entry.isConnected).map(entry => entry.profile)
  const problem = connected.length ? undefined : await linkProblem($, seen).catch(() => undefined)
  const direct = await directView($, relay.relayUrl).catch(() => undefined)
  return {
    relay: { relayUrl: relay.relayUrl, appOrigin: relay.appOrigin, kind: relay.kind, load: relay.load },
    phones,
    ...(direct && { direct }),
    keep: { isOn: keep.isOn, isRunning: keep.isRunning },
    chrome: { connected: choiceLabels(connected), away: choiceLabels(away), ...(problem && { problem }) },
    isHidden: hidden,
  }
}

/** The report: `/afar status`'s lines, keep-on, Chrome, then what is not set up yet with its next step. */
export function setupReport(facts: SetupFacts): string {
  const lines = [routeText({ ...facts.relay, phones: facts.phones, ...(facts.direct && { direct: facts.direct }) }),
    keepLine(facts.keep), ...chromeLines(facts.chrome)]
  if (facts.isHidden) lines.push('This session is hidden from the phones; the person types /afar show to bring it back.')
  const left = nextSteps(facts)
  lines.push(left.length ? ['Not set up yet:', ...left.map(step => `- ${step}`)].join('\n') : 'Everything Afar needs is set up.')
  return lines.join('\n')
}

function keepLine(keep: SetupFacts['keep']): string {
  if (!keep.isOn) return 'Keep reachable: off. Phones reach this computer only while a Claude Code session is open.'
  return keep.isRunning
    ? 'Keep reachable: on. The background Claude Code is running, so phones reach this computer with every session closed.'
    : 'Keep reachable: on, but the background Claude Code is not running right now.'
}

function chromeLines(chrome: SetupFacts['chrome']): string[] {
  const lines = [chrome.connected.length
    ? `Chrome: connected (${chrome.connected.join(', ')}).`
    : `Chrome: not connected.${chrome.problem ? ' ' + chrome.problem : ''}`]
  if (chrome.away.length) lines.push(`Chrome profiles not connected now: ${chrome.away.join(', ')}.`)
  return lines
}

/** What is missing, in the order a person sets Afar up, each with the tool that does it and the person's part. */
function nextSteps(facts: SetupFacts): string[] {
  const steps: string[] = []
  if (!facts.phones.length) {
    steps.push('No phone is paired. Call afar_pair_phone to show the QR code; the person scans it with their phone and types ' +
      'the 6-digit code it shows into the Afar pane.')
  }
  if (!facts.chrome.connected.length) {
    steps.push('Chrome is not connected (only needed for Claude to use Chrome on this computer). Call browser_connect when the ' +
      "person's request needs Chrome: it sets the helper up with no question; then they add the Afar Browser Link extension in " +
      'the Chrome profile Claude should use. If it was connected before, they may only need to open Chrome.')
  }
  if (!facts.keep.isOn) {
    steps.push('Keep reachable is off (only needed to reach this computer with every Claude Code session closed). Call ' +
      'afar_keep_on when the person wants that; it asks them first.')
  }
  return steps
}
