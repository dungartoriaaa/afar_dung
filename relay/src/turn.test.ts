import { createScheduledController, evictDurableObject, runInDurableObject, SELF } from "cloudflare:test"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { api, type Auth, env, makeAuth, roomStub, setup, tallies } from "./fixtures.test-support"
import worker from "./index"

const iceServers = [{ urls: ["turns:turn.cloudflare.com:443"], username: "temporary", credential: "temporary-password" }]
const budget = () => env.BUDGET.getByName("global")
const analytics = (bytes: number) => ({ data: { viewer: { accounts: [{
  callsTurnUsageAdaptiveGroups: [{ sum: { egressBytes: bytes } }]
}] } } })

function providers() {
  const usage = vi.fn((): unknown => analytics(0))
  const mint = vi.fn(async () => Response.json({ iceServers }, { status: 201 }))
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    expect(init?.method).toBe("POST")
    expect(init?.redirect).toBe("error")
    const token = new Headers(init?.headers).get("authorization")
    const data = JSON.parse(String(init?.body))
    if (url === "https://api.cloudflare.com/client/v4/graphql") {
      expect(token).toBe("Bearer test-analytics")
      expect(data.query).toContain("sum { egressBytes }")
      expect(data.query).toContain("callsTurnUsageAdaptiveGroups")
      expect(data.variables).toEqual({ account: "test-account", first: data.variables.today.slice(0, 8) + "01",
        today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) })
      return Response.json(usage())
    }
    expect(url).toBe("https://rtc.live.cloudflare.com/v1/turn/keys/test-key/credentials/generate-ice-servers")
    expect(token).toBe("Bearer test-credentials")
    expect(data).toEqual({ ttl: 3600 })
    return mint()
  })
  return { usage, mint }
}

const sample = (time = Date.now()) => worker.scheduled(createScheduledController({ scheduledTime: time }), env)
const issue = (base: string, auth?: Auth) => api(base + "/turn", "POST", undefined, auth)

async function connect(base: string, auth: Auth) {
  const response = await SELF.fetch("https://relay.test" + base + "/ws", { headers: { upgrade: "websocket" } })
  const ws = response.webSocket!
  ws.accept()
  const ready = new Promise(resolve => ws.addEventListener("message", e => resolve(JSON.parse(String(e.data))), { once: true }))
  ws.send(JSON.stringify({ t: "auth", id: auth.id, token: auth.token }))
  expect(await ready).toEqual({ t: "ready" })
  return ws
}

beforeEach(async () => {
  await runInDurableObject(budget(), (_, state) => { state.storage.sql.exec("DELETE FROM turn_usage") })
})
afterEach(() => { vi.restoreAllMocks() })

it("mints one-hour credentials only for members of a room with an authenticated computer connected", async () => {
  const { mint } = providers()
  await sample()
  const { base, computer, phone } = await setup()
  expect((await issue(base)).status).toBe(401)
  expect((await issue(base, await makeAuth("computer"))).status).toBe(401)
  const phoneSocket = await connect(base, phone)
  const pending = await SELF.fetch("https://relay.test" + base + "/ws", { headers: { upgrade: "websocket" } })
  pending.webSocket!.accept()
  try {
    expect((await issue(base, computer)).status).toBe(409)
    expect(mint).not.toHaveBeenCalled()
    const host = await connect(base, computer)
    try {
      for (const member of [phone, computer]) {
        const res = await issue(base, member)
        expect(res.status).toBe(200)
        expect(res.headers.get("cache-control")).toBe("no-store")
        expect(await res.json()).toEqual({ iceServers })
      }
      expect((await api(base + "/devices/phone", "DELETE", undefined, computer)).status).toBe(200)
      expect((await issue(base, phone)).status).toBe(401)
      expect(mint).toHaveBeenCalledTimes(2)
    } finally { host.close() }
  } finally { pending.webSocket!.close(); phoneSocket.close() }
})

