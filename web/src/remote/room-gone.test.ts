import { describe, expect, it, vi } from "vitest";

import type { Session } from "../model/types";
import { asOldCopy, GONE_SPAN_MS, GoneWatch, probeRoom } from "./room-gone";

const place = { relay: "http://relay.test", room: "room", deviceId: "phone", deviceToken: "token" };
const answering = (status: number, body: unknown) => vi.fn(async () =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("a probe of this phone's room", () => {
  it("reads the room as a member, taking nothing", async () => {
    const fetcher = answering(200, { messages: [] });
    await probeRoom(place, fetcher);
    const [url, init] = (fetcher as unknown as ReturnType<typeof vi.fn>).mock.calls[0]! as [string, RequestInit];
    expect(url).toBe("http://relay.test/v1/rooms/room/poll?wait=0");
    expect(init.headers).toEqual({ "x-afar-id": "phone", authorization: "Bearer token" });
  });

  it("says the room is absent only on the relay's own not-found", async () => {
    expect(await probeRoom(place, answering(404, { error: "not-found" }))).toBe("absent");
    // Another server's 404, a page or another refusal, says nothing of the room.
    expect(await probeRoom(place, answering(404, "<html>Not Found</html>"))).toBe("unknown");
    expect(await probeRoom(place, answering(404, { error: "unknown-recipient" }))).toBe("unknown");
  });

  it("tells a room that answers, and one that refuses this phone, from one that says nothing", async () => {
    expect(await probeRoom(place, answering(200, { messages: [] }))).toBe("here");
    expect(await probeRoom(place, answering(401, { error: "unauthorized" }))).toBe("refused");
    expect(await probeRoom(place, answering(403, { error: "forbidden" }))).toBe("refused");
    expect(await probeRoom(place, answering(502, "Bad gateway"))).toBe("unknown");
    expect(await probeRoom(place, answering(429, { error: "rate-limited" }))).toBe("unknown");
    expect(await probeRoom(place, vi.fn(async () => { throw new TypeError("Failed to fetch"); }) as unknown as typeof fetch)).toBe("unknown");
  });
});

describe("whether the pairing is gone", () => {
  it("holds only after three answers in a row that span ten seconds", () => {
    const watch = new GoneWatch();
    expect(watch.answer("absent", 0)).toBe(false);
    expect(watch.answer("absent", 1_000)).toBe(false);
    expect(watch.answer("absent", 3_000)).toBe(false);
    expect(watch.isGone).toBe(false);
    expect(watch.answer("absent", GONE_SPAN_MS)).toBe(true);
    expect(watch.isGone).toBe(true);
    // Said again, it changes nothing.
    expect(watch.answer("absent", 40_000)).toBe(false);
  });

  it("needs three answers however long the relay takes to give them", () => {
    const watch = new GoneWatch();
    watch.answer("absent", 0);
    watch.answer("absent", 60_000);
    expect(watch.isGone).toBe(false);
    watch.answer("absent", 90_000);
    expect(watch.isGone).toBe(true);
  });

  it("counts a relay out of reach neither way, before or after", () => {
    const watch = new GoneWatch();
    watch.answer("absent", 0);
    watch.answer("unknown", 2_000);
    watch.answer("absent", 4_000);
    watch.answer("unknown", 8_000);
    watch.answer("absent", 12_000);
    expect(watch.isGone).toBe(true);
    expect(watch.answer("unknown", 50_000)).toBe(false);
    expect(watch.isGone).toBe(true);
  });

  it("starts over at any sign of the room, and is cleared by it", () => {
    const watch = new GoneWatch();
    watch.answer("absent", 0);
    watch.answer("absent", 5_000);
    watch.answer("here", 6_000);
    watch.answer("absent", 7_000);
    watch.answer("absent", 20_000);
    expect(watch.isGone).toBe(false);
    watch.answer("absent", 21_000);
    expect(watch.isGone).toBe(true);
    expect(watch.answer("refused", 22_000)).toBe(true);
    expect(watch.isGone).toBe(false);
    watch.answer("absent", 30_000);
    expect(watch.clear()).toBe(false);
  });
});

describe("the old copy of a computer that no longer knows this device", () => {
  const session = (state: Session["state"]) => ({ id: "s", state }) as Session;

  it("shows no session running or waiting", () => {
    expect(asOldCopy(session("working")).state).toBe("idle");
    expect(asOldCopy(session("waiting")).state).toBe("idle");
    expect(asOldCopy(session("idle")).state).toBe("idle");
    expect(asOldCopy(session("ended")).state).toBe("ended");
  });
});
