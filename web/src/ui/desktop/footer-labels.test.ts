import { describe, expect, it } from "vitest";

import { footerLabel, isFastOn } from "./footer-labels";

const row = (key: string, value: string) => ({ key, label: key, kind: "choice", value, options: [value] });

describe("footerLabel", () => {
  it("names the model and its effort apart, as Claude Desktop shows them", () => {
    expect(footerLabel(row("model", "Opus 5.5"), row("effort", "high"))).toEqual({ model: "Opus 5.5", effort: "High" });
  });
  it("leaves out an effort the computer cannot read, or none offered", () => {
    expect(footerLabel(row("model", "opus[1m]"), row("effort", ""))).toEqual({ model: "Opus 1M" });
    expect(footerLabel(row("model", "Sonnet 5.5"))).toEqual({ model: "Sonnet 5.5" });
  });
});

describe("isFastOn", () => {
  it("is on only for the value on", () => {
    expect(isFastOn({ value: "on" })).toBe(true);
    expect(isFastOn({ value: "off" })).toBe(false);
    expect(isFastOn({ value: "" })).toBeUndefined();
    expect(isFastOn({ value: "unreported" })).toBeUndefined();
  });
});
