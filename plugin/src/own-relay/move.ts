import type { EngineInterface } from 'claude-code'

import type { DeviceRecord, Identity } from '../contracts/identity'
import { RelayError } from '../contracts/relay'
import { versionedStore } from '../compat/store'
import { deviceKeyCache, mirrorPeers } from '../bridge/device-keys'
import { batchRequest, httpRequest, UnknownRecipient, type ComputerRoom } from '../bridge/http'
import { forgetRelayKey, isEnvRelay, keyAgainText, keyHeaders, relayKey } from '../bridge/relay-key'
import { existingRoom } from '../bridge/room'
import { b64urlDecode, b64urlEncode, seal, type Envelope } from '../vendor/deps.js'

/**
 * Moving this computer's phones to another relay without a new scan.
 *
 * The room keeps its id on the new relay, so everything a phone keeps under it
 * (keys, read position, waiting prompts, thread cache) stays where it is. Each
 * paired phone is registered there with a new token, and gets that token and
 * the new address in an end-to-end encrypted `relay.move` over the relay it
 * listens on now. The phone checks the new relay answers, then switches.
 *
 * The move is marked as a decision (`k: "d"`) for the relay: it then waits a
 * week instead of a day, and goes last when a mailbox overflows. A phone not
 * opened within that week must pair again.
 */
export type MoveResult = { moved: DeviceRecord[]; left: DeviceRecord[] } | { problem: string }

/** What telling the phones did: `moved` were told, `left` are unknown there, `untold` could not be told after another was. */
export type Told = { moved: DeviceRecord[]; left: DeviceRecord[]; untold: DeviceRecord[] } | { problem: string }

/** How long a phone has to open Afar once to follow a move: the relay keeps a decision this long. */
export const MOVE_WAIT_DAYS = 7

const randomToken = () => crypto.getRandomValues(new Uint8Array(32))
async function tokenHash(token: string) {
  return b64urlEncode(new Uint8Array(await crypto.subtle.digest('SHA-256', b64urlDecode(token))))
}

/** How long a room being made holds its key, as bridge/room.ts reserves it: past the HTTP timeout. */
const MAKING_MS = 35_000

/**
 * The room on `to` under the same id, made there unless this computer made it
 * on an earlier move. Made under the reservation bridge/room.ts takes in the
 * same key, so a room another session is making there is waited for and never
 * overwritten. A room of this computer's under another id there is replaced,
 * or kept when `isOtherKept` (recover.ts): then this answers a problem.
 */
export async function roomThere($: EngineInterface, to: string, room: string, isOtherKept = false):
  Promise<ComputerRoom | { problem: string }> {
  const key = 'relay.room.' + to
  for (;;) {
    const held = await versionedStore($).get(key, { isVersioned: true })
    const state = held.value as (Partial<ComputerRoom> & { until?: number }) | undefined
    if (state?.room === room && state.token) return state as ComputerRoom
    if (state?.room && isOtherKept) return { problem: `The relay at ${to} holds another room of this computer's.` }
    if (!state?.room && (state?.until ?? 0) > Date.now()) {
      await $.clock.sleep(Math.min(200, state!.until! - Date.now()))
      continue
    }
    const reserved = await versionedStore($).set(key, { until: Date.now() + MAKING_MS }, { ifVersion: held.version })
    if (!reserved.isSet) continue
    const made = await makeRoom($, to, room)
    if ('problem' in made) {
      // The key gets back what it held, a room that was to be replaced included.
      if (state?.room) await versionedStore($).set(key, state, { ifVersion: reserved.version })
      else await versionedStore($).delete(key, { ifVersion: reserved.version })
      return made
    }
    if ((await versionedStore($).set(key, made, { ifVersion: reserved.version })).isSet) return made
    return { problem: `The relay at ${to} did not take this computer's room. Nothing changed.` }
  }
}

/** Makes the room on `to` under `room`, its id, with `to`'s access key when it has one (bridge/relay-key.ts). */
async function makeRoom($: EngineInterface, to: string, room: string): Promise<ComputerRoom | { problem: string }> {
  const bytes = randomToken()
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  try {
    const created = await httpRequest($, to)('/v1/rooms', {
      method: 'POST', body: JSON.stringify({ computerTokenHash: b64urlEncode(hash), room }),
      headers: keyHeaders(await relayKey($, to)),
    })
    // A relay older than moves makes a room of its own: the phones' room ids would no longer match.
    if (created.room !== room) return { problem: `The relay at ${to} is older than this Afar. Update it, then try again.` }
  } catch (error) {
    if (error instanceof RelayError && error.code === 'relay-busy') return { problem: `The relay at ${to} is full today.` }
    if (error instanceof RelayError && error.code === 'room-limit') {
      return { problem: `The relay at ${to} took as many computers from this network as it does in an hour. Try again in an hour.` }
    }
    // The kept key goes, so the next /afar relay asks for it again.
    if (error instanceof RelayError && error.code === 'relay-key') {
      await forgetRelayKey($, to)
      return { problem: keyAgainText(to, await isEnvRelay($, to)) }
    }
    return { problem: `The relay at ${to} did not take this computer's room. Nothing changed.` }
  }
  return { room, token: b64urlEncode(bytes) }
}

