import { evictDurableObject, runInDurableObject, SELF } from "cloudflare:test"
import { describe, expect, it } from "vitest"
import { api, type Auth, makeEnvelope, roomStub, settleNow, setup } from "./fixtures.test-support"

type Frame = { t?: string; rseq: number; ticketId?: string; envelope?: { seq: number; k?: string } }

/** A signed-in socket that collects every frame it is sent. */
async function connect(base: string, member: Auth, after?: number) {
  const response = await SELF.fetch(`https://relay.test${base}/ws`, { headers: { upgrade: "websocket" } })
  const ws = response.webSocket!
  ws.accept()
  const frames: Frame[] = []
  const waiters: (() => void)[] = []
  ws.addEventListener("message", event => {
    frames.push(JSON.parse(String(event.data)))
    waiters.splice(0).forEach(wake => wake())
  })
  const closed = new Promise<CloseEvent>(resolve => ws.addEventListener("close", resolve, { once: true }))
  /** Resolves once `count` frames other than ready have come. */
  const received = async (count: number) => {
    while (frames.filter(frame => frame.t !== "ready").length < count) await new Promise<void>(wake => waiters.push(wake))
    return frames.filter(frame => frame.t !== "ready")
  }
  ws.send(JSON.stringify({ t: "auth", id: member.id, token: member.token, ...(after !== undefined && { after }) }))
  await new Promise<void>(wake => { const check = () => frames.some(f => f.t === "ready") ? wake() : waiters.push(check); check() })
  return { ws, frames, received, closed }
}

const rows = (room: string, query: string) =>
  runInDurableObject(roomStub(room), (_instance, state) => state.storage.sql.exec(query).toArray())
const held = (room: string) => runInDurableObject(roomStub(room), instance =>
  [...(instance as unknown as { held: Map<string, { rseq: number }[]> }).held.values()].flat().map(item => item.rseq))
const send = async (base: string, from: Auth, body: unknown) => (await api(base + "/send", "POST", body, from)).json()

