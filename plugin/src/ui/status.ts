import type { PairedPhone } from '../../types'

/** The Chrome profile this session uses (src/browser), shown after the phones; one session per process. */
let chrome: string | undefined
/** The Claude Code profile this session runs under, when not the default (src/accounts); shown first. */
let account: string | undefined
/** "relay busy" or "relay full" while the relay's day is near its end or over (bridge/load.ts). */
let relay: string | undefined

/**
 * Sets or clears the Chrome part of the status line, saying so once the
 * profile's helper stops answering; the caller draws the line again.
 */
export function setChromeStatus(name: string | undefined, isConnected = true): void {
  chrome = name === undefined || isConnected ? name : `${name} (not connected)`
}

/** Sets or clears the relay part of the status line, from the relay's day; the caller draws the line again. */
export function setRelayStatus(level: 'ok' | 'busy' | 'full'): void {
  relay = level === 'ok' ? undefined : `relay ${level}`
}

/** Sets or clears the account part of the status line; the caller draws the line again. */
export function setAccountStatus(label: string | undefined): void {
  account = label
}

/**
 * The status line under the prompt: the account when it is not the default
 * ("afar · Personal"), whether a phone has Afar open now ("iPhone
 * connected"), the relay while its day is busy or full ("relay busy"), then
 * the Chrome profile in use ("Chrome: Work", or "Chrome: Work (not
 * connected)"); quiet when there is none of these.
 */
export function statusText(phones: readonly PairedPhone[], isNamed = false): string | undefined {
  const parts = [account, phoneText(phones), relay, chrome && `Chrome: ${chrome}`].filter((part): part is string => !!part)
  return parts.length ? named(parts.join(' · '), isNamed) : undefined
}

/** The status line of a session kept off the phones. */
export function hiddenText(isNamed = false): string {
  return named([account, 'hidden here', chrome && `Chrome: ${chrome}`].filter(Boolean).join(' · '), isNamed)
}

function phoneText(phones: readonly PairedPhone[]): string | undefined {
  if (phones.length === 0) return undefined
  const open = phones.filter(p => p.isConnected).length
  if (phones.length === 1) return `${shortName(phones[0]!.label)} ${open ? 'connected' : 'not connected'}`
  return open ? `${open} of ${phones.length} devices connected` : `${phones.length} devices, none connected`
}

/** Where the engine already draws the plugin's name before its status line, the text leaves it out. */
function named(text: string, isNamed: boolean): string {
  return isNamed ? text : 'afar · ' + text
}

/** "iPhone" from "iPhone · Safari", as the computer's other notes name a phone. */
function shortName(label: string): string {
  return label.split(' · ')[0]?.trim() || 'phone'
}
