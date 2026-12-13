import { describe, expect, it } from "vitest";

import { COMPUTER_QUERY, followMedia, canShareAppHost, type MatchMedia } from "./computer";

/** A matchMedia whose answer the test sets and changes. */
function fakeMedia(matches: boolean) {
  const listeners: ((event: { matches: boolean }) => void)[] = [];
  const asked: string[] = [];
  const match: MatchMedia = query => {
    asked.push(query);
    return { matches, addEventListener: (_type, listener) => void listeners.push(listener) };
  };
  return { match, asked, change: (next: boolean) => listeners.forEach(listener => listener({ matches: next })) };
}

describe("followMedia", () => {
  it("answers whether the query matches now", () => {
    expect(followMedia(COMPUTER_QUERY, () => {}, fakeMedia(true).match)).toBe(true);
    expect(followMedia(COMPUTER_QUERY, () => {}, fakeMedia(false).match)).toBe(false);
  });

  it("tells every later change, as a window is resized or a mouse plugged in", () => {
    const media = fakeMedia(false);
    const seen: boolean[] = [];
    followMedia(COMPUTER_QUERY, matches => seen.push(matches), media.match);
    media.change(true);
    media.change(false);
    expect(seen).toEqual([true, false]);
  });

  it("is never a computer where the engine has no matchMedia", () => {
    expect(followMedia(COMPUTER_QUERY, () => {}, undefined)).toBe(false);
  });
});

describe("sharing the welcome address with a phone", () => {
  it("hides local-only addresses and keeps LAN and hosted addresses", () => {
    for (const host of ["localhost", "localhost.", "app.localhost", "127.0.0.1", "127.42.10.5", "[::1]"]) {
      expect(canShareAppHost(host), host).toBe(false);
    }
    for (const host of ["app.example", "192.168.1.2", "127.example", "localhost.example", "[fd00::1]"]) {
      expect(canShareAppHost(host), host).toBe(true);
    }
  });
});

describe("COMPUTER_QUERY", () => {
  it("asks for a wide screen with a precise pointer that hovers, so phones and tablets are left out", () => {
    const media = fakeMedia(true);
    followMedia(COMPUTER_QUERY, () => {}, media.match);
    expect(media.asked).toEqual([COMPUTER_QUERY]);
    expect(COMPUTER_QUERY).toContain("(min-width: 720px)");
    expect(COMPUTER_QUERY).toContain("(hover: hover)");
    expect(COMPUTER_QUERY).toContain("(pointer: fine)");
  });
});
