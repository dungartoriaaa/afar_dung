import { describe, expect, it } from "vitest"
import { env, makeAuth, randomAddress, type Auth } from "./fixtures.test-support"
import worker from "./index"

// A relay a team keeps to itself: with RELAY_ACCESS_KEY set, only a computer
// that sends the key creates a room. Everything after that is gated by the
// room's own tokens and tickets, as on any relay.

const KEY = "team-key-0123456789abcdefghijklmnopqrstuv"
const locked = { ...env, RELAY_ACCESS_KEY: KEY }

type Call = { method?: string; body?: unknown; auth?: Auth; key?: string; address?: string }

function call(bindings: typeof env, path: string, { method, body, auth, key, address = randomAddress() }: Call = {}) {
  const headers = new Headers({ "content-type": "application/json", "CF-Connecting-IP": address })
  if (key !== undefined) headers.set("authorization", "Bearer " + key)
  if (auth) {
    headers.set("x-afar-id", auth.id)
    headers.set("authorization", "Bearer " + auth.token)
  }
  return worker.fetch(new Request("https://relay.test" + path, {
    method: method ?? (body === undefined ? "GET" : "POST"), headers, body: body === undefined ? undefined : JSON.stringify(body)
  }), bindings)
}

async function create(bindings: typeof env, key?: string, address?: string) {
  const computer = await makeAuth("computer")
  const response = await call(bindings, "/v1/rooms", { body: { computerTokenHash: computer.hash }, key, address })
  return { response, computer }
}

describe("relay access key", () => {
  it("creates a room only with the right key, and says which refusal it was", async () => {
    const none = await create(locked)
    expect(none.response.status).toBe(401)
    expect(await none.response.json()).toEqual({ error: "relay-key-required" })
    for (const wrong of ["wrong", KEY + "x", KEY.slice(1), KEY.toUpperCase()]) {
      const refused = await create(locked, wrong)
      expect(refused.response.status).toBe(401)
      expect(await refused.response.json()).toEqual({ error: "relay-key-wrong" })
    }
    const made = await create(locked, KEY)
    expect(made.response.status).toBe(201)
    expect(await made.response.json()).toMatchObject({ room: expect.stringMatching(/^[a-f0-9]{32}$/) })
  })

  it("lets pairing, device joins and every device call through with the room's own tokens, no key", async () => {
    const { response, computer } = await create(locked, KEY)
    const { room } = await response.json<{ room: string }>()
    const base = "/v1/rooms/" + room
    const phone = await makeAuth("phone")
    const ticket = crypto.randomUUID()
    expect((await call(locked, base + "/tickets", { body: { ticketId: ticket, expiresAt: Date.now() + 60_000 }, auth: computer })).status).toBe(201)
    expect((await call(locked, "/v1/tickets/" + ticket + "/hello", { body: { sealed: "hello-ct" } })).status).toBe(201)
    expect((await call(locked, "/v1/tickets/" + ticket + "/reply", { body: { sealed: "reply-ct" }, auth: computer })).status).toBe(200)
    expect(await (await call(locked, "/v1/tickets/" + ticket + "/reply")).json()).toEqual({ sealed: "reply-ct" })
    expect((await call(locked, base + "/devices", { body: { deviceId: "phone", deviceTokenHash: phone.hash }, auth: computer })).status).toBe(201)
    const envelope = { v: 1, room, seq: 1, to: "phone", from: "computer", iv: "iv", ct: "ct" }
    expect((await call(locked, base + "/send", { body: envelope, auth: computer })).status).toBe(200)
    const page = await (await call(locked, base + "/poll", { auth: phone })).json<{ messages: unknown[] }>()
    expect(page.messages).toHaveLength(1)
    expect((await call(locked, base + "/send", { body: { ...envelope, to: "computer", from: "phone" }, auth: phone })).status).toBe(200)
    expect((await call(locked, base + "/devices/phone", { method: "DELETE", auth: phone })).status).toBe(200)
  })

  it("keeps rooms made before the key was set working with their own tokens", async () => {
    const { response, computer } = await create(env)
    const { room } = await response.json<{ room: string }>()
    const ticket = { ticketId: crypto.randomUUID(), expiresAt: Date.now() + 60_000 }
    expect((await call(locked, "/v1/rooms/" + room + "/tickets", { body: ticket, auth: computer })).status).toBe(201)
    expect((await call(locked, "/v1/rooms/" + room + "/poll", { auth: computer })).status).toBe(200)
  })

  it("says in /v1/info whether a key is needed, never the key", async () => {
    const open = await (await call(env, "/v1/info")).json<Record<string, unknown>>()
    expect(open.keyRequired).toBe(false)
    const response = await call(locked, "/v1/info")
    const text = await response.text()
    expect(JSON.parse(text).keyRequired).toBe(true)
    expect(text).not.toContain(KEY)
    expect(text).not.toContain(KEY.slice(0, 8))
  })

  it("treats a blank key as none: rooms are open as before", async () => {
    expect((await create({ ...env, RELAY_ACCESS_KEY: " " })).response.status).toBe(201)
    expect((await (await call({ ...env, RELAY_ACCESS_KEY: "" }, "/v1/info")).json<{ keyRequired: boolean }>()).keyRequired).toBe(false)
  })

  it("stops guessing from one address at the hourly creation limit, the right key included", async () => {
    const strict = { ...locked, RELAY_ROOMS_PER_HOUR: "12" }
    const address = randomAddress()
    for (let i = 0; i < 12; i++) expect((await create(strict, "guess-" + i, address)).response.status).toBe(401)
    const limited = await create(strict, KEY, address)
    expect(limited.response.status).toBe(429)
    expect(await limited.response.json()).toEqual({ error: "rate-limited" })
    expect((await create(strict, KEY)).response.status).toBe(201)
  })

  it("lets a team behind one address make more rooms with the key, as many as RELAY_ROOMS_PER_HOUR says", async () => {
    const office = randomAddress()
    // Without a key the Worker's 12 an hour stay; with one the default is 600.
    for (let i = 0; i < 13; i++) expect((await create(locked, KEY, office)).response.status).toBe(201)
    const two = { ...locked, RELAY_ROOMS_PER_HOUR: "2" }
    const small = randomAddress()
    for (let i = 0; i < 2; i++) expect((await create(two, KEY, small)).response.status).toBe(201)
    expect((await create(two, KEY, small)).response.status).toBe(429)
    const open = { ...env, RELAY_ROOMS_PER_HOUR: "0" }
    const busy = randomAddress()
    for (let i = 0; i < 14; i++) expect((await create(open, undefined, busy)).response.status).toBe(201)
  })
})
