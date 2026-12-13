import { describe, expect, it } from "vitest";

import { newId } from "./ids";

describe("newId", () => {
  it("uses randomUUID where the page has it", () => {
    expect(newId({ randomUUID: () => "from-uuid", getRandomValues: crypto.getRandomValues.bind(crypto) } as never)).toBe("from-uuid");
  });

  it("makes a version 4 UUID from getRandomValues on a page without randomUUID (plain http)", () => {
    const plain = { getRandomValues: (array: Uint8Array<ArrayBuffer>) => crypto.getRandomValues(array) };
    const ids = new Set(Array.from({ length: 200 }, () => newId(plain as never)));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
