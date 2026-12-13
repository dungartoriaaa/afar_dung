import { SELF, evictDurableObject, runInDurableObject } from "cloudflare:test"
import { expect, it, vi } from "vitest"
import { api, env, roomStub, setup } from "./fixtures.test-support"
import worker from "./index"

it("accepts exact origins on success, API errors and WebSocket upgrades", async () => {
  const { base, phone } = await setup()
  for (const origin of ["https://phone.example", "https://second.example"]) {
    const headers = { origin, authorization: "Bearer " + phone.token, "x-afar-id": phone.id }
    const poll = await SELF.fetch("https://relay.test" + base + "/poll", { headers })
    expect(poll.status).toBe(200)
    expect(poll.headers.get("access-control-allow-origin")).toBe(origin)
    expect(poll.headers.get("vary")).toContain("Origin")
    const error = await SELF.fetch("https://relay.test" + base + "/poll", { headers: { origin } })
    expect(error.status).toBe(401)
    expect(error.headers.get("access-control-allow-origin")).toBe(origin)
    const upgrade = await SELF.fetch("https://relay.test" + base + "/ws", { headers: { origin, upgrade: "websocket" } })
    expect(upgrade.status).toBe(101)
    expect(upgrade.headers.get("access-control-allow-origin")).toBe(origin)
    upgrade.webSocket!.accept()
    upgrade.webSocket!.close()
  }
  const native = await api(base + "/poll", "GET", undefined, phone)
  expect(native.status).toBe(200)
  expect(native.headers.get("access-control-allow-origin")).toBeNull()
})

it("handles allowed preflights and refuses unlisted origins before object dispatch", async () => {
  const getByName = vi.fn(() => { throw Error("unexpected dispatch") })
  const bindings = { ...env, ROOMS: { getByName }, BUDGET: { getByName },
    ALLOWED_APP_ORIGINS: "*, https://phone.example, null" } as unknown as typeof env
  const url = "https://relay.test/v1/rooms"
  const allowed = await worker.fetch(new Request(url, { method: "OPTIONS", headers: {
    origin: "https://phone.example", "access-control-request-method": "POST",
    "access-control-request-headers": "authorization, content-type, x-afar-id"
  } }), bindings)
  expect(allowed.status).toBe(204)
  expect(allowed.headers.get("access-control-allow-origin")).toBe("https://phone.example")
  expect(allowed.headers.get("access-control-allow-methods")?.split(", ")).toEqual(["GET", "POST", "DELETE", "OPTIONS"])
  expect(allowed.headers.get("access-control-allow-headers")).toBe("authorization, content-type, x-afar-id")
  expect(Number(allowed.headers.get("access-control-max-age"))).toBeGreaterThan(0)
  for (const origin of ["", "null", "*", "https://phone.example.invalid", "http://phone.example", "https://phone.example:8443"]) {
    for (const method of ["OPTIONS", "POST"]) {
      const denied = await worker.fetch(new Request(url, { method, headers: { origin } }), bindings)
      expect(denied.status).toBe(403)
      expect(denied.headers.get("access-control-allow-origin")).toBeNull()
      expect(denied.headers.get("vary")).toContain("Origin")
    }
  }
  expect(getByName).not.toHaveBeenCalled()
})

it.each(["/index.html", "/assets/app.js", "/v10/rooms"])("returns JSON 404 for %s", async path => {
  const response = await api(path)
  expect(response.status).toBe(404)
  expect(await response.json()).toEqual({ error: "not-found" })
})

it("removes the endpoint column when a legacy room wakes and preserves member access", async () => {
  const { room, base, phone } = await setup()
  const stub = roomStub(room)
  await runInDurableObject(stub, (_, state) => {
    state.storage.sql.exec("ALTER TABLE members ADD COLUMN endpoint TEXT")
    state.storage.sql.exec("UPDATE members SET endpoint='legacy-endpoint' WHERE id='phone'")
  })
  await evictDurableObject(stub)
  expect((await api(base + "/poll", "GET", undefined, phone)).status).toBe(200)
  const columns = await runInDurableObject(stub, (_, state) =>
    state.storage.sql.exec("PRAGMA table_info(members)").toArray().map(row => row.name))
  expect(columns).not.toContain("endpoint")
})