it("shares four requests per minute across members and keeps the limit through hibernation", async () => {
  const { mint } = providers()
  await sample()
  const { base, room, computer, phone } = await setup()
  const host = await connect(base, computer)
  try {
    const responses = await Promise.all([phone, computer, phone, computer, phone].map(member => issue(base, member)))
    expect(responses.map(r => r.status).sort()).toEqual([200, 200, 200, 200, 429])
    await Promise.all(responses.map(response => response.text()))
    await evictDurableObject(roomStub(room))
    expect((await issue(base, computer)).status).toBe(429)
    expect(mint).toHaveBeenCalledTimes(4)
    const other = await setup()
    const otherHost = await connect(other.base, other.computer)
    try {
      expect((await issue(other.base, phone)).status).toBe(401)
      expect((await issue(other.base, other.phone)).status).toBe(200)
    } finally { otherHost.close() }
    await runInDurableObject(roomStub(room), (_, state) => { state.storage.sql.exec("UPDATE turn_rate SET issued=issued-60000") })
    expect((await issue(base, phone)).status).toBe(200)
  } finally { host.close() }
})

it("limits TURN requests per source address per minute before they reach a room", async () => {
  const { mint } = providers()
  await sample()
  const { base, computer } = await setup()
  const host = await connect(base, computer)
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now())
  try {
    for (let i = 0; i < 12; i++) expect((await api(base + "/turn", "POST", undefined, undefined, "192.0.2.40")).status).toBe(401)
    expect((await api(base + "/turn", "POST", undefined, computer, "192.0.2.40")).status).toBe(429)
    expect((await api(base + "/turn", "POST", undefined, computer, "192.0.2.41")).status).toBe(200)
    expect(mint).toHaveBeenCalledTimes(1)
  } finally { clock.mockRestore(); host.close() }
})

it("withholds an in-flight credential when analytics pauses issuance and counts its budget checks", async () => {
  const { mint, usage } = providers()
  await sample()
  const { base, computer } = await setup()
  const host = await connect(base, computer)
  // Wait for the authenticated socket's background budget charge before measuring new requests.
  const units = async () => (await tallies()).relay!.units
  mint.mockImplementationOnce(async () => {
    usage.mockReturnValue(analytics(800_000_000_000))
    await sample()
    return Response.json({ iceServers })
  })
  try {
    const before = await units()
    const stopped = await issue(base, computer)
    expect(stopped.status).toBe(503)
    expect(await stopped.json()).toEqual({ error: "turn-paused" })
    // Two normal dispatches, two TURN checks and the scheduled sample write, and
    // one report of the rows the room wrote if this request took it past twenty.
    expect(await units() - before).toBeGreaterThanOrEqual(5)
    expect(await units() - before).toBeLessThanOrEqual(6)
  } finally { host.close() }
})

it("latches the stop across lower samples and retries, then opens on a fresh sample in the next UTC month", async () => {
  const { usage, mint } = providers()
  const { base, computer } = await setup()
  const host = await connect(base, computer)
  const last = Date.UTC(2026, 11, 31, 23, 59)
  const next = Date.UTC(2027, 0, 1)
  const clock = vi.spyOn(Date, "now").mockReturnValue(last)
  const paused = async () => {
    const res = await issue(base, computer)
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: "turn-paused" })
  }
  try {
    await paused()
    usage.mockReturnValue(analytics(800_000_000_001))
    await sample()
    await paused()
    usage.mockReturnValue(analytics(1))
    await sample()
    await evictDurableObject(budget())
    await paused()
    clock.mockReturnValue(next)
    await paused()
    await sample()
    await sample(last)
    expect((await issue(base, computer)).status).toBe(200)
    expect(mint).toHaveBeenCalledTimes(1)
  } finally { host.close() }
})

it("refuses credentials with stale or malformed analytics and hides upstream error bodies", async () => {
  const { mint, usage } = providers()
  const { base, computer } = await setup()
  const host = await connect(base, computer)
  try {
    await sample(Date.now() - 26 * 3_600_000)
    usage.mockReturnValue({ errors: [{ message: "provider detail" }], ...analytics(0) })
    await expect(sample()).rejects.toThrow("turn-provider-error")
    usage.mockReturnValue({ data: { viewer: { accounts: [] } } })
    await expect(sample()).rejects.toThrow("turn-provider-error")
    expect((await issue(base, computer)).status).toBe(503)
    expect(mint).not.toHaveBeenCalled()
    usage.mockReturnValue({ data: { viewer: { accounts: [{ callsTurnUsageAdaptiveGroups: [] }] } } })
    await sample()
    mint.mockResolvedValue(new Response("provider detail", { status: 403 }))
    const res = await issue(base, computer)
    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({ error: "turn-provider-error" })
  } finally { host.close() }
})
