import type { EngineInterface } from 'claude-code'
import type { PairedPhone } from '../types'
import { DIRECT_OFF_KEY, directState, directUnavailable, isDirectOff } from './bridge/direct'
import { isLoopbackRelay, isPrivateHttpRelay, relayBase, wireBase } from './bridge/http'
import { relayLoad, type LoadLevel, type RelayLoad } from './bridge/load'
import { relayKey } from './bridge/relay-key'
import { relayInfo } from './own-relay/check'
import { sendsOnSocket, socketState } from './bridge/socket'
import { loadConfig, PUBLIC, savedRelay } from './config'
import { HERE_KEY } from './own-relay/home'
import { pathsText, pathsView } from './own-relay/paths'
import { OWN_RELAY_HINT, PLAIN_HTTP_LINE } from './ui/pair-pane'

// `/afar status` and `/afar relay`: which relay and phone app this computer uses, and why.

/**
 * Where the relay address came from, so the person can tell the shared relay
 * from their own; `home` is their own on this computer (own-relay/home.ts).
 */
export type RelayKind = 'shared' | 'own' | 'home' | 'env' | 'development'

/** `homeBase`: where the relay on this computer answers, once it was set up. */
export function relayKind(relayUrl: string, fromEnv: boolean, isSaved = false, homeBase?: string): RelayKind {
  const base = relayUrl.replace(/\/+$/, '')
  if (base === PUBLIC.relayUrl) return 'shared'
  if (fromEnv) return 'env'
  if (isSaved && base === homeBase?.replace(/\/+$/, '')) return 'home'
  return isSaved ? 'own' : 'development'
}

const KIND_TEXT: Record<RelayKind, string> = {
  shared: "Afar's shared relay, experimental, for a quick try",
  own: 'your own relay',
  home: 'your own relay on this computer, published with Tailscale Funnel',
  env: 'your own relay, set by AFAR_RELAY_URL',
  development: 'a local development relay',
}

/** What still goes when live updates pause: nothing a person waits on. */
const STILL_GOES = "session states, decisions, answers and the phone's own messages still go"

const LOAD_TEXT: Record<LoadLevel, string> = {
  ok: 'fine today.',
  busy: `busy, past 80% of today's allowance. If it fills, live updates (Claude's text as it works) on open phones pause; ${STILL_GOES}. ` +
    'Resets at 00:00 UTC.',
  full: `full today. Live updates (Claude's text as it works) on open phones are paused; ${STILL_GOES}. Resets at 00:00 UTC.`,
}

/** The relay on this computer keeps no daily allowance (core/README.md, "Home relay"). */
const HOME_LOAD = 'no daily limit. Phones reach it while this computer is on and Tailscale runs.'

/** What the relay and its load lines take: `unfollowed` is a relay AFAR_RELAY_URL names that is not in use. */
type RelayInput = { relayUrl: string; kind: RelayKind; load: LoadLevel; unfollowed?: string | undefined; keyStatus?: string }

/** The relay, where it came from and how full its day is, in one line each; and a named relay the phones did not move to. */
function relayLines(input: RelayInput): string[] {
  return [`Relay: ${input.relayUrl} (${KIND_TEXT[input.kind]})` + (input.keyStatus ? ` · ${input.keyStatus}` : ''),
    ...(isPrivateHttpRelay(relayBase(input.relayUrl)) ? [PLAIN_HTTP_LINE] : []),
    `Load: ${input.kind === 'home' ? HOME_LOAD : LOAD_TEXT[input.load]}`,
    ...(input.unfollowed ? [`AFAR_RELAY_URL names ${input.unfollowed}, but the phones were not moved there, so Afar does not use it. ` +
      `To move them there: /afar relay use ${input.unfollowed}`] : [])]
}

/** The direct link as `/afar status` tells it: off, or on with each connected phone's way (docs/direct-link.md). */
export type DirectView = { isOff: boolean; links: Readonly<Record<string, string>>; unavailable?: string }

