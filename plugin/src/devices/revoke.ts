import type { EngineInterface } from 'claude-code'

import type { Identity } from '../contracts/identity'
import type { RelayClient } from '../contracts/relay'
import { versionedStore } from '../compat/store'
import { httpRequest, type ComputerRoom } from '../bridge/http'

/** Phones removed here whose relay entry is still to delete, retried at each session start. */
const LATER = 'devices.revokeLater'
/** Afar stops trying after this many session starts, or this many days, whichever comes first. */
const LATER_TRIES = 20
const LATER_DAYS = 7
const DAY_MS = 86_400_000

/** One phone still to delete on some relay; a bare id was written before tries were counted. */
type Entry = { id: string; since: number; tries: number }
type Later = (string | Entry)[]
const entryOf = (item: string | Entry, now: number): Entry => typeof item === 'string' ? { id: item, since: now, tries: 0 } : item

async function editLater($: EngineInterface, edit: (ids: Later) => Later) {
  for (;;) {
    const held = await versionedStore($).get(LATER, { isVersioned: true })
    const next = edit((held.value ?? []) as Later)
    const done = next.length
      ? await versionedStore($).set(LATER, next, { ifVersion: held.version }).then(r => r.isSet)
      : held.value === undefined || await versionedStore($).delete(LATER, { ifVersion: held.version }).then(r => r.isDeleted)
    if (done) return
  }
}

const ROOMS = 'relay.room.'
/** A relay this computer no longer uses may be gone: it is not waited on for long, and all are asked at once. */
const ELSEWHERE_MS = 5_000

/** Every relay this computer keeps a room on: a phone moved off one keeps its token there (own-relay/move.ts). */
async function roomsKept($: EngineInterface): Promise<[string, ComputerRoom][]> {
  let keys: string[]
  try { keys = (await $.store.keys()).filter(key => key.startsWith(ROOMS)) } catch { return [] }
  const rooms: [string, ComputerRoom][] = []
  for (const key of keys) {
    const room = await versionedStore($).get(key) as Partial<ComputerRoom> | undefined
    if (room?.room && room.token) rooms.push([key.slice(ROOMS.length), { room: room.room, token: room.token }])
  }
  return rooms
}

/** Deletes the phone on every relay this computer keeps a room on but `skip`, all at once; the relays that could not be told. */
async function revokeElsewhere($: EngineInterface, id: string, skip?: string): Promise<string[]> {
  const failed: string[] = []
  await Promise.all((await roomsKept($)).filter(([base]) => base !== skip).map(async ([base, room]) => {
    try {
      await httpRequest($, base, true)('/v1/rooms/' + room.room + '/devices/' + encodeURIComponent(id),
        { method: 'DELETE', timeoutMs: ELSEWHERE_MS }, room)
    } catch { failed.push(base) }
  }))
  return failed
}

/** A relay as the person knows it: its host name. */
const hostOf = (base: string) => { try { return new URL(base).host } catch { return base } }
const hostList = (bases: readonly string[]) => [...new Set(bases.map(hostOf))].sort().join(', ')

/** One line for the person: the relays besides the one in use a revoked phone could not be removed from yet. */
export function lateLine(relays: readonly string[]): string | undefined {
  return relays.length ? `The relay at ${hostList(relays)} can't be reached; it will be told next time Claude Code starts.` : undefined
}

/**
 * Removes phones for good. The computer forgets each one first, so from that
 * moment it neither sends to it nor accepts anything from it (its keys and
 * push subscription go with the record). Then the relay closes its socket and
 * deletes its token, which tells the phone, and so does every other relay
 * this computer has a room on, where a move left the phone a token. When a
 * relay cannot be reached, that part waits for the next session start; the
 * phone is already shut out. `isRelayLate` speaks of the relay in use only.
 */
export async function revokePhones($: EngineInterface, identity: Identity, relay: RelayClient, ids: string[]) {
  for (const id of ids) await identity.removeDevice(id)
  const late: string[] = []
  const lateRelays = new Set<string>()
  let isRelayLate = false
  await Promise.all(ids.map(async id => {
    const [isTold, elsewhere] = await Promise.all([relay.revokeDevice(id).then(() => true, () => false),
      revokeElsewhere($, id, relay.base)])
    if (!isTold) isRelayLate = true
    for (const base of elsewhere) lateRelays.add(base)
    if (!isTold || elsewhere.length) late.push(id)
  }))
  if (late.length) {
    const now = Date.now()
    await editLater($, list => [...list.filter(item => !late.includes(entryOf(item, now).id)),
      ...late.map(id => list.map(item => entryOf(item, now)).find(e => e.id === id) ?? { id, since: now, tries: 0 })])
  }
  return { removed: ids.length, isRelayLate, lateRelays: [...lateRelays].sort() }
}

/** Removes every phone paired now, read at the moment of removal rather than from what a pane last showed. */
export async function revokeAllPhones($: EngineInterface, identity: Identity, relay: RelayClient) {
  return revokePhones($, identity, relay, (await identity.devices()).map(d => d.deviceId))
}

/**
 * Deletes relay entries a revoke could not reach before, every phone and
 * relay at once. One still unreachable after LATER_TRIES starts or LATER_DAYS
 * is given up on: the line saying so, for the transcript, or none.
 */
export async function finishRevocations($: EngineInterface, relay: RelayClient): Promise<string | undefined> {
  const now = Date.now()
  const pending = (((await versionedStore($).get(LATER)) ?? []) as Later).map(item => entryOf(item, now))
  if (!pending.length) return undefined
  const done = new Set<string>()
  const left: Entry[] = []
  const gone: string[] = []
  await Promise.all(pending.map(async entry => {
    const [isTold, elsewhere] = await Promise.all([relay.revokeDevice(entry.id).then(() => true, () => false),
      revokeElsewhere($, entry.id, relay.base)])
    if (isTold && !elsewhere.length) { done.add(entry.id); return }
    const next = { ...entry, tries: entry.tries + 1 }
    if (next.tries < LATER_TRIES && now - next.since < LATER_DAYS * DAY_MS) { left.push(next); return }
    done.add(entry.id)
    gone.push(...(isTold ? [] : [relay.base]), ...elsewhere)
  }))
  // Written over the list as read: a revoke meanwhile adds its own phones, kept as they are.
  await editLater($, list => [...list.filter(item => !pending.some(p => p.id === entryOf(item, now).id)),
    ...left.filter(e => !done.has(e.id))])
  if (!gone.length) return undefined
  return `Afar stopped trying to remove a revoked phone from the relay at ${hostList(gone)}, which did not answer for ` +
    `${LATER_DAYS} days or ${LATER_TRIES} starts. The phone is already shut out of this computer.`
}
