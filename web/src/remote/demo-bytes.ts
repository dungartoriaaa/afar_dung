// Real bytes for the demo's sent files: a PNG and a zip, each stored without
// compression, so a download opens in any viewer or archive tool.

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function joined(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

const be32 = (n: number) => new Uint8Array([n >>> 24, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff]);
const le = (n: number, bytes: number) => new Uint8Array(Array.from({ length: bytes }, (_, i) => (n >>> (8 * i)) & 0xff));
const ascii = (s: string) => new TextEncoder().encode(s);

function chunk(type: string, data: Uint8Array): Uint8Array {
  const body = joined([ascii(type), data]);
  return joined([be32(data.length), body, be32(crc32(body))]);
}

/** Bytes as zlib keeps them unpacked: stored blocks of at most 65,535 bytes, then their Adler-32. */
function stored(raw: Uint8Array): Uint8Array {
  const blocks: Uint8Array[] = [new Uint8Array([0x78, 0x01])];
  for (let at = 0; at < raw.length || at === 0; at += 65_535) {
    const part = raw.subarray(at, at + 65_535);
    const isLast = at + 65_535 >= raw.length;
    blocks.push(new Uint8Array([isLast ? 1 : 0]), le(part.length, 2), le(~part.length & 0xffff, 2), part);
    if (isLast) break;
  }
  let a = 1, b = 0;
  for (const byte of raw) {
    a = (a + byte) % 65_521;
    b = (b + a) % 65_521;
  }
  return joined([...blocks, be32(((b << 16) | a) >>> 0)]);
}

/** An RGB PNG of `width` by `height`, each pixel painted by `paint`. */
export function png(width: number, height: number, paint: (x: number, y: number) => readonly [number, number, number]): Uint8Array {
  const raw = new Uint8Array(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) raw.set(paint(x, y), y * (1 + width * 3) + 1 + x * 3);
  }
  const header = joined([be32(width), be32(height), new Uint8Array([8, 2, 0, 0, 0])]);
  return joined([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", header), chunk("IDAT", stored(raw)),
    chunk("IEND", new Uint8Array())]);
}

/** A zip holding these files, stored as they are, dated 1 January 1980. */
export function zip(files: Record<string, Uint8Array>): Uint8Array {
  const locals: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, data] of Object.entries(files)) {
    const path = ascii(name);
    const fields = joined([le(20, 2), le(0, 2), le(0, 2), le(0, 2), le(0x21, 2), le(crc32(data), 4), le(data.length, 4), le(data.length, 4),
      le(path.length, 2), le(0, 2)]);
    const local = joined([le(0x04034b50, 4), fields, path, data]);
    central.push(joined([le(0x02014b50, 4), le(20, 2), fields, le(0, 2), le(0, 2), le(0, 2), le(0, 4), le(offset, 4), path]));
    locals.push(local);
    offset += local.length;
  }
  const directory = joined(central);
  const count = Object.keys(files).length;
  const end = joined([le(0x06054b50, 4), le(0, 2), le(0, 2), le(count, 2), le(count, 2), le(directory.length, 4), le(offset, 4), le(0, 2)]);
  return joined([...locals, directory, end]);
}
