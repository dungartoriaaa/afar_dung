// Packs the built extension (dist/) into the zip the Chrome Web Store and Edge
// Add-ons take: every file as built, except that the manifest loses `key`. The
// key only pins the development ID (README.md, "Development extension ID");
// each store gives the extension an ID of its own. The zip is the same bytes
// for the same files: names sorted, one fixed timestamp.
//
//   node scripts/pack.mjs [out.zip]   (pnpm pack:store builds first)
//
// Default output: release/afar-browser-link-<version>.zip, gitignored.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { crc32, deflateRawSync } from "node:zlib";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** The manifest as the stores get it: the same JSON without `key`. */
export function storeManifest(text) {
  const { key: _key, ...manifest } = JSON.parse(text);
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

/** Every file under `dir`, as zip names (forward slashes), sorted. */
function filesUnder(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, resolve(entry.parentPath, entry.name)).split(sep).join("/"))
    .sort();
}

/** 1980-01-01 00:00, the earliest DOS time: no build time leaks into the zip. */
const DOS_TIME = 0;
const DOS_DATE = (0 << 9) | (1 << 5) | 1;
/** Bit 11: names are UTF-8. */
const UTF8 = 0x0800;

/** A zip of `files` ({ name, bytes }), each deflated. */
export function zip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, bytes } of files) {
    const nameBytes = Buffer.from(name, "utf8");
    const packed = deflateRawSync(bytes, { level: 9 });
    const crc = crc32(bytes);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(UTF8, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(bytes.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(UTF8, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(DOS_TIME, 12);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(bytes.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, packed);
    centrals.push(central, nameBytes);
    offset += local.length + nameBytes.length + packed.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

/**
 * Zips `dist` for the stores and writes it to `out`. Refuses a folder with no
 * manifest (not built) or one built from another version than `version`.
 */
export function packDist(dist, out, version) {
  const names = filesUnder(dist);
  if (!names.includes("manifest.json")) throw new Error(`${dist} has no manifest.json: build the extension first`);
  const manifestText = readFileSync(resolve(dist, "manifest.json"), "utf8");
  const built = JSON.parse(manifestText).version;
  if (version !== undefined && built !== version) throw new Error(`${dist} holds version ${built}, not ${version}: build it again`);
  const files = names.map((name) => ({
    name,
    bytes: name === "manifest.json" ? Buffer.from(storeManifest(manifestText), "utf8") : readFileSync(resolve(dist, name)),
  }));
  const bytes = zip(files);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, bytes);
  return { out, files: names, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { version } = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  const out = resolve(process.argv[2] ?? resolve(root, "release", `afar-browser-link-${version}.zip`));
  try {
    const packed = packDist(resolve(root, "dist"), out, version);
    console.log(`packed ${packed.files.length} files into ${relative(process.cwd(), packed.out)} (${packed.bytes} bytes, SHA-256 ${packed.sha256})`);
  } catch (error) {
    console.error(`pack: ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  }
}
