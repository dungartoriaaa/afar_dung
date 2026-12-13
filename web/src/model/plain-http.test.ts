import { describe, expect, it } from "vitest";

import { isNoticeDue, isPlainHttp, noticeSeen } from "./plain-http";

function memory() {
  const map = new Map<string, string>();
  return { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => void map.set(key, value) };
}

describe("the app on plain http", () => {
  it("is plain http only outside a secure context on http", () => {
    expect(isPlainHttp(false, "http:")).toBe(true);
    expect(isPlainHttp(true, "https:")).toBe(false);
    // Loopback is a secure context: the development app is not named.
    expect(isPlainHttp(true, "http:")).toBe(false);
    expect(isPlainHttp(false, "file:")).toBe(false);
  });

  it("shows its notice once per device, and never over https", () => {
    const store = memory();
    expect(isNoticeDue(store, false)).toBe(false);
    expect(isNoticeDue(store, true)).toBe(true);
    noticeSeen(store);
    expect(isNoticeDue(store, true)).toBe(false);
  });
});