/**
 * Each phone's route: the relay it was last heard on, where every message for
 * it goes and where the hub listens for it (mirror/transport.ts). Set at
 * pairing; after that only heardOn moves it. A move sets nothing in advance,
 * so a phone told to move stays routed to the old relay until it is heard on
 * the new one: neither DNS or certificate lag nor a phone closed during the
 * move strands it.
 */
const PLACES = 'relay.phones'

/** Routes these phones to `base`: where a phone paired, or where recovery found a phone that had no route yet. */
export async function placePhones($: EngineInterface, ids: readonly string[], base: string): Promise<void> {
  if (!ids.length) return
  for (;;) {
    const held = await versionedStore($).get(PLACES, { isVersioned: true })
    const places: Record<string, string> = { ...(held.value as Record<string, string> | undefined) }
    if (ids.every(id => places[id] === base)) return
    for (const id of ids) places[id] = base
    if ((await versionedStore($).set(PLACES, places, { ifVersion: held.version })).isSet) return
  }
}

/** Every phone's route; a phone paired before routes were kept has none, and is reached on the relay in use. */
export async function phonePlaces($: EngineInterface): Promise<Record<string, string>> {
  return (await versionedStore($).get(PLACES) as Record<string, string> | undefined) ?? {}
}

/** The relays each phone was told to move to (tellPhones), newest last: the only places besides the relay in use its route may move to. */
const TOLD = 'relay.phones.told'
const TOLD_KEPT = 4

/** The relays each phone was told of, by a move or a path: the only ones besides the relay in use its route may move to. */
export async function toldRelays($: EngineInterface): Promise<Record<string, string[]>> {
  return (await versionedStore($).get(TOLD) as Record<string, string[]> | undefined) ?? {}
}

export async function rememberTold($: EngineInterface, ids: readonly string[], to: string): Promise<void> {
  if (!ids.length) return
  for (;;) {
    const held = await versionedStore($).get(TOLD, { isVersioned: true })
    const told: Record<string, string[]> = { ...(held.value as Record<string, string[]> | undefined) }
    for (const id of ids) told[id] = [...(told[id] ?? []).filter(relay => relay !== to), to].slice(-TOLD_KEPT)
    if ((await versionedStore($).set(TOLD, told, { ifVersion: held.version })).isSet) return
  }
}

/**
 * An envelope from this phone arrived on `base`, opened with its pair key and
 * passed the replay claim (mirror/transport.ts): the phone listens there now,
 * so its route moves there. A relay replaying old mail cannot move a route,
 * since the claim refuses what was taken before. Nor can mail a phone left on
 * an old relay move it back off `primary`, the relay in use, nor to any relay
 * but that one or one the phone was told to move to: a relay releasing an
 * envelope it held back moves nothing. True when the route changed.
 */
export async function heardOn($: EngineInterface, deviceId: string, base: string, primary: string): Promise<boolean> {
  const route = routeOf(await phonePlaces($), deviceId, primary)
  if (route === base) return false
  if (base !== primary) {
    // Off the relay in use only to a path of this computer's (own-relay/paths.ts), where a phone switches when it fails.
    if (route === primary && !isPathRelay(await versionedStore($).get(PATHS), base)) return false
    const told = await versionedStore($).get(TOLD) as Record<string, string[]> | undefined
    if (!told?.[deviceId]?.includes(base)) return false
  }
  await placePhones($, [deviceId], base)
  return true
}

/** The relays besides the one in use this computer listens on for every phone (own-relay/paths.ts), in order. */
export const PATHS = 'relay.paths'

/** Whether `relay` is one of the paths kept under PATHS, by its own address (an alias's relay is listed too). */
function isPathRelay(kept: unknown, relay: string): boolean {
  return Array.isArray(kept) && kept.some(entry => (typeof entry === 'string' ? entry : (entry as { url?: unknown })?.url) === relay)
}

/** Where a message for this phone goes: its route, else `primary`, the relay in use. */
export const routeOf = (routes: Readonly<Record<string, string>>, deviceId: string, primary: string): string =>
  routes[deviceId] ?? primary

