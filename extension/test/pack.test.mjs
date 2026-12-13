// The store zip (scripts/pack.mjs). Plain JavaScript like the script it tests:
// it reads files and zips with Node's own modules, which the typed tests do
// without (tsconfig "types": []).
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, inflateRawSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import { packDist, storeManifest } from "../scripts/pack.mjs";

const manifestText = readFileSync(new URL("../manifest.json", import.meta.url), "utf8");
const { version } = JSON.parse(manifestText);

/** Reads a zip back through its central directory: name to bytes, checking each CRC. */
function unzip(bytes) {
  const end = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = bytes.readUInt16LE(end + 10);
  let at = bytes.readUInt32LE(end + 16);
  const files = new Map();
  for (let i = 0; i < count; i++) {
    expect(bytes.readUInt32LE(at)).toBe(0x02014b50);
    const method = bytes.readUInt16LE(at + 10);
    const crc = bytes.readUInt32LE(at + 16);
    const size = bytes.readUInt32LE(at + 20);
    const nameLength = bytes.readUInt16LE(at + 28);
    const local = bytes.readUInt32LE(at + 42);
    const name = bytes.subarray(at + 46, at + 46 + nameLength).toString("utf8");
    const data = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
    const content = inflateRawSync(bytes.subarray(data, data + size));
    expect({ name, method, crc: crc32(content) }).toEqual({ name, method: 8, crc });
    files.set(name, content);
    at += 46 + nameLength;
  }
  return files;
}

const temps = [];
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A built extension folder with the real manifest, a nested locale and a binary icon. */
function fakeDist() {
  const dir = mkdtempSync(join(tmpdir(), "afar-pack-"));
  temps.push(dir);
  const dist = join(dir, "dist");
  mkdirSync(join(dist, "_locales", "pt_BR"), { recursive: true });
  mkdirSync(join(dist, "icons"));
  writeFileSync(join(dist, "manifest.json"), manifestText);
  writeFileSync(join(dist, "background.js"), "console.log('worker');\n");
  writeFileSync(join(dist, "_locales", "pt_BR", "messages.json"), '{"extName":{"message":"Afar Browser Link"}}\n');
  writeFileSync(join(dist, "icons", "icon-16.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 255, 1, 2]));
  return { dist, out: join(dir, "out", "store.zip") };
}

describe("store manifest", () => {
  it("drops the development key and keeps every other field as it is", () => {
    const manifest = JSON.parse(manifestText);
    expect(manifest.key).toMatch(/^MIIB/);
    const stored = JSON.parse(storeManifest(manifestText));
    expect(stored).not.toHaveProperty("key");
    const { key: _key, ...rest } = manifest;
    expect(stored).toEqual(rest);
  });
});

describe("store zip", () => {
  it("holds every built file under its own name, the manifest without its key", () => {
    const { dist, out } = fakeDist();
    const packed = packDist(dist, out, version);
    const files = unzip(readFileSync(out));
    expect([...files.keys()]).toEqual(["_locales/pt_BR/messages.json", "background.js", "icons/icon-16.png", "manifest.json"]);
    expect(packed.files).toEqual([...files.keys()]);
    expect(files.get("icons/icon-16.png")).toEqual(readFileSync(join(dist, "icons", "icon-16.png")));
    expect(files.get("background.js")?.toString("utf8")).toBe("console.log('worker');\n");
    expect(JSON.parse(files.get("manifest.json")?.toString("utf8") ?? "{}")).not.toHaveProperty("key");
    // The built folder itself keeps the key, for Load unpacked with the development ID.
    expect(JSON.parse(readFileSync(join(dist, "manifest.json"), "utf8")).key).toBeTruthy();
  });

  it("makes the same bytes from the same files", () => {
    const { dist, out } = fakeDist();
    const first = packDist(dist, out, version);
    const again = packDist(dist, `${out}.again`, version);
    expect(again.sha256).toBe(first.sha256);
    expect(readFileSync(`${out}.again`)).toEqual(readFileSync(out));
  });

  it("refuses a folder that was not built, or was built from another version", () => {
    const { dist, out } = fakeDist();
    expect(() => packDist(dist, out, "99.0.0")).toThrow(`holds version ${version}, not 99.0.0`);
    rmSync(join(dist, "manifest.json"));
    expect(() => packDist(dist, out, version)).toThrow("has no manifest.json");
  });
});
