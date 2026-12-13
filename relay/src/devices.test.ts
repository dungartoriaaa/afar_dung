import { runInDurableObject, SELF } from "cloudflare:test"
import { describe, expect, it } from "vitest"
import { api, type Auth, makeAuth, makeEnvelope, roomStub, setup } from "./fixtures.test-support"

/**
 * Many devices on one room (docs/architecture.md, How many devices): the
 * computer's socket sends one batch with an envelope per phone, as the mod's
 * outbox does (each phone has its own key), and the room fans it out.
 */
type Frame = { t?: string; rseq: number; envelope?: { seq: number; to: string; k?: string } }

/** A signed-in socket that acknowledges every frame, as the phone does once it has handled it. */
async function connect(base: string, member: Auth, isPhone = true) {
  const response = await SELF.fetch(`https://relay.test${base}/ws`, { headers: { upgrade: "websocket" } })
  const ws = response.webSocket!
  ws.accept()
  const frames: (Frame & { at: number })[] = []
  const waiters: (() => void)[] = []
  ws.addEventListener("message", event => {
    const frame = JSON.parse(String(event.data)) as Frame
    frames.push({ ...frame, at: performance.now() })
    if (isPhone && frame.envelope) ws.send(JSON.stringify({ t: "ack", rseq: frame.rseq }))
    waiters.splice(0).forEach(wake => wake())
  })
  const until = async (test: () => boolean) => { while (!test()) await new Promise<void>(wake => waiters.push(wake)) }
  ws.send(JSON.stringify({ t: "auth", id: member.id, token: member.token }))
  await until(() => frames.some(frame => frame.t === "ready"))
  const mail = () => frames.filter(frame => frame.envelope)
  return { ws, frames, mail, until }
}

async function addPhones(base: string, computer: Auth, count: number, prefix: string) {
  const phones: Auth[] = []
  for (let i = 0; i < count; i++) {
    const phone = await makeAuth(prefix + i)
    const response = await api(base + "/devices", "POST", { deviceId: phone.id, deviceTokenHash: phone.hash }, computer)
    expect(response.status).toBe(201)
    phones.push(phone)
  }
  return phones
}

const stored = (room: string) => runInDurableObject(roomStub(room), (_instance, state) =>
  state.storage.sql.exec<{ recipient: string; n: number }>("SELECT recipient, count(*) AS n FROM mail GROUP BY recipient ORDER BY recipient").toArray())

describe("many devices on one room", () => {
  for (const count of [1, 3, 10]) {
    it(`fans each batch out to ${count} open phone(s) once, in order, storing none of it`, async () => {
      const { base, room, computer, phone } = await setup()
      const phones = [phone, ...await addPhones(base, computer, count - 1, "open-")]
      const sockets = await Promise.all(phones.map(p => connect(base, p)))
      const host = await connect(base, computer, false)
      const batches = 20
      const sentAt: number[] = []
      try {
        for (let seq = 1; seq <= batches; seq++) {
          sentAt[seq] = performance.now()
          host.ws.send(JSON.stringify(phones.map(p => makeEnvelope(room, seq, p.id))))
          await host.until(() => host.frames.filter(f => f.t === "stored").length >= seq * count)
        }
        for (const socket of sockets) await socket.until(() => socket.mail().length >= batches)
        for (const socket of sockets) expect(socket.mail().map(f => f.envelope!.seq)).toEqual(Array.from({ length: batches }, (_, i) => i + 1))
        expect(await stored(room)).toEqual([])
        const delays = sockets.flatMap(s => s.mail().map(f => f.at - sentAt[f.envelope!.seq]!)).sort((a, b) => a - b)
        console.log(JSON.stringify({ phones: count, batches, p50: delays[Math.floor(delays.length / 2)], p95: delays[Math.floor(delays.length * 0.95)] }))
      } finally { for (const s of [...sockets, host]) s.ws.close() }
    })
  }

  it("stores a row per message for every closed phone it is addressed to, so live rows go only to open phones", async () => {
    const { base, room, computer, phone } = await setup()
    const closed = await addPhones(base, computer, 2, "closed-")
    const open = await connect(base, phone)
    try {
      // What the mod sent before 2026-12-09 while any phone was open: every live row to every phone.
      for (let seq = 1; seq <= 5; seq++) await api(base + "/send", "POST", [phone, ...closed].map(p => makeEnvelope(room, seq, p.id)), computer)
      await open.until(() => open.mail().length >= 5)
      expect(await stored(room)).toEqual(closed.map(p => ({ recipient: p.id, n: 5 })))
      // Now: live rows to the open phone only. Nothing more is stored.
      for (let seq = 6; seq <= 10; seq++) await api(base + "/send", "POST", [makeEnvelope(room, seq, phone.id)], computer)
      await open.until(() => open.mail().length >= 10)
      expect(await stored(room)).toEqual(closed.map(p => ({ recipient: p.id, n: 5 })))
    } finally { open.ws.close() }
  })

  it("gives a decision to every phone, open or closed, takes the first answer and clears it everywhere", async () => {
    const { base, room, computer, phone } = await setup()
    const phones = [phone, ...await addPhones(base, computer, 7, "open-")]
    const closed = await addPhones(base, computer, 2, "closed-")
    const sockets = await Promise.all(phones.map(p => connect(base, p)))
    try {
      const decision = (seq: number, to: string) => ({ ...makeEnvelope(room, seq, to), k: "d" })
      await api(base + "/send", "POST", [...phones, ...closed].map(p => decision(1, p.id)), computer)
      for (const socket of sockets) await socket.until(() => socket.mail().length >= 1)
      // Two phones answer; both reach the computer, which takes the first (mirror/approvals.ts).
      const answer = (from: Auth) => ({ ...makeEnvelope(room, 100, "computer"), from: from.id })
      expect((await api(base + "/send", "POST", answer(phones[0]!), phones[0])).status).toBe(200)
      expect((await api(base + "/send", "POST", answer(phones[1]!), phones[1])).status).toBe(200)
      const poll = await (await api(base + "/poll?after=0", "GET", undefined, computer)).json<{ messages: Frame[] }>()
      expect(poll.messages.map(m => m.envelope && (m.envelope as unknown as { from: string }).from)).toEqual([phones[0]!.id, phones[1]!.id])
      await api(base + "/send", "POST", [...phones, ...closed].map(p => decision(2, p.id)), computer)
      for (const socket of sockets) await socket.until(() => socket.mail().length >= 2)
      for (const socket of sockets) expect(socket.mail().map(f => [f.envelope!.seq, f.envelope!.k])).toEqual([[1, "d"], [2, "d"]])
      // A closed phone finds both when it opens.
      const late = await connect(base, closed[0]!)
      try {
        await late.until(() => late.mail().length >= 2)
        expect(late.mail().map(f => f.envelope!.seq)).toEqual([1, 2])
      } finally { late.ws.close() }
    } finally { for (const s of sockets) s.ws.close() }
  })
})
