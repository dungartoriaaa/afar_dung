import { runDurableObjectAlarm, runInDurableObject, SELF } from "cloudflare:test"
import { describe, expect, it } from "vitest"
import { api, type Auth, budget, makeEnvelope, roomStub, settleNow, setup } from "./fixtures.test-support"

/**
 * Rows written per operation, as the SQL cursors report them (what Cloudflare
 * bills against the free day's 100,000), for the room and the meter, alarms
 * included (one row each). Before 2026-12-08 a stored message wrote 6 rows (its
 * queue row, three indexes and the totals trigger, plus the recipient's counter)
 * and 2 more when acknowledged or expired, live or not, and every request wrote
 * 1 in the meter.
 */
type Part = "room" | "meter"
const tally: Record<Part, number> = { room: 0, meter: 0 }
const cursors: [Part, SqlStorageCursor<Record<string, SqlStorageValue>>][] = []

async function watch(stub: DurableObjectStub, part: Part) {
  await runInDurableObject(stub, (_instance, state) => {
    const sql = state.storage.sql as SqlStorage & { watched?: true }
    if (sql.watched) return
    sql.watched = true
    const exec = sql.exec.bind(sql)
    sql.exec = ((query: string, ...bindings: SqlStorageValue[]) => {
      const cursor = exec(query, ...bindings)
      cursors.push([part, cursor])
      return cursor
    }) as typeof sql.exec
    const setAlarm = state.storage.setAlarm.bind(state.storage)
    state.storage.setAlarm = (time, options) => { tally[part]++; return setAlarm(time, options) }
  })
}

function settle() {
  for (const [part, cursor] of cursors.splice(0)) tally[part] += cursor.rowsWritten
}

/** Rows the room and the meter wrote while `work` runs and the room finishes after it. */
async function rowsOf(work: () => Promise<unknown>) {
  settle()
  const before = { ...tally }
  await work()
  await new Promise(resolve => setTimeout(resolve, 50))
  settle()
  return { room: tally.room - before.room, meter: tally.meter - before.meter }
}

async function socketOf(base: string, member: Auth) {
  const response = await SELF.fetch(`https://relay.test${base}/ws`, { headers: { upgrade: "websocket" } })
  const ws = response.webSocket!
  ws.accept()
  const frames: { t?: string; rseq?: number }[] = []
  ws.addEventListener("message", event => { frames.push(JSON.parse(String(event.data))) })
  ws.send(JSON.stringify({ t: "auth", id: member.id, token: member.token }))
  const until = async (test: () => boolean) => { while (!test()) await new Promise(resolve => setTimeout(resolve, 5)) }
  await until(() => frames.some(frame => frame.t === "ready"))
  return { ws, frames, until }
}

describe("rows written per operation", () => {
  it("stay a row per stored message, none per poll or live message, and go in the measurement table", async () => {
    const { room, base, computer, phone } = await setup()
    await watch(roomStub(room), "room")
    await watch(budget(), "meter")
    const send = (body: unknown, from: Auth = computer) => api(base + "/send", "POST", body, from).then(r => r.text())
    const batch = (from: number, count: number) => Array.from({ length: count }, (_, i) => makeEnvelope(room, from + i))
    const table: Record<string, { room: number; meter: number }> = {}

    // Once per room wake: the recipient's block of 1,000 numbers and the hourly sweep alarm.
    table["first stored message after a wake (block, alarm, row)"] = await rowsOf(() => send(makeEnvelope(room, 1)))
    table["acknowledge it"] = await rowsOf(() => send({ t: "ack", rseq: 1 }, phone))
    const polls = await rowsOf(async () => {
      for (let i = 0; i < 50; i++) await api(base + "/poll", "GET", undefined, computer).then(r => r.text())
    })
    table["computer poll, average of 50 (phones closed)"] = { room: polls.room / 50, meter: polls.meter / 50 }
    table["store one message for a closed phone"] = await rowsOf(() => send(makeEnvelope(room, 2)))
    table["store a batch of 10 for a closed phone"] = await rowsOf(() => send(batch(3, 10)))
    table["phone acknowledges 11 by HTTP"] = await rowsOf(() => send({ t: "ack", rseq: 12 }, phone))
    await send(batch(13, 10))
    await runInDurableObject(roomStub(room), (_instance, state) => { state.storage.sql.exec("UPDATE mail SET expires=0") })
    table["expiry sweep of 10 (alarm)"] = await rowsOf(() => runDurableObjectAlarm(roomStub(room)))

    const socket = await socketOf(base, phone)
    try {
      table["40 live messages in 20 batches, each acknowledged"] = await rowsOf(async () => {
        for (let i = 0; i < 20; i++) {
          await send(batch(100 + 2 * i, 2))
          await socket.until(() => socket.frames.length >= 2 * i + 3)
          socket.ws.send(JSON.stringify({ t: "ack", rseq: socket.frames.at(-1)!.rseq }))
        }
        await new Promise(resolve => setTimeout(resolve, 20))
      })
      table["a quiet minute after watching (clear the mark)"] = await rowsOf(() => settleNow(room))
      table["a decision while watching, and its ACK"] = await rowsOf(async () => {
        await send({ ...makeEnvelope(room, 200), k: "d" })
        await socket.until(() => socket.frames.length >= 42)
        socket.ws.send(JSON.stringify({ t: "ack", rseq: socket.frames.at(-1)!.rseq }))
        await new Promise(resolve => setTimeout(resolve, 20))
      })
      await settleNow(room)
      table["phone sends one message to the computer"] = await rowsOf(() => send(makeEnvelope(room, 9, "computer"), phone))
    } finally { socket.ws.close() }
    console.log(Object.entries(table).map(([operation, { room, meter }]) => `| ${operation} | ${room} | ${meter} |`).join("\n"))

    const rows = (operation: string) => table[operation]!.room
    expect(rows("first stored message after a wake (block, alarm, row)")).toBe(3)
    expect(rows("computer poll, average of 50 (phones closed)")).toBe(0)
    // The meter writes its tallies every 50 units: about 0.08 rows a request.
    expect(table["computer poll, average of 50 (phones closed)"]!.meter).toBeLessThanOrEqual(0.1)
    expect(rows("store one message for a closed phone")).toBe(1)
    expect(rows("store a batch of 10 for a closed phone")).toBe(10)
    expect(rows("phone acknowledges 11 by HTTP")).toBe(11)
    expect(rows("expiry sweep of 10 (alarm)")).toBe(10)
    // The mark for the stretch of watching, and nothing per message.
    expect(rows("40 live messages in 20 batches, each acknowledged")).toBe(1)
    expect(rows("a quiet minute after watching (clear the mark)")).toBe(1)
    // Its row, its delete, and the sweep alarm: the queue was empty.
    expect(rows("a decision while watching, and its ACK")).toBe(3)
    // The computer's own block of numbers, its row and the sweep alarm.
    expect(rows("phone sends one message to the computer")).toBe(3)
  })
})
