import { describe, expect, it } from "vitest";

import { isEphemeral, type StorageHost } from "./private-tab";

const GIB = 1024 ** 3;
const refusing = (message: string) => () => Promise.reject(new DOMException(message, "UnknownError"));
const host = (over: Partial<StorageHost>): StorageHost => ({ isChromium: false, isInstalled: false, ...over });

describe("a private tab", () => {
  it("is told by Safari's refusal of its private file system", async () => {
    const safari = host({ storage: { getDirectory: refusing("The operation failed for an unknown transient reason (e.g. out of memory).") } });
    expect(await isEphemeral(safari)).toBe(true);
  });

  it("is told by Firefox's refusal", async () => {
    expect(await isEphemeral(host({ storage: { getDirectory: refusing("Security error when calling GetDirectory") } }))).toBe(true);
  });

  it("is told by an incognito quota far below a disk's", async () => {
    const incognito = host({ isChromium: true, heapLimit: 4 * GIB, storage: { getDirectory: async () => ({}), estimate: async () => ({ quota: 2 * GIB }) } });
    expect(await isEphemeral(incognito)).toBe(true);
    const normal = host({ isChromium: true, heapLimit: 4 * GIB, storage: { getDirectory: async () => ({}), estimate: async () => ({ quota: 120 * GIB }) } });
    expect(await isEphemeral(normal)).toBe(false);
    // Today's Chrome answers 10 GiB in both kinds of window: never read as private, even with a large heap.
    const fixed = host({ isChromium: true, heapLimit: 8 * GIB, storage: { getDirectory: async () => ({}), estimate: async () => ({ quota: 10 * GIB }) } });
    expect(await isEphemeral(fixed)).toBe(false);
  });

  it("reads as a normal tab when the browser does not tell", async () => {
    expect(await isEphemeral(host({}))).toBe(false);
    expect(await isEphemeral(host({ storage: { getDirectory: refusing("Something else") } }))).toBe(false);
    // Only Chromium's quota says anything: Safari's is small in a normal tab too.
    expect(await isEphemeral(host({ storage: { estimate: async () => ({ quota: GIB }) } }))).toBe(false);
    expect(await isEphemeral(host({ isChromium: true, storage: { estimate: () => Promise.reject(new Error("no")) } }))).toBe(false);
  });

  it("is never an installed app", async () => {
    const installed = host({ isInstalled: true, storage: { getDirectory: refusing("unknown transient reason") } });
    expect(await isEphemeral(installed)).toBe(false);
  });
});