function directLine(direct: DirectView, phones: readonly PairedPhone[]): string {
  if (direct.isOff) return 'Direct: off, so everything goes through the relay. /afar direct on turns it back on.'
  if (direct.unavailable) return `Direct: not possible here, so everything goes through the relay: ${direct.unavailable}.`
  const open = phones.filter(phone => phone.isConnected)
  if (!open.length) return 'Direct: on. Phones link straight to this computer when they open Afar and the network allows.'
  const ways = open.map(phone => `${phone.label} ${direct.links[phone.deviceId] ? 'direct' : 'via relay'}`)
  return `Direct: on. ${ways.join(', ')} now.`
}

/** How phones' messages reach this computer: at once (the helper's socket, a relay of this computer), or by polls and why. */
export type DeliveryView = { way: 'socket' } | { way: 'here' } | { way: 'poll'; why?: string }

function deliveryLine(delivery: DeliveryView): string {
  if (delivery.way === 'here') return "Delivery: instant. The relay runs on this computer, so Afar waits on it for phones' messages."
  if (delivery.way === 'socket') return "Delivery: instant. Afar's helper holds a WebSocket to the relay."
  return 'Delivery: Afar checks the relay every 3 s while a phone is open, every 15 s while a session works and every minute ' +
    `otherwise${delivery.why ? ', since ' + delivery.why : ''}.`
}

export function routeText(input: {
  relayUrl: string
  appOrigin: string
  kind: RelayKind
  keyStatus?: string
  load?: LoadLevel
  unfollowed?: string | undefined
  phones: readonly PairedPhone[]
  direct?: DirectView
  delivery?: DeliveryView
}): string {
  const open = input.phones.filter(phone => phone.isConnected).map(phone => phone.label)
  const phones = input.phones.length === 0
    ? 'No phone paired yet. Type /afar to pair one.'
    : `${input.phones.length} paired, ${open.length ? `${open.join(', ')} connected now` : 'none connected now'}.`
  return [
    ...relayLines({ ...input, load: input.load ?? 'ok' }),
    `Phone app: ${input.appOrigin}`,
    'Link: end-to-end encrypted. A phone links straight to this computer when the network allows (both ends reach out, ' +
      'no VPN or open port), otherwise through the relay, which also keeps messages for a closed phone.',
    directLine(input.direct ?? { isOff: false, links: {} }, input.phones),
    ...(input.delivery ? [deliveryLine(input.delivery)] : []),
    `Phones: ${phones}`,
    ...(input.kind === 'shared' ? [OWN_RELAY_HINT] : []),
  ].join('\n')
}

/** What `/afar relay` answers at once, before its question. */
export function relayText(input: RelayInput): string {
  return [
    ...relayLines(input),
    input.kind === 'env'
      ? 'Remove AFAR_RELAY_URL to choose a relay here.'
      : 'Choose in the question below. Your phones follow by themselves; no new scan.',
  ].join('\n')
}

/** The relay as this computer uses it now; `day` is what the relay last said of its day. */
export async function currentRelay($: EngineInterface) {
  const [config, named, saved, home] = await Promise.all([
    loadConfig($), $.env.get('AFAR_RELAY_URL').catch(() => undefined), savedRelay($),
    $.store.get(HERE_KEY).catch(() => undefined) as Promise<{ base?: unknown } | undefined>,
  ])
  const day = await relayLoad($, config.relayUrl).catch(() => undefined)
  // Set by AFAR_RELAY_URL only while it is the relay in use: one the phones were not moved to is named apart.
  const isEnv = named !== undefined && named !== '' && relayBase(config.relayUrl) === relayBase(named)
  const unfollowed = named && !isEnv ? relayBase(named) : ''
  const kind = relayKind(config.relayUrl, isEnv, Boolean(saved), typeof home?.base === 'string' ? home.base : undefined)
  const own = kind === 'own' || kind === 'home' || kind === 'env'
  const hasKey = own ? Boolean(await relayKey($, relayBase(config.relayUrl), false)) : undefined
  return { ...config, kind, load: day?.level ?? 'ok', day, hasKey, ...(unfollowed && { unfollowed }) }
}

