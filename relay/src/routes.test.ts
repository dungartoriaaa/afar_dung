import { SELF, runInDurableObject } from "cloudflare:test"
import { describe, expect, it, vi } from "vitest"
import { api, env, makeAuth, makeEnvelope, roomStub, setup, used } from "./fixtures.test-support"

const ticketId = () => crypto.randomUUID()
const pairPath = (ticket: string) => "/v1/tickets/" + ticket

describe("pairing mailboxes", () => {
  it("routes a single anonymous hello to the correct host and keeps its sealed reply until the ticket expires", async () => {
    const { room, base, computer, phone } = await setup()
    const other = await setup()
    const key = ticketId()
    const ticket = { ticketId: key, expiresAt: Date.now() + 90_000 }
    expect((await api(base + "/tickets", "POST", ticket, phone)).status).toBe(403)
    expect((await api(base + "/tickets", "POST", ticket, computer)).status).toBe(201)
    expect((await api(other.base + "/tickets", "POST", ticket, other.computer)).status).toBe(409)
    const path = pairPath(key)
    expect(await (await api(path + "/reply")).json()).toEqual({ sealed: null })
    expect((await api(path + "/reply", "POST", { sealed: "reply" }, computer)).status).toBe(409)
    const pending = api(base + "/poll?wait=3", "GET", undefined, computer)
    expect((await api(path + "/hello", "POST", { sealed: "hello-ct" })).status).toBe(201)
    expect((await api(path + "/hello", "POST", { sealed: "second" })).status).toBe(409)
    expect(await (await pending).json()).toMatchObject({
      messages: [{ t: "hello", ticketId: key, sealed: "hello-ct" }]
    })
    const waiting = api(path + "/reply?wait=3")
    expect((await api(path + "/reply", "POST", { sealed: "reply" })).status).toBe(401)
    expect((await api(path + "/reply", "POST", { sealed: "reply" }, phone)).status).toBe(403)
    expect((await api(path + "/reply", "POST", { sealed: "reply" }, other.computer)).status).toBe(401)
    expect((await api(path + "/reply", "POST", { sealed: "reply-ct" }, computer)).status).toBe(200)
    expect(await (await waiting).json()).toEqual({ sealed: "reply-ct" })
    // A phone that lost that response on a weak network reads the same reply again.
    expect(await (await api(path + "/reply?wait=3")).json()).toEqual({ sealed: "reply-ct" })
    expect((await api(path + "/hello", "POST", { sealed: "late" })).status).toBe(404)
    const slots = [ticketId(), ticketId(), ticketId()]
    for (const value of slots) {
      expect((await api(base + "/tickets", "POST", { ticketId: value, expiresAt: Date.now() + 60_000 }, computer)).status).toBe(201)
    }
    await runInDurableObject(roomStub(room), (_, state) => {
      expect(state.storage.sql.exec("SELECT count(*) AS n FROM mail WHERE ticket=?", key).one().n).toBe(0)
      state.storage.sql.exec("UPDATE tickets SET expires=0 WHERE id=?", key)
    })
    expect((await api(path + "/reply")).status).toBe(404)
  })

  it("stores only routing metadata and sealed data from pairing bodies", async () => {
    const { room, base, computer, phone } = await setup()
    const key = ticketId(), expires = Date.now() + 60_000
    const extra = { title: "private title", prompt: "private prompt", token: phone.token }
    expect((await api(base + "/tickets", "POST", { ticketId: key, expiresAt: expires, ...extra }, computer)).ok).toBe(true)
    expect((await api(pairPath(key) + "/hello", "POST", { sealed: "sealed-hello", ...extra })).ok).toBe(true)
    expect((await api(pairPath(key) + "/reply", "POST", { sealed: "sealed-reply", ...extra }, computer)).ok).toBe(true)
    const rows = await runInDurableObject(roomStub(room), (_, state) => ({
      identity: state.storage.sql.exec("SELECT * FROM identity").one(),
      ticket: state.storage.sql.exec("SELECT * FROM tickets").one(),
      hello: state.storage.sql.exec("SELECT * FROM mail").one(),
      phone: state.storage.sql.exec("SELECT * FROM members WHERE id='phone'").one()
    }))
    expect(rows.identity).toEqual({ room })
    expect(rows.ticket).toEqual({ id: key, expires, active: 1, hello: 1, reply: "sealed-reply", consumed: 0 })
    expect(rows.hello).toEqual({ arrival: expect.any(Number), rseq: 1, recipient: "computer", sender: null, ticket: key,
      seq: null, iv: null, ct: "sealed-hello", expires, bytes: expect.any(Number), k: null })
    expect(rows.phone).toEqual({ id: "phone", hash: expect.any(ArrayBuffer), lost: 0, last: 0, live: 0 })
    const directory = await runInDurableObject(env.BUDGET.getByName("global"), (_, state) =>
      state.storage.sql.exec("SELECT * FROM directory WHERE ticket=?", key).one())
    expect(directory).toEqual({ ticket: key, room, expires })
  })

  it("enforces expiry, open-ticket cap, wait bounds and the strict hello byte limit", async () => {
    const { room, base, computer } = await setup()
    const open = (key: string, expiresAt: number) => api(base + "/tickets", "POST", { ticketId: key, expiresAt }, computer)
    expect((await open(ticketId(), Date.now() - 1)).status).toBe(400)
    // The computer asks for 3 minutes for a QR and 10 for a link; up to 12 allows for its clock running fast.
    expect((await open(ticketId(), Date.now() + 721_000)).status).toBe(400)
    const key = ticketId()
    expect((await open(key, Date.now() + 60_000)).status).toBe(201)
    for (const value of [ticketId(), ticketId()]) expect((await open(value, Date.now() + 600_000)).status).toBe(201)
    expect((await open(ticketId(), Date.now() + 60_000)).status).toBe(409)
    const path = pairPath(key)
    expect((await api(path + "/reply?wait=26")).status).toBe(400)
    expect((await api(path + "/hello", "POST", { sealed: "a".repeat(4083) })).status).toBe(413)
    expect((await api(path + "/hello", "POST", { sealed: "a".repeat(4082) })).status).toBe(201)
    await runInDurableObject(roomStub(room), (_, state) => {
      state.storage.sql.exec("UPDATE tickets SET expires=0 WHERE id=?", key)
    })
    expect((await api(path + "/reply")).status).toBe(404)
    expect((await api(path + "/hello", "POST", { sealed: "opaque" })).status).toBe(404)
    expect((await open(ticketId(), Date.now() + 60_000)).status).toBe(201)
  })

  it("limits anonymous hello attempts across ticket ids by source IP", async () => {
    const hello = (ip: string) => SELF.fetch("https://relay.test" + pairPath(ticketId()) + "/hello", {
      method: "POST", headers: { "CF-Connecting-IP": ip }, body: '{"sealed":"test"}'
    })
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now())
    try {
      for (let i = 0; i < 12; i++) expect((await hello("192.0.2.8")).status).toBe(404)
      expect((await hello("192.0.2.8")).status).toBe(429)
      expect((await hello("192.0.2.9")).status).toBe(404)
    } finally { clock.mockRestore() }
  })
})