/** The relays besides `primary` some paired phone's route points to: the hub reads them too, and stops once none does. */
export function listenRelays(routes: Readonly<Record<string, string>>, devices: readonly { deviceId: string }[],
  primary: string): string[] {
  return [...new Set(devices.map(device => routeOf(routes, device.deviceId, primary)))].filter(base => base !== primary)
}

/** A new token for one phone on the relay it moves to, and the hash that relay keeps. */
export async function newToken(): Promise<{ token: string; hash: string }> {
  const token = b64urlEncode(randomToken())
  return { token, hash: await tokenHash(token) }
}

/** Registers every phone on `to` with a new token and tells each over `from`, where it listens now. */
export async function movePhones($: EngineInterface, identity: Identity, from: string, to: string): Promise<MoveResult> {
  const devices = await identity.devices()
  const old = await existingRoom($, from).catch(() => undefined)
  if (!devices.length) {
    // No phone yet: the room still takes its id there when it can, so one paired on `from` in a session that had not
    // seen this move yet can follow (recover.ts).
    if (old) await roomThere($, to, old.room).catch(() => undefined)
    return { moved: [], left: [] }
  }
  if (!old) return { moved: [], left: devices }
  const target = await roomThere($, to, old.room)
  if ('problem' in target) return target
  const tokens = await registerPhones($, to, target, devices)
  if (!tokens) return { problem: `The relay at ${to} did not take this computer's phones. Nothing changed.` }
  const told = await tellPhones($, identity, from, old, to, devices, tokens)
  if ('problem' in told) return told
  // Routes stay on `from`: each moves to `to` once its phone is heard there (heardOn), and the hub reads `from` until then.
  // After a move, one not told pairs again as one unknown there does.
  return { moved: told.moved, left: [...told.left, ...told.untold] }
}

/** Registers each phone on `to`, room `target`, with a new token there; undefined when the relay refused one. */
export async function registerPhones($: EngineInterface, to: string, target: ComputerRoom, devices: readonly DeviceRecord[]):
  Promise<Map<string, string> | undefined> {
  const there = httpRequest($, to)
  const tokens = new Map<string, string>()
  for (const device of devices) {
    const { token, hash } = await newToken()
    const path = '/v1/rooms/' + target.room + '/devices'
    try {
      // A phone registered here before has an entry already: its new token replaces it.
      await there(path + '/' + encodeURIComponent(device.deviceId), { method: 'DELETE' }, target)
      await there(path, { method: 'POST', body: JSON.stringify({ deviceId: device.deviceId, deviceTokenHash: hash }) }, target)
      tokens.set(device.deviceId, token)
    } catch {
      return undefined
    }
  }
  return tokens
}

/**
 * Tells each phone to move to `to` with its token there, over its route: `from`
 * (room `old`), or an older relay it was not heard to leave yet.
 */
export async function tellPhones($: EngineInterface, identity: Identity, from: string, old: ComputerRoom, to: string,
  devices: readonly DeviceRecord[], tokens: ReadonlyMap<string, string>, kind: 'relay.move' | 'relay.path' = 'relay.move'):
  Promise<Told> {
  const routes = await phonePlaces($).catch(() => ({} as Record<string, string>))
  const peers = mirrorPeers($, identity, deviceKeyCache())
  const moved: DeviceRecord[] = []
  const left: DeviceRecord[] = []
  const untold: DeviceRecord[] = []
  for (const device of devices) {
    const peer = peers.peer(device)
    try {
      const relay = routeOf(routes, device.deviceId, from)
      const room = relay === from ? old : await existingRoom($, relay).catch(() => undefined)
      const [over, there] = room ? [relay, room] : [from, old]
      const envelope = await seal({
        key: await peer.key, room: there.room, from: 'computer', to: device.deviceId, seq: await peer.seq.next(),
        payload: { v: 1, type: kind, relay: to, deviceToken: tokens.get(device.deviceId)! },
      })
      const frame: Envelope & { k: 'd' } = { ...envelope, k: 'd' }
      // Remembered first: the phone may answer from `to` before this returns.
      await rememberTold($, [device.deviceId], to)
      await batchRequest($, over)(there, [frame])
      moved.push(device)
    } catch (error) {
      if (error instanceof UnknownRecipient) left.push(device)
      // Before any phone was told, an unreachable relay changes nothing.
      else if (!moved.length) return { problem: `Afar could not reach ${from} to tell your phones. Nothing changed.` }
      else untold.push(device)
    }
  }
  return { moved, left, untold }
}
