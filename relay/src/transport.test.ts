import { evictDurableObject, runDurableObjectAlarm, runInDurableObject, SELF } from "cloudflare:test"
import { describe, expect, it } from "vitest"
import { api, makeAuth, makeEnvelope, roomStub, settleNow, setup } from "./fixtures.test-support"

type Frame = { t?: string; rseq: number; envelope?: unknown }

async function socketAt(base: string) {
  const response = await SELF.fetch(`https://relay.test${base}/ws`, {
    headers: { upgrade: "websocket" },
  })
  expect(response.status).toBe(101)
  const socket = response.webSocket!
  socket.accept()
  return socket
}

function message(socket: WebSocket) {
  return new Promise<Frame>(resolve => {
    socket.addEventListener("message", event => resolve(JSON.parse(String(event.data))), { once: true })
  })
}

function close(socket: WebSocket) {
  return new Promise<CloseEvent>(resolve => {
    socket.addEventListener("close", resolve, { once: true })
  })
}

async function authenticate(socket: WebSocket, member: { id: string; token: string }) {
  const ready = message(socket)
  socket.send(JSON.stringify({ t: "auth", id: member.id, token: member.token }))
  await expect(ready).resolves.toEqual({ t: "ready" })
}

function messages(socket: WebSocket, count: number) {
  return new Promise<Frame[]>(resolve => {
    const frames: Frame[] = []
    const collect = (event: MessageEvent) => {
      frames.push(JSON.parse(String(event.data)))
      if (frames.length === count) {
        socket.removeEventListener("message", collect)
        resolve(frames)
      }
    }
    socket.addEventListener("message", collect)
  })
}

/** The layout rooms had before 2026-12-08: a rowid queue with three indexes and a totals trigger. */
function oldLayout(sql: SqlStorage, withKind: boolean) {
  sql.exec("DROP TABLE mail")
  sql.exec("ALTER TABLE members DROP COLUMN live")
  sql.exec(`
    CREATE TABLE queue (
      arrival INTEGER PRIMARY KEY, rseq INTEGER NOT NULL, recipient TEXT NOT NULL, sender TEXT,
      ticket TEXT, seq INTEGER, iv TEXT, ct TEXT NOT NULL, expires INTEGER NOT NULL, bytes INTEGER NOT NULL${withKind ? ", k TEXT" : ""});
    CREATE UNIQUE INDEX inbox ON queue(recipient,rseq);
    CREATE INDEX eviction_order ON queue((ticket IS NOT NULL${withKind ? " OR k IS NOT NULL" : ""}),arrival);
    CREATE INDEX expiry ON queue(expires);
    CREATE TABLE totals (n INTEGER NOT NULL, bytes INTEGER NOT NULL);
    INSERT INTO totals VALUES (0,0);
    CREATE TRIGGER added AFTER INSERT ON queue BEGIN UPDATE totals SET n=n+1,bytes=bytes+new.bytes; END;
    CREATE TRIGGER removed AFTER DELETE ON queue BEGIN UPDATE totals SET n=n-1,bytes=bytes-old.bytes; END;
  `)
}

function sqlRows(room: string, query: string) {
  return runInDurableObject(roomStub(room), (_instance, state) => state.storage.sql.exec(query).toArray())
}

