import { describe, expect, it } from "vitest";

import { gzipped } from "./precompress.mjs";

async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

describe("precompress", () => {
  it("keeps a gzip copy only when it saves at least a tenth, and it unpacks to the same bytes", async () => {
    const text = new TextEncoder().encode("const afar = 1;\n".repeat(400));
    const packed = gzipped(text)!;
    expect(packed.length).toBeLessThan(text.length / 10);
    expect(await gunzip(packed)).toEqual(text);
    expect(gzipped(crypto.getRandomValues(new Uint8Array(4096)))).toBeUndefined();
  });
});
