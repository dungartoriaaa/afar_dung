import type { EngineInterface } from 'claude-code'

import { DeviceExists, httpRequest, relayBase } from '../bridge/http'
import { existingRoom } from '../bridge/room'
import { versionedStore } from '../compat/store'
import { loadConfig, PUBLIC, savedRelay } from '../config'
import type { DeviceRecord, Identity } from '../contracts/identity'
import { newToken, phonePlaces, placePhones, roomThere, tellPhones } from './move'

// A phone paired on a relay this computer no longer uses: its QR was made in a
// session that had not seen another session's move yet, so it would wait there
// for good. It is moved to the relay in use with the move's own message
// (move.ts), told over the relay it listens on. Safe to repeat: the relay in
// use says when it holds a phone already (paired or moved there before), and
// that phone is left as it is.

/** One process recovers at a time; another meanwhile does nothing. */
const LEASE = 'relay.recover'
const LEASE_MS = 60_000
const PAIRING = 'relay.pairing.'

type Interest = { ticket?: unknown }[]

/** Each relay's pairing record (bridge/hub.ts): the tickets opened there and the phones paired there. */
async function pairingRecords($: EngineInterface): Promise<[string, Interest][]> {
  const keys = (await $.store.keys()).filter(key => key.startsWith(PAIRING))
  return Promise.all(keys.map(async (key): Promise<[string, Interest]> => {
    const value = await $.store.get(key)
    return [key.slice(PAIRING.length), Array.isArray(value) ? value as Interest : []]
  }))
}

/** Where a phone paired before its place was kept did pair: the relay whose record names its ticket. */
function pairedOn(device: DeviceRecord, records: readonly [string, Interest][]): string | undefined {
  const names = [device.ticketId, 'paired:' + device.deviceId]
  return records.find(([, interest]) => interest.some(entry => names.includes(String(entry.ticket))))?.[0]
}

/**
 * Each relay other than `current` with the phones routed there (move.ts): ones
 * never told to move, and ones told that were not heard on `current` yet,
 * which `current` holds already, so recoverFrom leaves them as they are.
 */
export async function strandedPhones($: EngineInterface, devices: readonly DeviceRecord[], current: string):
  Promise<Map<string, DeviceRecord[]>> {
  const places = await phonePlaces($)
  const records = devices.some(device => !places[device.deviceId]) ? await pairingRecords($) : []
  const stranded = new Map<string, DeviceRecord[]>()
  for (const device of devices) {
    const where = places[device.deviceId] ?? pairedOn(device, records)
    if (where && where !== current) stranded.set(where, [...(stranded.get(where) ?? []), device])
  }
  return stranded
}

async function claim($: EngineInterface): Promise<boolean> {
  const held = await versionedStore($).get(LEASE, { isVersioned: true })
  const until = (held.value as { until?: number } | undefined)?.until ?? 0
  if (until > Date.now()) return false
  return (await versionedStore($).set(LEASE, { until: Date.now() + LEASE_MS }, { ifVersion: held.version })).isSet
}

/** How many recoveries try a phone `from` could not be told about before the person is asked to pair it again. */
export const RECOVER_TRIES = 3
/** By phone, the recoveries in a row that could not tell it. */
const TRIED = 'relay.recover.tries'

/** What one relay's recovery did: `moved` were told, `again` must pair again. */
type FromOne = { moved: DeviceRecord[]; again: DeviceRecord[] }

/**
 * Registers each phone on `to` in the room it knows, unless `to` holds it
 * already, and tells it over `from`. A relay holding another room of this
 * computer's had phones paired there: these cannot join it without a scan.
 */
