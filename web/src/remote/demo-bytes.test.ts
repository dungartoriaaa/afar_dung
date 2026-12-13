import { describe, expect, it } from "vitest";

import { crc32, png, zip } from "./demo-bytes";

const u32 = (b: Uint8Array, at: number) => new DataView(b.buffer, b.byteOffset).getUint32(at);
const le32 = (b: Uint8Array, at: number) => new DataView(b.buffer, b.byteOffset).getUint32(at, true);
const le16 = (b: Uint8Array, at: number) => new DataView(b.buffer, b.byteOffset).getUint16(at, true);

describe("the demo's file bytes", () => {
  it("check their contents with the standard CRC-32", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("make a PNG whose header and chunks a viewer reads", () => {
    const image = png(3, 2, () => [1, 2, 3]);
    expect([...image.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect([u32(image, 16), u32(image, 20)]).toEqual([3, 2]);
    // IHDR's CRC covers its type and data.
    expect(u32(image, 29)).toBe(crc32(image.subarray(12, 29)));
    expect(new TextDecoder().decode(image.subarray(image.length - 8, image.length - 4))).toBe("IEND");
  });

  it("make a zip whose directory names each stored file at its place", () => {
    const data = new TextEncoder().encode("hello");
    const archive = zip({ "a/b.txt": data });
    expect(le32(archive, 0)).toBe(0x04034b50);
    expect(le32(archive, 14)).toBe(crc32(data));
    const end = archive.length - 22;
    expect([le32(archive, end), le16(archive, end + 10)]).toEqual([0x06054b50, 1]);
    const directory = le32(archive, end + 16);
    expect(le32(archive, directory)).toBe(0x02014b50);
    expect(new TextDecoder().decode(archive.subarray(30, 37))).toBe("a/b.txt");
    expect(new TextDecoder().decode(archive.subarray(37, 42))).toBe("hello");
  });
});
