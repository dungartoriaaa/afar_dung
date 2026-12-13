import { afterEach, describe, expect, it, vi } from "vitest";

import { duration, setLocale } from ".";

describe("duration", () => {
  afterEach(async () => {
    await setLocale("en");
    vi.unstubAllGlobals();
  });

  it("is written in the person's language by the browser where it can", async () => {
    vi.stubGlobal("document", { documentElement: { lang: "en" } });
    expect([duration(46), duration(226)]).toEqual(["46s", "3m 46s"]);
    await setLocale("vi");
    expect(duration(226)).toBe("3 phút 46 giây");
  });

  it("falls back on the language's own units where the browser has no duration format", async () => {
    vi.stubGlobal("document", { documentElement: { lang: "en" } });
    vi.stubGlobal("Intl", Object.assign(Object.create(Intl) as typeof Intl, { DurationFormat: undefined }));
    expect([duration(46), duration(185)]).toEqual(["46s", "3m 05s"]);
    await setLocale("ja");
    expect(duration(185)).toBe("3分05秒");
  });
});
