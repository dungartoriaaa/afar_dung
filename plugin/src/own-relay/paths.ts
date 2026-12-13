import type { EngineInterface } from 'claude-code'

import type { DeviceRecord, Identity } from '../contracts/identity'
import { versionedStore } from '../compat/store'
import { fetchCompat } from '../compat/http'
import { deviceKeyCache, mirrorPeers } from '../bridge/device-keys'
import { batchRequest, relayBase, wireBase, type ComputerRoom } from '../bridge/http'
import { existingRoom } from '../bridge/room'
import { sendsOnSocket, socketState } from '../bridge/socket'
import { seal, type Envelope, type Message } from '../vendor/deps.js'
import { PATHS, phonePlaces, registerPhones, roomThere, routeOf, tellPhones, toldRelays } from './move'

/**
 * Paths: the relays this computer is reachable on besides the one in use
 * (docs/relay-paths.md). Each holds this computer's room under the same id,
 * with every paired phone registered under a token of that relay's own. A
 * phone learns a path in an end-to-end encrypted `relay.path` over the relay
 * it listens on, and switches to the next path when its relay stops
 * answering. The hub reads every path (mirror/transport.ts), and a write a
 * phone's relay refuses goes to that phone's next path (bridge/outbox.ts).
 *
 * Only the computer adds a path: no phone message can, and a path's access
 * key goes to that relay only (bridge/relay-key.ts).
 */

/**
 * A path: an address phones dial. With `same`, another path's address (or the
 * relay in use) that reaches the same relay, rooms and mailbox: an alias, such
 * as a second ts.net name of the relay on this computer.
 */
export type PathEntry = { url: string; same?: string }

const entries = (kept: unknown): PathEntry[] => Array.isArray(kept)
  ? kept.map(entry => typeof entry === 'string' ? { url: entry } : entry as PathEntry).filter(entry => typeof entry?.url === 'string')
  : []

/** The paths in order, the relay in use left out. */
export async function relayPaths($: EngineInterface): Promise<PathEntry[]> {
  return entries(await versionedStore($).get(PATHS))
}

/** The relay an address reaches: its own, or the one its alias chain ends at. */
export function relayOfPath(paths: readonly PathEntry[], url: string): string {
  let at = url
  for (let i = 0; i <= paths.length; i++) {
    const same = paths.find(entry => entry.url === at)?.same
    if (!same) return at
    at = same
  }
  return at
}

/** The relays besides `primary` the paths reach, each once, in order: what the hub reads (mirror/transport.ts). */
export function pathRelays(paths: readonly PathEntry[], primary: string): string[] {
  return [...new Set(paths.map(entry => relayOfPath(paths, entry.url)))].filter(relay => relay !== primary)
}

async function editPaths($: EngineInterface, edit: (paths: PathEntry[]) => PathEntry[]): Promise<void> {
  for (;;) {
    const held = await versionedStore($).get(PATHS, { isVersioned: true })
    const next = edit(entries(held.value))
    const write = next.length
      ? await versionedStore($).set(PATHS, next, { ifVersion: held.version })
      : await versionedStore($).delete(PATHS, { ifVersion: held.version }).then(done => ({ isSet: done.isDeleted }))
    if (write.isSet) return
  }
}

/**
 * Where a message for a phone may go when its relay refuses it, in order: the
 * relay in use, then each path the phone was told of (bridge/outbox.ts). None
 * for a phone that knows no path: it listens on one relay, and a message it
 * missed there is offered again as before.
 */
export async function pathsFor($: EngineInterface, primary: string): Promise<(deviceId: string) => string[]> {
  const [paths, told] = await Promise.all([relayPaths($), toldRelays($)])
  const relays = pathRelays(paths, primary)
  return deviceId => {
    const known = relays.filter(relay => told[deviceId]?.includes(relay))
    return known.length ? [primary, ...known] : []
  }
}

export type PathResult = { told: DeviceRecord[]; left: DeviceRecord[] } | { problem: string }

/**
 * Makes this computer reachable on `to` too: its room there under the same
 * id, each paired phone registered there, told over its route. The relay in
 * use and the routes stay as they are.
 */
