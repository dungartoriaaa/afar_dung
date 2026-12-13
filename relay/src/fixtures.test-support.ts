import { runInDurableObject, SELF, env as bindings } from "cloudflare:test"
import type { Env } from "./env"

export const env = bindings as unknown as Env
export type Auth = { id: string; token: string }

/** A fresh documentation /64 per call, so tests share no per-address limit unless they ask to. */
export function randomAddress() {
  const [a, b] = crypto.getRandomValues(new Uint16Array(2))
  return `2001:db8:${a.toString(16)}:${b.toString(16)}::1`
}

export function api(path: string, method = "GET", data?: unknown, auth?: Auth, address = randomAddress()) {
  const headers = new Headers({ "content-type": "application/json", "CF-Connecting-IP": address })
  if (auth) {
    headers.set("x-afar-id", auth.id)
    headers.set("authorization", "Bearer " + auth.token)
  }
  return SELF.fetch("https://relay.test" + path, {
    method, headers, body: data === undefined ? undefined : JSON.stringify(data)
  })
}

function hex(bytes: Uint8Array) {
  return Array.from(bytes, n => n.toString(16).padStart(2, "0")).join("")
}

export async function makeAuth(id: string) {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  const hash = await crypto.subtle.digest("SHA-256", bytes)
  return { id, token: hex(bytes), hash: hex(new Uint8Array(hash)) }
}

export async function setup() {
  const computer = await makeAuth("computer")
  const phone = await makeAuth("phone")
  const roomResponse = await api("/v1/rooms", "POST", { computerTokenHash: computer.hash })
  if (roomResponse.status !== 201) throw new Error("room creation: " + await roomResponse.text())
  const { room } = await roomResponse.json<{ room: string }>()
  const base = "/v1/rooms/" + room
  const device = await api(base + "/devices", "POST", { deviceId: phone.id, deviceTokenHash: phone.hash }, computer)
  if (device.status !== 201) throw new Error("device registration: " + await device.text())
  await device.text()
  return { room, base, computer, phone }
}

export function roomStub(room: string) { return env.ROOMS.getByName(room) }

export function makeEnvelope(room: string, seq: number, to = "phone", ct = "opaque") {
  return { v: 1, room, seq, to, from: to === "computer" ? "phone" : "computer", iv: "opaque-iv", ct }
}


type RoomInternals = { held: Map<string, { at: number }[]>; quietSince: number; settle(): void }

/** Runs the room's timer as if HOLD_MS had passed for what it holds, then as if QUIET_MS had too. */
export function settleNow(room: string) {
  return runInDurableObject(roomStub(room), instance => {
    const internals = instance as unknown as RoomInternals
    for (const list of internals.held.values()) for (const item of list) item.at -= 60_000
    internals.settle()
    internals.quietSince -= 120_000
    internals.settle()
  })
}

export type Tally = { day: number; units: number; rows: number; saved: number }
export type MeterInternals = { relay?: Tally; rooms: Map<string, Tally> }
export const budget = () => env.BUDGET.getByName("global")

/** Sets the relay's day and one room's in the meter's table, as if it had just restarted with them saved. */
export async function used(total: number, room?: { id: string; units: number; rows?: number }, rows = 0, dayOffset = 0) {
  await runInDurableObject(budget(), (instance, state) => {
    const day = Math.floor(Date.now() / 86_400_000) + dayOffset
    state.storage.sql.exec(`INSERT INTO usage VALUES (1, ?, ?, ?)
      ON CONFLICT(slot) DO UPDATE SET day=excluded.day, units=excluded.units, rows=excluded.rows`, day, total, rows)
    const meter = instance as unknown as MeterInternals
    meter.relay = undefined
    meter.rooms.clear()
    if (room) {
      state.storage.sql.exec(`INSERT INTO room_usage VALUES (?, ?, ?, ?)
        ON CONFLICT(room) DO UPDATE SET day=excluded.day, units=excluded.units, rows=excluded.rows`,
      room.id, day, room.units, room.rows ?? 0)
    }
  })
}

/** The meter's tallies in memory: the relay's day and one room's. */
export function tallies(room?: string) {
  return runInDurableObject(budget(), instance => {
    const meter = instance as unknown as MeterInternals
    return { relay: meter.relay, room: room ? meter.rooms.get(room) : undefined }
  })
}