async function recoverFrom($: EngineInterface, identity: Identity, from: string, to: string,
  phones: readonly DeviceRecord[]): Promise<FromOne> {
  const old = await existingRoom($, from).catch(() => undefined)
  if (!old) return { moved: [], again: [] }
  const target = await roomThere($, to, old.room, true)
  if ('problem' in target) return { moved: [], again: [] }
  const there = httpRequest($, to)
  const path = '/v1/rooms/' + target.room + '/devices'
  const tokens = new Map<string, string>()
  const placed: string[] = []
  for (const phone of phones) {
    const { token, hash } = await newToken()
    try {
      await there(path, { method: 'POST', body: JSON.stringify({ deviceId: phone.deviceId, deviceTokenHash: hash }) }, target)
      tokens.set(phone.deviceId, token)
    } catch (error) {
      if (error instanceof DeviceExists) placed.push(phone.deviceId)
    }
  }
  const asked = phones.filter(phone => tokens.has(phone.deviceId))
  const told = asked.length ? await tellPhones($, identity, from, old, to, asked, tokens) : undefined
  const { moved, left, untold } = told && !('problem' in told) ? told : { moved: [], left: [], untold: asked }
  // One never told has no token there: its entry goes, so a next try registers it afresh.
  for (const phone of [...left, ...untold]) {
    await there(path + '/' + encodeURIComponent(phone.deviceId), { method: 'DELETE' }, target).catch(() => {})
  }
  // One `from` no longer knows pairs again, as after a move. One `from` did not take the move for stays noted there
  // and is tried again at the next recovery, RECOVER_TRIES times in all; then it pairs again too.
  const tried = await triedSoFar($)
  const spent = untold.filter(phone => (tried[phone.deviceId] ?? 0) + 1 >= RECOVER_TRIES)
  const retried = untold.filter(phone => !spent.includes(phone))
  const again = [...left, ...spent]
  for (const id of [...placed, ...[...moved, ...again].map(phone => phone.deviceId)]) delete tried[id]
  for (const phone of retried) tried[phone.deviceId] = (tried[phone.deviceId] ?? 0) + 1
  await $.store.set(TRIED, tried).catch(() => {})
  // Routes move only when a phone is heard (move.ts, heardOn): one told stays routed to `from`, where the hub keeps
  // reading, until it speaks on `to`. A phone paired before routes were kept gets one here: `from`, where it listens,
  // or `to` when that holds it already. One that must pair again, which neither relay reaches, goes to `to`, so the
  // next recovery leaves it.
  const routes = await phonePlaces($).catch(() => ({} as Record<string, string>))
  const unrouted = (id: string) => !routes[id]
  await placePhones($, [...moved, ...retried].map(phone => phone.deviceId).filter(unrouted), from).catch(() => {})
  await placePhones($, [...placed.filter(unrouted), ...again.map(phone => phone.deviceId)], to).catch(() => {})
  return { moved, again }
}

async function triedSoFar($: EngineInterface): Promise<Record<string, number>> {
  const value = await $.store.get(TRIED).catch(() => undefined)
  return value && typeof value === 'object' ? { ...value as Record<string, number> } : {}
}

/**
 * Where phones recover to: the relay saved, else the shared one, while this
 * computer uses it. One AFAR_RELAY_URL names that the person did not move to
 * (follow.ts) is never it: the phones never go there without a yes.
 */
async function recoveryRelay($: EngineInterface): Promise<string | undefined> {
  const saved = relayBase((await savedRelay($)) ?? PUBLIC.relayUrl)
  return relayBase((await loadConfig($)).relayUrl) === saved ? saved : undefined
}

export type Recovered = { from: string; to: string; moved: DeviceRecord[]; again: DeviceRecord[] }

/**
 * Moves every phone listening on another relay to the relay in use: at a
 * session's start, when a session sees the relay change, and after a pairing
 * on a relay left meanwhile. What moved, and what must pair again, for a line on the computer.
 */
export async function recoverPhones($: EngineInterface, identity: Identity): Promise<Recovered[]> {
  const devices = await identity.devices()
  const to = devices.length ? await recoveryRelay($) : undefined
  if (!to) return []
  const stranded = await strandedPhones($, devices, to)
  if (!stranded.size || !(await claim($))) return []
  try {
    const done: Recovered[] = []
    for (const [from, phones] of stranded) {
      const { moved, again } = await recoverFrom($, identity, from, to, phones).catch((): FromOne => ({ moved: [], again: [] }))
      if (moved.length || again.length) done.push({ from, to, moved, again })
    }
    return done
  } finally {
    await versionedStore($).delete(LEASE).catch(() => {})
  }
}

const relayName = (base: string) => (base === PUBLIC.relayUrl ? "Afar's shared relay" : base)

const names = (phones: readonly DeviceRecord[]) => phones.map(phone => phone.label.split(' · ')[0]).join(', ')

/** The line a recovery puts on the computer. */
export function recoveredText({ from, to, moved, again }: Recovered): string {
  const lines: string[] = []
  if (moved.length) {
    lines.push(`${names(moved)} paired on ${relayName(from)}, which this computer no longer uses. Afar moved ${moved.length === 1 ? 'it' : 'them'} ` +
      `to ${relayName(to)}: ${moved.length === 1 ? 'it switches' : 'they switch'} the next time Afar opens there, with no new scan.`)
  }
  if (again.length) {
    const it = again.length === 1 ? 'it' : 'them'
    lines.push(`Afar could not move ${names(again)} from ${relayName(from)} to ${relayName(to)}. Pair ${it} again with /afar.`)
  }
  return lines.join(' ')
}