export async function addPath($: EngineInterface, identity: Identity, primary: string, to: string, options: { same?: string } = {}):
  Promise<PathResult> {
  const paths = await relayPaths($)
  if (to === primary || paths.some(entry => entry.url === to)) return { problem: `This computer is already reachable on ${to}.` }
  const home = await existingRoom($, primary).catch(() => undefined)
  if (!home) return { problem: 'Pair a phone first: a path carries the phones this computer has.' }
  const same = options.same ?? await sameWire($, to, [primary, ...paths.map(entry => entry.url)])
  if (same !== undefined) return addAlias($, identity, primary, home, to, same, paths)
  const target = await roomThere($, to, home.room)
  if ('problem' in target) return target
  const devices = await identity.devices()
  const tokens = await registerPhones($, to, target, devices)
  if (!tokens) return { problem: `The relay at ${to} did not take this computer's phones. Nothing changed.` }
  // Listened on before any phone hears of it, so one that switches at once is heard there.
  await editPaths($, kept => [...kept.filter(entry => entry.url !== to), { url: to }])
  if (!devices.length) return { told: [], left: [] }
  const told = await tellPhones($, identity, primary, home, to, devices, tokens, 'relay.path')
  if ('problem' in told) return { told: [], left: devices }
  return { told: told.moved, left: [...told.left, ...told.untold] }
}

/** An address whose wire address (bridge/http.ts, wireBase) is one of `known`'s: the same relay, such as this computer's own. */
async function sameWire($: EngineInterface, to: string, known: readonly string[]): Promise<string | undefined> {
  const wire = await wireBase($, to)
  for (const url of known) if (await wireBase($, url) === wire) return url
  return undefined
}

/** Another address of a relay this computer is on: no room, no token, each phone told to use the one it has there. */
async function addAlias($: EngineInterface, identity: Identity, primary: string, home: ComputerRoom, to: string, same: string,
  paths: readonly PathEntry[]): Promise<PathResult> {
  if (same !== primary && !paths.some(entry => entry.url === same)) return { problem: `${same} is not one of this computer's paths.` }
  await editPaths($, kept => [...kept.filter(entry => entry.url !== to), { url: to, same }])
  const devices = await identity.devices()
  const told = await tellAll($, identity, primary, home, devices, { v: 1, type: 'relay.path', relay: to, sameAs: same })
  return { told: devices.filter(device => !told.includes(device.deviceId)), left: devices.filter(device => told.includes(device.deviceId)) }
}

/**
 * One message to each phone over its route; the ids of those it did not reach.
 * Marked as a decision, so a closed phone finds it for a week.
 */
async function tellAll($: EngineInterface, identity: Identity, primary: string, home: ComputerRoom, devices: readonly DeviceRecord[],
  payload: Message): Promise<string[]> {
  const routes = await phonePlaces($)
  const peers = mirrorPeers($, identity, deviceKeyCache())
  const untold: string[] = []
  for (const device of devices) {
    const over = routeOf(routes, device.deviceId, primary)
    try {
      const room = over === primary ? home : await existingRoom($, over)
      const peer = peers.peer(device)
      const envelope = await seal({ key: await peer.key, room: room.room, from: 'computer', to: device.deviceId,
        seq: await peer.seq.next(), payload })
      await batchRequest($, over)(room, [{ ...envelope, k: 'd' } as Envelope & { k: 'd' }])
    } catch { untold.push(device.deviceId) }
  }
  return untold
}

/**
 * Tells phones paired just now every path, registered on each relay first,
 * then each alias. A relay that refuses is skipped: the phone still has the
 * relay it paired on. Paired on `pairedOn`, another of this computer's
 * addresses (a Tailscale identity's, own-relay/net-accounts.ts), the relay in
 * use is offered as a path too, and each address of that same relay is an
 * alias of `pairedOn`: its token there is never replaced.
 */
export async function offerPaths($: EngineInterface, identity: Identity, primary: string, deviceIds: readonly string[],
  pairedOn = primary): Promise<void> {
  const kept = await relayPaths($)
  const on = relayOfPath(kept, pairedOn)
  const paths = [...(on !== primary ? [{ url: primary }] : []), ...kept].filter(entry => entry.url !== pairedOn)
    .map(entry => relayOfPath(kept, entry.url) === on ? { url: entry.url, same: pairedOn } : entry)
  if (!paths.length) return
  const devices = (await identity.devices()).filter(device => deviceIds.includes(device.deviceId))
  const home = await existingRoom($, primary).catch(() => undefined)
  if (!devices.length || !home) return
  // Relays first, then aliases, which name an address the phone knows by then.
  for (const entry of [...paths.filter(entry => !entry.same), ...paths.filter(entry => entry.same)]) {
    if (entry.same) {
      await tellAll($, identity, primary, home, devices, { v: 1, type: 'relay.path', relay: entry.url, sameAs: entry.same })
      continue
    }
    const target = await existingRoom($, entry.url).catch(() => undefined)
    const tokens = target && await registerPhones($, entry.url, target, devices).catch(() => undefined)
    if (tokens) await tellPhones($, identity, primary, home, entry.url, devices, tokens, 'relay.path').catch(() => undefined)
  }
}

/**
 * Stops listening on `relay`. Phones are told over their route; one on that
 * relay moves off it when told, and stays routed there until it is heard
 * elsewhere, so the hub reads it until then. Its room and tokens there stay,
 * as a move leaves them; a revoke still deletes the phone there.
 */