/**
 * What the relay_status tool answers Claude: the relay, its day and this
 * computer's share of it, whether live updates pause, and what to offer.
 */
export function relayStatusText(input: RelayInput & { day?: RelayLoad | undefined; phoneCount: number }): string {
  const levels = input.kind === 'shared' && input.day?.relay && input.day.share
    ? [`The shared relay's day: ${input.day.relay}. This computer's share of it: ${input.day.share}.`] : []
  const next = input.kind === 'shared'
    ? 'The shared relay is the quick start: everyone shares its free day, and each computer has a share of it. ' +
      "A relay of the person's own has a whole day to itself, free: offer relay_setup, which asks them before it changes anything " +
      '(on this computer with no server through Tailscale Funnel, which relay_setup_here sets up at once; their own free ' +
      'Cloudflare account; a server with Docker; or an address they already have).'
    : input.kind === 'env' ? 'Set by AFAR_RELAY_URL; relay_setup cannot change it while that is set.' : 'To change it: relay_setup.'
  return [
    ...relayLines(input),
    ...levels,
    `Live updates to open phones: ${input.day?.shed ? 'paused now' : 'going'}.`,
    `Phones paired: ${input.phoneCount}.`,
    next,
  ].join('\n')
}

/** Whether direct links are off here, and which phones hold one now. */
export async function directView($: EngineInterface, relayUrl: string): Promise<DirectView> {
  const [isOff, state, unavailable] = await Promise.all([isDirectOff($), directState($, relayBase(relayUrl)).catch(() => undefined),
    directUnavailable($).catch(() => undefined)])
  return { isOff, links: state?.links ?? {}, ...(unavailable && { unavailable }) }
}

/** Whether phones' messages reach this computer at once now, and if not, why. */
export async function deliveryView($: EngineInterface, relayUrl: string): Promise<DeliveryView> {
  const base = relayBase(relayUrl)
  if (isLoopbackRelay(await wireBase($, base).catch(() => base))) return { way: 'here' }
  const socket = await socketState($, base).catch(() => undefined)
  if (sendsOnSocket(socket)) return { way: 'socket' }
  if (socket) return { way: 'poll', why: 'its helper is connecting to the relay' }
  const unavailable = await directUnavailable($).catch(() => undefined)
  return { way: 'poll', ...(unavailable && { why: unavailable }) }
}

export async function routeStatus($: EngineInterface, phones: readonly PairedPhone[]): Promise<string> {
  const relay = await currentRelay($)
  const [direct, delivery, paths, info] = await Promise.all([directView($, relay.relayUrl), deliveryView($, relay.relayUrl),
    pathsView($, relay.relayUrl, phones).catch(() => []), relay.hasKey === undefined ? undefined :
      wireBase($, relayBase(relay.relayUrl)).then(base => relayInfo($, base, 3000)).catch(() => undefined)])
  const keyStatus = relay.hasKey === undefined ? undefined : relay.hasKey
    ? 'access key set' + (info?.keyRequired === false ? ' here, optional on relay' : '')
    : info?.keyRequired === true ? 'access key required, none kept here' : info?.keyRequired === false ? 'no access key' : 'no access key kept here'
  const text = routeText({ ...relay, phones, direct, delivery, ...(keyStatus && { keyStatus }) })
  // Each path, its health and who uses it now (own-relay/paths.ts), once this computer has more than one.
  return paths.length ? `${text}
${pathsText(paths)}` : text
}

/** `/afar direct on|off`: this computer's switch for direct links; off, phones are told no and the open links close. */
export async function directCommand($: EngineInterface, word: string): Promise<string> {
  if (word === 'off') {
    await $.store.set(DIRECT_OFF_KEY, true)
    return 'Direct links are off: phones reach this computer through the relay only. Open links close within a few seconds. ' +
      '/afar direct on turns them back on.'
  }
  if (word === 'on') {
    await $.store.delete(DIRECT_OFF_KEY)
    return 'Direct links are on: a phone links straight to this computer the next time it opens Afar, when the network allows.'
  }
  return 'Type /afar direct on or /afar direct off. /afar status says how each phone is linked now.'
}