describe("live delivery", () => {
  it("sends a phone with an open socket its mail at once, stores none of it and forgets it on the ACK", async () => {
    const { base, room, computer, phone } = await setup()
    const socket = await connect(base, phone)
    try {
      const receipts = await send(base, computer, [makeEnvelope(room, 1), makeEnvelope(room, 2), makeEnvelope(room, 3)])
      expect(receipts).toEqual([1, 2, 3].map(seq => ({ t: "stored", from: "computer", seq, rseq: seq })))
      expect((await socket.received(3)).map(frame => frame.envelope?.seq)).toEqual([1, 2, 3])
      expect(await rows(room, "SELECT rseq FROM mail")).toEqual([])
      // Marked once, so a room that stops now reports the held mail lost.
      expect(await rows(room, "SELECT live FROM members WHERE id='phone'")).toEqual([{ live: 1 }])
      expect(await held(room)).toEqual([1, 2, 3])
      socket.ws.send(JSON.stringify({ t: "ack", rseq: 3 }))
      await expect.poll(() => held(room)).toEqual([])
      await settleNow(room)
      expect(await rows(room, "SELECT live FROM members WHERE id='phone'")).toEqual([{ live: 0 }])
      expect(await rows(room, "SELECT rseq FROM mail")).toEqual([])
    } finally { socket.ws.close() }
  })

  it("stores a decision even for an open socket, and everything a phone sends", async () => {
    const { base, room, computer, phone } = await setup()
    const socket = await connect(base, phone)
    try {
      await send(base, computer, [makeEnvelope(room, 1), { ...makeEnvelope(room, 2), k: "d" }])
      expect((await socket.received(2)).map(frame => frame.envelope)).toEqual([makeEnvelope(room, 1), { ...makeEnvelope(room, 2), k: "d" }])
      expect(await rows(room, "SELECT recipient,rseq,k FROM mail")).toEqual([{ recipient: "phone", rseq: 2, k: "d" }])
      expect(await send(base, phone, makeEnvelope(room, 7, "computer"))).toEqual({ t: "stored", from: "phone", seq: 7, rseq: 1 })
      expect(await rows(room, "SELECT recipient,rseq FROM mail WHERE recipient='computer'")).toEqual([{ recipient: "computer", rseq: 1 }])
      socket.ws.send(JSON.stringify({ t: "ack", rseq: 2 }))
      await expect.poll(() => rows(room, "SELECT rseq FROM mail WHERE recipient='phone'")).toEqual([])
    } finally { socket.ws.close() }
  })

  it("stores what a closed socket had not acknowledged and gives it to the next one in order, then goes live again", async () => {
    const { base, room, computer, phone } = await setup()
    const first = await connect(base, phone)
    await send(base, computer, [makeEnvelope(room, 1), makeEnvelope(room, 2)])
    await first.received(2)
    first.ws.close(1000, "hidden")
    await expect.poll(() => rows(room, "SELECT rseq FROM mail ORDER BY rseq")).toEqual([{ rseq: 1 }, { rseq: 2 }])
    // Stored while no socket is open.
    await send(base, computer, makeEnvelope(room, 3))
    const next = await connect(base, phone)
    try {
      expect((await next.received(3)).map(frame => frame.rseq)).toEqual([1, 2, 3])
      await send(base, computer, makeEnvelope(room, 4))
      expect((await next.received(4)).at(-1)).toMatchObject({ rseq: 4, envelope: { seq: 4 } })
      expect(await rows(room, "SELECT rseq FROM mail ORDER BY rseq")).toEqual([{ rseq: 1 }, { rseq: 2 }, { rseq: 3 }])
      next.ws.send(JSON.stringify({ t: "ack", rseq: 4 }))
      await expect.poll(() => rows(room, "SELECT rseq FROM mail")).toEqual([])
    } finally { next.ws.close() }
  })

  it("gives a second socket of the same phone what the first was given from storage, in order, then live mail", async () => {
    const { base, room, computer, phone } = await setup()
    const first = await connect(base, phone)
    await send(base, computer, makeEnvelope(room, 1))
    await first.received(1)
    const second = await connect(base, phone)
    try {
      expect((await second.received(1))[0]).toMatchObject({ rseq: 1 })
      expect(await rows(room, "SELECT rseq FROM mail")).toEqual([{ rseq: 1 }])
      await send(base, computer, makeEnvelope(room, 2))
      expect((await second.received(2))[1]).toMatchObject({ rseq: 2 })
      expect(await rows(room, "SELECT rseq FROM mail")).toEqual([{ rseq: 1 }])
      second.ws.send(JSON.stringify({ t: "ack", rseq: 2 }))
      await expect.poll(() => rows(room, "SELECT rseq FROM mail")).toEqual([])
      await expect.poll(() => held(room)).toEqual([])
    } finally { first.ws.close(); second.ws.close() }
  })

  it("stores what a slow phone has not acknowledged after the hold, and sends it the next page only after its ACK", async () => {
    const { base, room, computer, phone } = await setup()
    const socket = await connect(base, phone)
    try {
      await send(base, computer, makeEnvelope(room, 1))
      await socket.received(1)
      await settleNow(room)
      expect(await rows(room, "SELECT rseq FROM mail")).toEqual([{ rseq: 1 }])
      await send(base, computer, makeEnvelope(room, 2))
      expect(await rows(room, "SELECT rseq FROM mail ORDER BY rseq")).toEqual([{ rseq: 1 }, { rseq: 2 }])
      expect(socket.frames.filter(frame => frame.rseq === 2)).toEqual([])
      socket.ws.send(JSON.stringify({ t: "ack", rseq: 1 }))
      expect((await socket.received(2))[1]).toMatchObject({ rseq: 2 })
      // Caught up again: the next one is live.
      await send(base, computer, makeEnvelope(room, 3))
      expect((await socket.received(3))[2]).toMatchObject({ rseq: 3 })
      expect(await rows(room, "SELECT rseq FROM mail")).toEqual([{ rseq: 2 }])
    } finally { socket.ws.close() }
  })

  it("after a room stops with mail held, reports it lost so the phone asks for the present again", async () => {
    const { base, room, computer, phone } = await setup()
    const socket = await connect(base, phone)
    await send(base, computer, [makeEnvelope(room, 1), { ...makeEnvelope(room, 2), k: "d" }])
    await socket.received(2)
    // A deploy or a crash: memory and sockets are gone.
    await runInDurableObject(roomStub(room), (_instance, state) => state.abort("stopped")).catch(() => {})
    await socket.closed
    const page = await (await api(base + "/poll", "GET", undefined, phone)).json<{ notices: Frame[]; messages: Frame[] }>()
    // The stored decision first, then the loss: rseq 1000 is the end of the block the room had reserved.
    expect(page).toMatchObject({ notices: [], messages: [{ rseq: 2, envelope: { seq: 2, k: "d" } }] })
    await send(base, phone, { t: "ack", rseq: 2 })
    expect(await (await api(base + "/poll", "GET", undefined, phone)).json())
      .toMatchObject({ notices: [{ t: "evicted", rseq: 1000 }], messages: [] })
    expect(await rows(room, "SELECT live FROM members WHERE id='phone'")).toEqual([{ live: 0 }])
    // New mail is numbered after the loss and arrives after it.
    expect(await send(base, computer, makeEnvelope(room, 3))).toMatchObject({ rseq: 1001 })
  })

  it("never numbers two messages alike after a wake: the rest of the reserved block is skipped", async () => {
    const { base, room, computer, phone } = await setup()
    expect(await send(base, computer, makeEnvelope(room, 1))).toMatchObject({ rseq: 1 })
    await evictDurableObject(roomStub(room))
    expect(await send(base, computer, makeEnvelope(room, 2))).toMatchObject({ rseq: 1001 })
    expect(await rows(room, "SELECT last FROM members WHERE id='phone'")).toEqual([{ last: 2000 }])
    const page = await (await api(base + "/poll", "GET", undefined, phone)).json<{ messages: Frame[] }>()
    expect(page.messages.map(frame => frame.rseq)).toEqual([1, 1001])
  })

  it("stores held mail past the room's memory allowance", async () => {
    const { base, room, computer, phone } = await setup()
    const socket = await connect(base, phone)
    try {
      const big = (seq: number) => makeEnvelope(room, seq, "phone", "x".repeat(200_000))
      // 2 MiB: the eleventh takes the room past it, and all eleven are stored.
      for (let seq = 1; seq <= 11; seq++) await send(base, computer, big(seq))
      await socket.received(11)
      expect(await held(room)).toEqual([])
      expect(await rows(room, "SELECT count(*) AS n FROM mail")).toEqual([{ n: 11 }])
    } finally { socket.ws.close() }
  })

  // Review of 2026-12-08: a live socket kept its flag while stored mail after its
  // cursor had not been sent, so the next push moved the cursor past that mail and
  // the cumulative ACK deleted it with no eviction notice.
  const pause = () => new Promise(resolve => setTimeout(resolve, 150))

  it("gives the computer's socket a hello stored while a frame was in flight, before a later push", async () => {
    const { base, room, computer, phone } = await setup()
    const ticketId = crypto.randomUUID()
    expect((await api(base + "/tickets", "POST", { ticketId, expiresAt: Date.now() + 90_000 }, computer)).status).toBe(201)
    const host = await connect(base, computer)
    try {
      // Stored and pushed live; not acknowledged yet.
      await send(base, phone, makeEnvelope(room, 1, "computer"))
      await host.received(1)
      // A second phone pairs: its hello is stored while the socket has a frame in flight.
      expect((await api("/v1/tickets/" + ticketId + "/hello", "POST", { sealed: "hello-ct" })).status).toBe(201)
      await send(base, phone, makeEnvelope(room, 2, "computer"))
      const got = await host.received(3)
      expect(got.map(frame => [frame.t ?? "envelope", frame.rseq])).toEqual([["envelope", 1], ["hello", 2], ["envelope", 3]])
      host.ws.send(JSON.stringify({ t: "ack", rseq: 3 }))
      await expect.poll(() => rows(room, "SELECT rseq FROM mail WHERE recipient='computer'")).toEqual([])
    } finally { host.ws.close() }
  })

  it("gets a pairing hello to a computer socket that acknowledges cumulatively whatever it was given", async () => {
    const { base, room, computer, phone } = await setup()
    const ticketId = crypto.randomUUID()
    expect((await api(base + "/tickets", "POST", { ticketId, expiresAt: Date.now() + 90_000 }, computer)).status).toBe(201)
    const host = await connect(base, computer)
    try {
      await send(base, phone, makeEnvelope(room, 1, "computer"))
      await pause()
      expect((await api("/v1/tickets/" + ticketId + "/hello", "POST", { sealed: "hello-ct" })).status).toBe(201)
      await send(base, phone, makeEnvelope(room, 2, "computer"))
      await pause()
      // As the computer does: acknowledge the highest number received, until nothing new comes.
      for (let round = 0; round < 5; round++) {
        host.ws.send(JSON.stringify({ t: "ack", rseq: Math.max(0, ...host.frames.map(frame => frame.rseq ?? 0)) }))
        await pause()
      }
      expect(host.frames.some(frame => frame.t === "hello" && frame.ticketId === ticketId)).toBe(true)
    } finally { host.ws.close() }
  })

  it("gives a phone's live socket a decision stored while its other socket was paging, before a later push", async () => {
    const { base, room, computer, phone } = await setup()
    await send(base, computer, Array.from({ length: 16 }, (_, i) => makeEnvelope(room, i + 1)))
    const a = await connect(base, phone, 0)
    await a.received(16)
    a.ws.send(JSON.stringify({ t: "ack", rseq: 16 }))
    await pause()
    // Live to a, not acknowledged yet.
    await send(base, computer, Array.from({ length: 24 }, (_, i) => makeEnvelope(room, i + 17)))
    await a.received(40)
    // A reconnect of the same phone: what a holds is stored, and b gets it a page at a time.
    const b = await connect(base, phone, 16)
    await b.received(16)
    const decision = await send(base, computer, { ...makeEnvelope(room, 41), k: "d" }) as { rseq: number }
    await pause()
    b.ws.close(1000, "gone")
    await pause()
    const next = await send(base, computer, makeEnvelope(room, 42)) as { rseq: number }
    const got = (await a.received(42)).map(frame => frame.rseq)
    expect(got.slice(-2)).toEqual([decision.rseq, next.rseq])
    a.ws.send(JSON.stringify({ t: "ack", rseq: next.rseq }))
    await expect.poll(() => rows(room, "SELECT rseq FROM mail WHERE recipient='phone'")).toEqual([])
    a.ws.close()
  })
})
