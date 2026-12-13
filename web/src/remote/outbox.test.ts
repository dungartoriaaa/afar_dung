import { beforeEach, describe, expect, it } from "vitest";

import { KEEP_MAX, KEEP_MS, Outbox } from "./outbox";

const envelope = (seq: number) => ({ seq, ct: `sealed-${seq}` });

describe("Outbox", () => {
  let now = 1_000_000;
  beforeEach(() => {
    localStorage.clear();
    now = 1_000_000;
  });

  it("keeps what the relay has not stored, across launches, oldest first", () => {
    const first = new Outbox<ReturnType<typeof envelope>>("room", () => now);
    first.keep(envelope(1));
    now += 1;
    first.keep(envelope(2));
    first.keep(envelope(3));
    first.remove(2);
    // A new launch reads the same room.
    expect(new Outbox("room", () => now).load()).toEqual([envelope(1), envelope(3)]);
    expect(new Outbox("other", () => now).load()).toEqual([]);
  });

  it("drops what the caller does not own, such as messages of an earlier pairing", () => {
    const outbox = new Outbox<{ seq: number; from: string }>("room", () => now);
    outbox.keep({ seq: 1, from: "old-phone" });
    outbox.keep({ seq: 2, from: "phone" });
    expect(outbox.load(e => e.from === "phone")).toEqual([{ seq: 2, from: "phone" }]);
    expect(outbox.load()).toEqual([{ seq: 2, from: "phone" }]);
  });

  it("drops a message older than a day instead of sending it late", () => {
    const outbox = new Outbox<ReturnType<typeof envelope>>("room", () => now);
    outbox.keep(envelope(1));
    now += KEEP_MS - 1;
    outbox.keep(envelope(2));
    now += 1;
    expect(outbox.load()).toEqual([envelope(2)]);
    // Dropped for good, not only left out of this load.
    now -= KEEP_MS;
    expect(outbox.load()).toEqual([envelope(2)]);
  });

  it("holds a bounded number, and forgetting the computer clears it", () => {
    const outbox = new Outbox<ReturnType<typeof envelope>>("room", () => now);
    for (let seq = 0; seq < KEEP_MAX + 5; seq++) outbox.keep(envelope(seq));
    const kept = outbox.load();
    expect(kept.length).toBe(KEEP_MAX);
    expect(kept[0]).toEqual(envelope(5));
    Outbox.forget("room");
    expect(outbox.load()).toEqual([]);
    expect(localStorage.length).toBe(0);
  });

  it("ignores storage it cannot read", () => {
    localStorage.setItem("afar:outbox:room", "{not json");
    expect(new Outbox("room").load()).toEqual([]);
    localStorage.setItem("afar:outbox:room", JSON.stringify([{ at: 1 }, { at: now, envelope: { seq: 7 } }]));
    expect(new Outbox("room", () => now).load()).toEqual([{ seq: 7 }]);
  });
});
