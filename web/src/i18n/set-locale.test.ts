import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { locale, localeChoice, setLocale, t } from ".";
import { ja } from "./ja";

describe("setLocale", () => {
  beforeEach(() => {
    vi.stubGlobal("document", { documentElement: { lang: "en" } });
    vi.stubGlobal("navigator", { language: "ja-JP", languages: ["ja-JP", "en-US"] });
  });

  afterEach(async () => {
    await setLocale("en");
    vi.unstubAllGlobals();
  });

  it("keeps a picked language and loads its strings", async () => {
    await setLocale("de");
    expect(localStorage.getItem("afar.locale")).toBe("de");
    expect([localeChoice(), locale(), document.documentElement.lang]).toEqual(["de", "de", "de"]);
    expect(t("settings.title")).not.toBe("Settings");
  });

  it("names the model and context meters in Vietnamese", async () => {
    await setLocale("vi");
    expect([t("sheet.model"), t("sheet.context")]).toEqual(["Mô hình", "Ngữ cảnh"]);
  });

  it("follows the phone on Automatic and forgets the picked language", async () => {
    await setLocale("auto");
    expect(localStorage.getItem("afar.locale")).toBeNull();
    expect([localeChoice(), locale(), document.documentElement.lang]).toEqual(["auto", "ja", "ja"]);
    expect(t("settings.title")).toBe(ja["settings.title"]);
  });
});