export async function removePath($: EngineInterface, identity: Identity, primary: string, relay: string): Promise<string> {
  const paths = await relayPaths($)
  if (!paths.some(entry => entry.url === relay)) return `${relay} is not one of this computer's paths. /afar status lists them.`
  const aliases = paths.filter(entry => entry.same === relay).map(entry => entry.url)
  if (aliases.length) return `${aliases.join(', ')} ${aliases.length === 1 ? 'reaches' : 'reach'} the same relay: remove ${aliases.length === 1 ? 'it' : 'them'} first.`
  await editPaths($, kept => kept.filter(entry => entry.url !== relay))
  const home = await existingRoom($, primary).catch(() => undefined)
  const devices = await identity.devices()
  const untold = home ? (await tellAll($, identity, primary, home, devices, { v: 1, type: 'relay.path.drop', relay })).length : devices.length
  const late = untold ? ` ${untold === 1 ? 'One phone' : `${untold} phones`} could not be told yet and will switch when ${relay} stops answering.` : ''
  return `Afar no longer listens on ${relay}.${late}`
}

/** What `/afar relay add` sends back for an outcome. */
export function addedText(to: string, result: PathResult): string {
  if ('problem' in result) return result.problem
  const told = result.told.length
  const lead = `This computer is now also reachable on ${to}.`
  if (!told && !result.left.length) return `${lead} Phones you pair from now on learn it as they pair.`
  const tail = result.left.length ? ` ${result.left.map(d => d.label).join(', ')} did not hear of it; pair again to add it there.` : ''
  return `${lead} ${told === 1 ? 'Your phone learns' : `Your ${told} phones learn`} it over the relay they use now, ` +
    `and switch to it if that relay stops answering.${tail}`
}

export type PathHealth = 'connected' | 'answers' | 'not answering'
export type PathView = { relay: string; isInUse: boolean; health: PathHealth; phones: string[]; same?: string }

/** One `GET /v1/info` within 3 s, or the helper's socket to it: what `/afar status` says of a path. */
async function healthOf($: EngineInterface, relay: string): Promise<PathHealth> {
  if (sendsOnSocket(await socketState($, relay).catch(() => undefined))) return 'connected'
  try {
    const response = await fetchCompat($, await wireBase($, relay) + '/v1/info', { timeoutMs: 3_000, redirect: 'manual' })
    return response.ok && (JSON.parse(response.text) as { afar?: unknown }).afar === 1 ? 'answers' : 'not answering'
  } catch {
    return 'not answering'
  }
}

/** Each path with its health and the phones on it now, the relay in use first. Empty without paths. */
export async function pathsView($: EngineInterface, relayUrl: string, phones: readonly { deviceId: string; label: string }[]):
  Promise<PathView[]> {
  const primary = relayBase(relayUrl)
  const paths = await relayPaths($)
  if (!paths.length) return []
  const routes = await phonePlaces($)
  const all = [primary, ...paths.map(entry => entry.url)]
  // A phone routed to a relay no longer a path is still read there (transport.ts): listed with it.
  for (const phone of phones) {
    const route = routeOf(routes, phone.deviceId, primary)
    if (!all.includes(route)) all.push(route)
  }
  const health = await Promise.all(all.map(relay => healthOf($, relay)))
  return all.map((relay, i) => {
    const same = paths.find(entry => entry.url === relay)?.same
    // Phones are routed to a relay, not to one of its other names.
    return { relay, isInUse: i === 0, health: health[i]!, ...(same && { same }),
      phones: same ? [] : phones.filter(phone => routeOf(routes, phone.deviceId, primary) === relay).map(phone => phone.label) }
  })
}

/** The paths section of `/afar status`. */
export function pathsText(views: readonly PathView[]): string {
  if (!views.length) return ''
  const lines = views.map(view => `- ${view.relay}${view.isInUse ? ' (relay in use)' : ''}: ${view.health}` +
    (view.same ? `, the same relay as ${view.same}` : view.phones.length ? `, used now by ${view.phones.join(', ')}` : ', standby'))
  return `Paths (each phone switches to the next when its relay stops answering):\n${lines.join('\n')}`
}

/** `/afar relay add|remove`: the address given, or undefined when the words are something else. */
export function pathWords(args: string): { verb: 'add' | 'remove'; address: string; isKeyAsked: boolean } | undefined {
  const words = /^(add|remove)\s+(\S+)(\s+--key)?\s*$/i.exec(args)
  if (!words) return undefined
  return { verb: words[1]!.toLowerCase() as 'add' | 'remove', address: words[2]!, isKeyAsked: !!words[3] }
}