it("limits room creation per source address per UTC hour, counting an IPv6 /64 as one address", async () => {
  const create = async (address: string) => {
    const { hash } = await makeAuth("computer")
    return (await api("/v1/rooms", "POST", { computerTokenHash: hash }, undefined, address)).status
  }
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2026, 11, 8, 10, 0))
  try {
    for (let i = 1; i <= 12; i++) expect(await create("2001:db8:7:1::" + i.toString(16))).toBe(201)
    expect(await create("2001:db8:7:1:ffff::9")).toBe(429)
    expect(await create("2001:db8:7:2::1")).toBe(201)
    expect(await create("192.0.2.30")).toBe(201)
    clock.mockReturnValue(Date.UTC(2026, 11, 8, 10, 59, 59))
    expect(await create("2001:db8:7:1::1")).toBe(429)
    clock.mockReturnValue(Date.UTC(2026, 11, 8, 11, 0))
    expect(await create("2001:db8:7:1::1")).toBe(201)
  } finally { clock.mockRestore() }
})

it("returns 404 for both retired push routes", async () => {
  const { base, computer, phone } = await setup()
  expect((await api(base + "/devices/phone/push", "PUT", {}, phone)).status).toBe(404)
  expect((await api(base + "/push", "POST", {}, computer)).status).toBe(404)
})

it("gates new pairings above budget, slows polls, keeps a live socket working, and resets at UTC midnight", async () => {
  const { room, base, computer, phone } = await setup()
  const res = await SELF.fetch("https://relay.test" + base + "/ws", { headers: { upgrade: "websocket" } })
  const ws = res.webSocket!
  ws.accept()
  const next = () => new Promise<unknown>(resolve => ws.addEventListener("message", event => {
    resolve(JSON.parse(event.data as string))
  }, { once: true }))
  try {
    const ready = next()
    ws.send(JSON.stringify({ t: "auth", id: phone.id, token: phone.token }))
    expect(await ready).toEqual({ t: "ready" })
    await used(80_000)
    const hash = (await makeAuth("computer")).hash
    const busy = await api("/v1/rooms", "POST", { computerTokenHash: hash })
    expect(busy.status).toBe(503)
    expect(await busy.json()).toEqual({ error: "relay-busy" })
    expect((await api(base + "/tickets", "POST", { ticketId: ticketId(), expiresAt: Date.now() + 60_000 }, computer)).status).toBe(503)
    expect(await (await api(base + "/poll", "GET", undefined, phone)).json()).toMatchObject({ retryAfter: 60 })
    const delivery = next()
    expect((await api(base + "/send", "POST", makeEnvelope(room, 1), computer)).status).toBe(200)
    expect(await delivery).toMatchObject({ envelope: { seq: 1 } })
    await used(80_000, undefined, 0, -1)
    expect((await api("/v1/rooms", "POST", { computerTokenHash: hash })).status).toBe(201)
  } finally { ws.close() }
})

