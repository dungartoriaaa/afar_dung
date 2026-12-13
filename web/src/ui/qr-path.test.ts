import { describe, expect, it } from "vitest";
import { encode } from "uqr";

import { qrPath } from "./qr-path";

describe("qrPath", () => {
  it("draws each run of dark modules in a row as one rectangle", () => {
    expect(qrPath([
      [true, true, false, true],
      [false, false, false, false],
      [false, true, true, true],
    ])).toBe("M0 0h2v1h-2zM3 0h1v1h-1zM1 2h3v1h-3z");
  });

  it("draws nothing for a blank code", () => {
    expect(qrPath([[false, false], [false, false]])).toBe("");
  });

  it("covers exactly the dark modules of a real code", () => {
    const { data } = encode("https://app.example.com", { ecc: "L", border: 0 });
    const dark = data.flat().filter(Boolean).length;
    const area = [...qrPath(data).matchAll(/h(\d+)/g)].reduce((sum, [, width]) => sum + Number(width), 0);
    expect(area).toBe(dark);
  });
});