describe("room transport", () => {
  it("creates a room from a valid token hash and enforces device permissions and HTTP identity", async () => {
    expect((await api("/v1/rooms", "POST", { computerTokenHash: "bad" })).status).toBe(400)
    const { base, room, computer, phone } = await setup()
    expect(room).toBeTruthy()
    expect((await api(`${base}/poll`)).status).toBe(401)
    expect((await api(`${base}/poll`, "GET", undefined, { id: phone.id, token: computer.token })).status).toBe(401)
    expect((await api(`${base}/poll`, "GET", undefined, phone)).status).toBe(200)
    expect((await api(`${base}/ws`)).status).toBe(426)

    const other = await makeAuth("other")
    const registration = { deviceId: other.id, deviceTokenHash: other.hash }
    expect((await api(`${base}/devices`, "POST", registration, phone)).status).toBe(403)
    expect((await api(`${base}/devices`, "POST", registration, computer)).status).toBe(201)
    expect((await api(`${base}/devices`, "POST", registration, computer)).status).toBe(409)
    expect((await api(`${base}/devices/${other.id}`, "DELETE", undefined, phone)).status).toBe(403)
    expect((await api(`${base}/devices/computer`, "DELETE", undefined, computer)).status).toBe(403)
    expect((await api(`${base}/devices/${other.id}`, "DELETE", undefined, other)).status).toBe(200)
    expect((await api(`${base}/poll`, "GET", undefined, other)).status).toBe(401)

    expect((await api(`${base}/send`, "POST", makeEnvelope(room, 1), phone)).status).toBe(403)
    expect((await api(`${base}/send`, "POST", { ...makeEnvelope(room, 1), room: "wrong" }, computer)).status).toBe(400)
    expect((await api(`${base}/send`, "POST", makeEnvelope(room, 1, "missing"), computer)).status).toBe(404)
  })

  it("delivers two retained messages in relay order and shares acknowledgements across HTTP and WebSocket", async () => {
    const { base, room, computer, phone } = await setup()
    const envelopes = [makeEnvelope(room, 50), makeEnvelope(room, 2)]
    const queued = []
    for (const envelope of envelopes) {
      const response = await api(`${base}/send`, "POST", envelope, computer)
      expect(response.status).toBe(200)
      const { rseq } = await response.json<{ rseq: number }>()
      queued.push({ rseq, envelope })
    }
    expect(queued[1].rseq).toBeGreaterThan(queued[0].rseq)
    expect(await (await api(`${base}/poll?after=${queued[0].rseq}`, "GET", undefined, phone)).json())
      .toEqual({ notices: [], messages: [queued[1]], load: "ok", share: "ok" })
    expect(await (await api(`${base}/poll`, "GET", undefined, computer)).json()).toEqual({ notices: [], messages: [], load: "ok", share: "ok" })

    const socket = await socketAt(base)
    try {
      const ready = message(socket)
      const received = new Promise<Frame[]>(resolve => {
        const frames: Frame[] = []
        socket.addEventListener("message", event => {
          const frame: Frame = JSON.parse(String(event.data))
          if (frame.envelope) frames.push(frame)
          if (frames.length === 2) resolve(frames)
        })
      })
      socket.send(JSON.stringify({ t: "auth", ...phone }))
      await expect(ready).resolves.toEqual({ t: "ready" })
      await expect(received).resolves.toEqual(queued)

      // The socket has everything stored, so the next message goes at once, before any ACK.
      const third = makeEnvelope(room, 3)
      const delivered = message(socket)
      const response = await api(`${base}/send`, "POST", third, computer)
      const { rseq } = await response.json<{ rseq: number }>()
      await expect(delivered).resolves.toEqual({ rseq, envelope: third })
      socket.send(JSON.stringify({ t: "ack", rseq: queued[1].rseq }))
      // An HTTP reader gets what the socket was given and has not acknowledged.
      expect(await (await api(`${base}/poll`, "GET", undefined, phone)).json())
        .toEqual({ notices: [], messages: [{ rseq, envelope: third }], load: "ok", share: "ok" })
      expect((await api(`${base}/send`, "POST", { t: "ack", rseq }, phone)).status).toBe(200)
      expect(await (await api(`${base}/poll`, "GET", undefined, phone)).json()).toEqual({ notices: [], messages: [], load: "ok", share: "ok" })
    } finally {
      socket.close()
    }
  })

  it("closes a socket with invalid credentials and revokes an authenticated phone with its queue", async () => {
    const { base, room, computer, phone } = await setup()
    const unauthorized = await socketAt(base)
    const failure = close(unauthorized)
    unauthorized.send(JSON.stringify({ t: "auth", id: phone.id, token: computer.token }))
    expect((await failure).code).toBe(1008)

    const socket = await socketAt(base)
    const ready = message(socket)
    socket.send(JSON.stringify({ t: "auth", ...phone }))
    await expect(ready).resolves.toEqual({ t: "ready" })
    expect((await api(`${base}/send`, "POST", makeEnvelope(room, 1), computer)).status).toBe(200)
    const revoked = close(socket)
    expect((await api(`${base}/devices/${phone.id}`, "DELETE", undefined, computer)).status).toBe(200)
    expect((await revoked).code).toBe(4001)
    expect((await api(`${base}/poll`, "GET", undefined, phone)).status).toBe(401)
    expect(await sqlRows(room, "SELECT id FROM members")).toEqual([{ id: "computer" }])
    expect(await sqlRows(room, "SELECT rseq FROM mail")).toEqual([])
  })

  it("resumes a hibernated socket and advances its delivery window after an HTTP ack", async () => {
    const { base, room, computer, phone } = await setup()
    const socket = await socketAt(base)
    try {
      const ready = message(socket)
      socket.send(JSON.stringify({ t: "auth", id: phone.id, token: phone.token }))
      await ready
      const first = message(socket)
      await (await api(base + "/send", "POST", makeEnvelope(room, 1), computer)).text()
      const { rseq } = await first
      // Unacknowledged past the hold: stored, and the socket waits for an ACK before the next.
      await settleNow(room)
      expect(await sqlRows(room, "SELECT rseq FROM mail")).toEqual([{ rseq }])
      await evictDurableObject(roomStub(room))
      expect((await api(base + "/send", "POST", makeEnvelope(room, 2), computer)).status).toBe(200)
      const second = message(socket)
      expect((await api(base + "/send", "POST", { t: "ack", rseq }, phone)).status).toBe(200)
      expect(await second).toMatchObject({ envelope: { seq: 2 } })
    } finally { socket.close() }
  })

  it("enforces the envelope byte cap and stores only token hashes, routing metadata and opaque ciphertext", async () => {
    const { base, room, computer, phone } = await setup()
    const envelope = makeEnvelope(room, 9)
    for (const key of Object.keys(envelope)) {
      const incomplete = Object.fromEntries(Object.entries(envelope).filter(([field]) => field !== key))
      expect((await api(base + "/send", "POST", incomplete, computer)).ok).toBe(false)
    }
    const tooLarge = makeEnvelope(room, 9, phone.id, "é".repeat(132_000))
    expect((await api(`${base}/send`, "POST", tooLarge, computer)).status).toBe(413)
    const socket = await socketAt(base)
    const rejected = close(socket)
    socket.send(JSON.stringify(tooLarge))
    expect((await rejected).code).toBe(1009)

    const before = Date.now()
    const response = await api(`${base}/send`, "POST", { ...envelope, title: "discard me" }, computer)
    expect(response.status).toBe(200)
    const { rseq } = await response.json<{ rseq: number }>()
    const [row] = await sqlRows(room, "SELECT * FROM mail")
    expect(row).toEqual({
      arrival: expect.any(Number), rseq, recipient: phone.id, sender: computer.id, seq: envelope.seq, ticket: null, k: null,
      iv: envelope.iv, ct: envelope.ct, expires: expect.any(Number),
      bytes: new TextEncoder().encode(JSON.stringify(envelope)).length,
    })
    expect(row.expires).toBeGreaterThanOrEqual(before + 86_400_000)
    expect(await sqlRows(room, "SELECT id,typeof(hash) AS format,length(hash) AS size,lost,live FROM members ORDER BY id"))
      .toEqual([computer.id, phone.id].map(id => ({ id, format: "blob", size: 32, lost: 0, live: 0 })))
    for (const auth of [computer, phone]) {
      const rows = await sqlRows(room, "SELECT id,hash FROM members")
      const stored = rows.find(item => item.id === auth.id)!.hash
      const raw = Uint8Array.from(auth.token.match(/../g)!, byte => parseInt(byte, 16))
      expect(stored).toEqual(await crypto.subtle.digest("SHA-256", raw))
    }
  })

  it("allocates sequences independently per recipient and retains the cursor after an inbox is emptied", async () => {
    const { base, room, computer, phone } = await setup()
    const send = (to: string, seq: number) => api(base + "/send", "POST", makeEnvelope(room, seq, to),
      to === "computer" ? phone : computer)
    expect(await (await send("phone", 1)).json()).toEqual({ t: "stored", from: computer.id, seq: 1, rseq: 1 })
    expect(await (await send("computer", 1)).json()).toEqual({ t: "stored", from: phone.id, seq: 1, rseq: 1 })
    expect((await api(base + "/send", "POST", { t: "ack", rseq: 1 }, phone)).ok).toBe(true)
    expect(await (await send("phone", 2)).json()).toEqual({ t: "stored", from: computer.id, seq: 2, rseq: 2 })
    const inbox = async (member: typeof phone) =>
      (await (await api(base + "/poll", "GET", undefined, member)).json<{ messages: Frame[] }>()).messages
    expect(await inbox(computer)).toEqual([{ rseq: 1, envelope: makeEnvelope(room, 1, computer.id) }])
    expect(await inbox(phone)).toEqual([{ rseq: 2, envelope: makeEnvelope(room, 2, phone.id) }])
  })

  it("receipts each committed envelope on the sending socket and commits batches atomically", async () => {
    const { base, room, computer, phone } = await setup()
    const socket = await socketAt(base)
    try {
      await authenticate(socket, phone)
      const send = (seq: number) => makeEnvelope(room, seq, computer.id)
      const receipt = (seq: number, rseq: number) => ({ t: "stored", from: phone.id, seq, rseq })
      const first = message(socket)
      socket.send(JSON.stringify(send(8)))
      expect(await first).toEqual(receipt(8, 1))
      const batch = messages(socket, 2)
      socket.send(JSON.stringify([send(9), send(11)]))
      expect(await batch).toEqual([receipt(9, 2), receipt(11, 3)])
      const post = (items: unknown[]) => api(base + "/send", "POST", items, phone)
      expect((await post([send(12), { ...send(13), k: "unknown" }])).status).toBe(400)
      // Nothing of a refused batch is kept; the numbers it took are skipped, never used twice.
      const after = await (await post([send(14), send(17)])).json<{ rseq: number }[]>()
      expect(after).toEqual([receipt(14, after[0]!.rseq), receipt(17, after[0]!.rseq + 1)])
      expect(after[0]!.rseq).toBeGreaterThan(3)
      expect(await sqlRows(room, "SELECT seq,rseq FROM mail ORDER BY rseq"))
        .toEqual([[8, 1], [9, 2], [11, 3], [14, after[0]!.rseq], [17, after[1]!.rseq]].map(([seq, rseq]) => ({ seq, rseq })))
    } finally { socket.close() }
  })

  it("replaces only the authenticated computer socket, including after hibernation", async () => {
    const { base, room, computer, phone } = await setup()
    const first = await socketAt(base)
    const device = await socketAt(base)
    let next: WebSocket | undefined
    try {
      await authenticate(first, computer)
      await authenticate(device, phone)
      await evictDurableObject(roomStub(room))
      next = await socketAt(base)
      const invalid = await socketAt(base)
      const denied = close(invalid)
      invalid.send(JSON.stringify({ t: "auth", id: computer.id, token: phone.token }))
      expect((await denied).code).toBe(1008)
      const receipt = message(first)
      const delivered = message(device)
      first.send(JSON.stringify(makeEnvelope(room, 50)))
      expect(await receipt).toMatchObject({ t: "stored", seq: 50 })
      expect(await delivered).toMatchObject({ rseq: 1 })
      const replaced = close(first)
      await authenticate(next!, computer)
      expect(await replaced).toMatchObject({ code: 4002, reason: "replaced" })
      const incoming = message(next!)
      device.send(JSON.stringify(makeEnvelope(room, 4, "computer")))
      expect(await incoming).toMatchObject({ envelope: { seq: 4 } })
    } finally { device.close(); next?.close() }
  })

  it.each([
    { cap: "room item count", rows: 2000, ciphertextBytes: 1 },
    { cap: "room ciphertext bytes", rows: 80, ciphertextBytes: 262_000 },
  ])("evicts the oldest items to a little under the $cap cap and reports the loss", async ({ rows, ciphertextBytes }) => {
    const { base, room, computer, phone } = await setup()
    const ct = "x".repeat(ciphertextBytes)
    const bytes = new TextEncoder().encode(JSON.stringify(makeEnvelope(room, 1, phone.id, ct))).length
    // Seed just below the limit in one SQLite call. The public send trips the cap.
    await runInDurableObject(roomStub(room), (_instance, state) => {
      state.storage.sql.exec(`WITH RECURSIVE seeds(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM seeds WHERE n<?)
        INSERT INTO mail(recipient,rseq,sender,seq,iv,ct,expires,bytes,arrival)
        SELECT ?,n,?,n,'opaque',?,?,?,n FROM seeds`, rows, phone.id, computer.id, ct, Date.now() + 86_400_000, bytes)
      state.storage.sql.exec("UPDATE members SET last=? WHERE id=?", rows, phone.id)
    })
    const appended = await api(`${base}/send`, "POST", makeEnvelope(room, rows + 1, phone.id, ct), computer)
    expect(appended.status).toBe(200)
    // Down to 100 items or 1 MiB under the cap, so the sends after it do not each sort the queue.
    const kept = Math.min(1_900, Math.floor((19 * 1024 * 1024) / bytes))
    const lost = rows + 1 - kept
    const page = await (await api(`${base}/poll`, "GET", undefined, phone)).json<{ messages: Frame[]; notices: Frame[] }>()
    expect(page.notices).toEqual([{ t: "evicted", rseq: lost }])
    expect(page.messages.map(frame => frame.rseq)).toEqual(Array.from({ length: 16 }, (_, i) => i + lost + 1))
    expect(await sqlRows(room, "SELECT count(*) AS n,min(rseq) AS first,max(rseq) AS last FROM mail"))
      .toEqual([{ n: kept, first: lost + 1, last: rows + 1 }])
    expect((await api(`${base}/send`, "POST", { t: "ack", rseq: lost }, phone)).status).toBe(200)
    expect((await (await api(`${base}/poll`, "GET", undefined, phone)).json<{ notices: Frame[] }>()).notices)
      .toEqual([])
  })

  it("moves a room from before 2026-12-08 to one row per message, keeping a hello and decision ahead of a later eviction notice", async () => {
    const { base, room, computer, phone } = await setup()
    const ticketId = crypto.randomUUID()
    const decision = { ...makeEnvelope(room, 10, computer.id), k: "d" }
    await runInDurableObject(roomStub(room), (_, state) => {
      oldLayout(state.storage.sql, true)
      state.storage.sql.exec("INSERT INTO queue(rseq,recipient,ticket,ct,expires,bytes) VALUES (1,'computer',?,'hello',?,50)",
        ticketId, Date.now() + 90_000)
      state.storage.sql.exec(`INSERT INTO queue(rseq,recipient,sender,seq,iv,ct,expires,bytes,k)
        VALUES (2,'computer','phone',10,'opaque-iv','opaque',?,100,'d')`, Date.now() + 7 * 86_400_000)
      state.storage.sql.exec(`WITH RECURSIVE seeds(n) AS (VALUES(3) UNION ALL SELECT n+1 FROM seeds WHERE n<2000)
        INSERT INTO queue(rseq,recipient,sender,seq,iv,ct,expires,bytes)
        SELECT n,'computer','phone',n,'iv','ct',?,100 FROM seeds`, Date.now() + 86_400_000)
      state.storage.sql.exec("UPDATE members SET last=2000 WHERE id='computer'")
    })
    await evictDurableObject(roomStub(room))
    expect((await api(base + "/poll", "GET", undefined, computer)).status).toBe(200)
    expect(await sqlRows(room, "SELECT count(*) AS n FROM mail")).toEqual([{ n: 2000 }])
    expect(await sqlRows(room, `SELECT name FROM sqlite_master WHERE name IN
      ('queue','totals','inbox','eviction_order','expiry','added','removed')`)).toEqual([])
    const sent = await (await api(base + "/send", "POST", makeEnvelope(room, 2001, computer.id), phone)).json<{ rseq: number }>()
    expect(sent.rseq).toBe(2001)
    const retained = [{ rseq: 1, t: "hello", ticketId, sealed: "hello" }, { rseq: 2, envelope: decision }]
    expect(await (await api(base + "/poll", "GET", undefined, computer)).json())
      .toEqual({ notices: [], messages: retained, load: "ok", share: "ok" })
    const socket = await socketAt(base)
    try {
      const beginning = messages(socket, 3)
      await authenticate(socket, computer)
      expect(await beginning).toEqual([{ t: "ready" }, ...retained])
      const page = messages(socket, 17)
      socket.send(JSON.stringify({ t: "ack", rseq: 2 }))
      const [notice, ...frames] = await page
      // 2,001 items: ordinary ones go, oldest first, until 1,900 are left.
      expect(notice).toEqual({ t: "evicted", rseq: 103 })
      expect(frames.map(frame => frame.rseq)).toEqual(Array.from({ length: 16 }, (_, i) => i + 104))
    } finally { socket.close() }
  })

  it("moves the oldest rooms, whose queue has no k column, too", async () => {
    const { base, room, computer, phone } = await setup()
    await runInDurableObject(roomStub(room), (_, state) => {
      oldLayout(state.storage.sql, false)
      state.storage.sql.exec(`INSERT INTO queue(rseq,recipient,sender,seq,iv,ct,expires,bytes)
        VALUES (5,'phone','computer',1,'opaque-iv','opaque',?,100)`, Date.now() + 86_400_000)
      state.storage.sql.exec("UPDATE members SET last=5 WHERE id='phone'")
    })
    await evictDurableObject(roomStub(room))
    const page = await (await api(base + "/poll", "GET", undefined, phone)).json<{ messages: Frame[] }>()
    expect(page.messages).toEqual([{ rseq: 5, envelope: makeEnvelope(room, 1) }])
    expect(await sqlRows(room, "SELECT k,live FROM mail, members WHERE members.id='phone'")).toEqual([{ k: null, live: 0 }])
  })

  it("keeps a decision for a week and anything else for a day, so a phone closed for days still finds the question", async () => {
    const { base, room, computer, phone } = await setup()
    const before = Date.now()
    expect((await api(`${base}/send`, "POST", makeEnvelope(room, 1), computer)).status).toBe(200)
    expect((await api(`${base}/send`, "POST", { ...makeEnvelope(room, 2), k: "d" }, computer)).status).toBe(200)
    const after = Date.now()
    const rows = await sqlRows(room, "SELECT seq,expires FROM mail ORDER BY seq")
    expect(rows[0]!.expires).toBeGreaterThanOrEqual(before + 86_400_000)
    expect(rows[0]!.expires).toBeLessThanOrEqual(after + 86_400_000)
    expect(rows[1]!.expires).toBeGreaterThanOrEqual(before + 7 * 86_400_000)
    expect(rows[1]!.expires).toBeLessThanOrEqual(after + 7 * 86_400_000)
    // Two days on: the plain envelope is gone, the decision still waits for the phone.
    await runInDurableObject(roomStub(room), (_instance, state) => {
      state.storage.sql.exec("UPDATE mail SET expires=expires-? ", 2 * 86_400_000)
    })
    expect(await runDurableObjectAlarm(roomStub(room))).toBe(true)
    const page = await (await api(`${base}/poll`, "GET", undefined, phone)).json<{ messages: Frame[] }>()
    expect(page.messages).toEqual([{ rseq: 2, envelope: { ...makeEnvelope(room, 2), k: "d" } }])
  })

  it("prunes expired rows on the scheduled Durable Object alarm and preserves live ones", async () => {
    const { base, room, computer, phone } = await setup()
    for (const seq of [1, 2]) {
      expect((await api(`${base}/send`, "POST", makeEnvelope(room, seq), computer)).status).toBe(200)
    }
    await runInDurableObject(roomStub(room), (_instance, state) => {
      state.storage.sql.exec("UPDATE mail SET expires=? WHERE seq=1", Date.now() - 1)
    })
    expect(await runDurableObjectAlarm(roomStub(room))).toBe(true)
    expect(await sqlRows(room, "SELECT seq FROM mail")).toEqual([{ seq: 2 }])
    const page = await (await api(`${base}/poll`, "GET", undefined, phone)).json<{ messages: Frame[] }>()
    expect(page.messages).toEqual([{ rseq: 2, envelope: makeEnvelope(room, 2) }])
  })
})
