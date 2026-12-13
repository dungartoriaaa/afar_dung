import { describe, expect, it, vi } from "vitest";

import { openDatabase, StorageTimeout } from "./db";

type FakeRequest = {
  result?: unknown;
  error?: unknown;
  onupgradeneeded?: () => void;
  onsuccess?: () => void;
  onerror?: () => void;
};

/** An IDBFactory whose opens answer as `plan` says, in order: "silent" never answers, a number succeeds after that many ms. */
function factory(plan: Array<"silent" | "error" | number>) {
  const opened: Array<{ closed: boolean }> = [];
  let listed = 0;
  const fake = {
    open() {
      const step = plan[opened.length] ?? "silent";
      const db = { closed: false, close() { this.closed = true; }, objectStoreNames: { contains: () => true } };
      opened.push(db);
      const request: FakeRequest = {};
      if (typeof step === "number") setTimeout(() => { request.result = db; request.onsuccess?.(); }, step);
      if (step === "error") setTimeout(() => { request.error = new Error("refused"); request.onerror?.(); }, 1);
      return request;
    },
    databases: async () => { listed++; return []; },
  };
  return { fake: fake as unknown as IDBFactory, opened, listed: () => listed };
}

describe("opening the phone's storage", () => {
  it("asks again when an open goes unanswered, as Safari can leave one", async () => {
    const { fake, opened, listed } = factory(["silent", 1]);
    const db = await openDatabase(fake, 20, 3);
    expect(db).toBe(opened[1]);
    expect(listed()).toBe(1);
  });

  it("uses the first open that answers and closes one that answers later", async () => {
    // Fake timers: on a loaded machine real ones can fire the 40 ms answer before the 20 ms ask again.
    vi.useFakeTimers();
    try {
      const { fake, opened } = factory([40, 1]);
      const opening = openDatabase(fake, 20, 3);
      await vi.advanceTimersByTimeAsync(21);
      const db = await opening;
      expect(db).toBe(opened[1]);
      await vi.advanceTimersByTimeAsync(40);
      expect(opened[0]!.closed).toBe(true);
      expect(opened[1]!.closed).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("says the storage timed out when no open answers, so the app offers a reload, not the pairing screen", async () => {
    const { fake, opened } = factory(["silent", "silent", "silent"]);
    await expect(openDatabase(fake, 10, 3)).rejects.toBeInstanceOf(StorageTimeout);
    expect(opened).toHaveLength(3);
  });

  it("passes on a refusal the browser gives", async () => {
    const { fake } = factory(["error"]);
    await expect(openDatabase(fake, 50, 3)).rejects.toThrow("refused");
  });
});
