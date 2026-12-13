import { SELF, evictDurableObject, runInDurableObject } from "cloudflare:test"
import { describe, expect, it } from "vitest"
import type { Budget } from "./budget"
import { dayLimit, isMetered, level, roomLimit, roomsPerHour } from "./load"
import { api, budget, env, makeAuth, makeEnvelope, roomStub, setup, tallies, used } from "./fixtures.test-support"
import worker from "./index"

const poll = async (base: string, auth: { id: string; token: string }) =>
  (await api(base + "/poll", "GET", undefined, auth)).json<Record<string, unknown>>()

describe("load levels", () => {
  it("are busy from 80% and full past the limit, and a share of 0 or nothing is off", () => {
    expect(level(79, 100)).toBe("ok")
    expect(level(80, 100)).toBe("busy")
    expect(level(100, 100)).toBe("busy")
    expect(level(101, 100)).toBe("full")
    expect(roomLimit(undefined)).toBe(Infinity)
    expect(roomLimit("0")).toBe(Infinity)
    expect(roomLimit("24000")).toBe(24000)
    expect(level(1e9, roomLimit(""))).toBe("ok")
  })

  it("turn the relay's day off at 0 and count anything unreadable as full", () => {
    expect(dayLimit("0")).toBe(Infinity)
    expect(dayLimit(" 0 ")).toBe(Infinity)
    expect(dayLimit("80000")).toBe(80000)
    for (const unreadable of [undefined, "", "lots", "-1", "1.5"]) expect(dayLimit(unreadable)).toBeUndefined()
    expect(level(1e9, dayLimit("0")!)).toBe("ok")
    expect(isMetered({ DAILY_REQUEST_BUDGET: "0", ROOM_DAILY_BUDGET: "0" })).toBe(false)
    expect(isMetered({ DAILY_REQUEST_BUDGET: "0", ROOM_DAILY_BUDGET: "24000" })).toBe(true)
    expect(isMetered({ DAILY_REQUEST_BUDGET: "80000", ROOM_DAILY_BUDGET: "0" })).toBe(true)
    expect(isMetered({ DAILY_REQUEST_BUDGET: "", ROOM_DAILY_BUDGET: "0" })).toBe(true)
  })

  it("let an address make 12 rooms an hour, 600 with an access key, or as configured, 0 being no limit", () => {
    expect(roomsPerHour(undefined, false)).toBe(12)
    expect(roomsPerHour("", true)).toBe(600)
    expect(roomsPerHour("40", false)).toBe(40)
    expect(roomsPerHour("0", true)).toBe(0)
    expect(roomsPerHour("many", false)).toBe(12)
  })
})

describe("a relay of your own with no day", () => {
  it("answers polls without asking the meter, so a full meter never slows it", async () => {
    const { base, room, phone, computer } = await setup()
    expect((await api(base + "/send", "POST", makeEnvelope(room, 1), computer)).status).toBe(200)
    await used(1e9)
    const before = await tallies(room)
    const call = (bindings: typeof env) => worker.fetch(new Request("https://relay.test" + base + "/poll",
      { headers: { "x-afar-id": phone.id, authorization: "Bearer " + phone.token } }), bindings)
    expect(await (await call(env)).json()).toMatchObject({ load: "full", retryAfter: 60 })
    const free = { ...env, DAILY_REQUEST_BUDGET: "0", ROOM_DAILY_BUDGET: "0" }
    const answer = await (await call(free)).json<Record<string, unknown>>()
    expect(answer).toMatchObject({ load: "ok", share: "ok", messages: [{ rseq: expect.any(Number) }] })
    expect(answer).not.toHaveProperty("retryAfter")
    // Only the metered poll reached the meter.
    const after = await tallies(room)
    expect(after.relay!.units - (before.relay?.units ?? 1e9)).toBeLessThanOrEqual(2)
  })
})
