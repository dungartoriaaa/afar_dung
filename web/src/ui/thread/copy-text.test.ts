import { describe, expect, it } from "vitest";

import { isPath } from "./copy-text";

describe("isPath", () => {
  it("knows file and folder paths written as code", () => {
    for (const path of ["src/cart.ts", "/home/me/code/shop", "~/code/shop", "./web/src", String.raw`C:\Users\me\shop`, "package.json",
      "src/cart.ts:41", "web/src/ui/"]) expect(isPath(path), path).toBe(true);
  });

  it("leaves names, commands, versions and links alone", () => {
    for (const text of ["applyCoupon", "orderTotal", "npm test", "2.1.335", "https://example.com/a", "a/b c", "", "x".repeat(300)])
      expect(isPath(text), text).toBe(false);
  });
});
