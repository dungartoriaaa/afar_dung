// Copies files into dist/ under content-hashed names, so browsers can keep them
// and a changed file gets a new address.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, extname, join } from "node:path";

import { local } from "./config.mjs";

const require = createRequire(import.meta.url);

/** Width and height of a PNG or WebP, read from its header. */
export function imageSize(buf) {
  if (buf.subarray(1, 4).toString("ascii") === "PNG") return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  if (buf.subarray(8, 12).toString("ascii") === "WEBP") {
    const chunk = buf.subarray(12, 16).toString("ascii");
    if (chunk === "VP8X") return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
    if (chunk === "VP8 ") return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
    if (chunk === "VP8L") {
      const bits = buf.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
  }
  throw new Error("Unknown image format");
}

export class Assets {
  #copied = new Map();

  constructor(dist) {
    this.dist = dist;
  }

  /** Copies `file` into dist/<dir>/ and returns its URL. */
  copy(dir, file) {
    if (!this.#copied.has(file)) {
      const buf = readFileSync(file);
      const ext = extname(file);
      const name = `${basename(file, ext)}.${createHash("sha1").update(buf).digest("hex").slice(0, 8)}${ext}`;
      mkdirSync(join(this.dist, dir), { recursive: true });
      writeFileSync(join(this.dist, dir, name), buf);
      this.#copied.set(file, { url: local(`/${dir}/${name}`), buf });
    }
    return this.#copied.get(file).url;
  }

  /** An image's URL, width and height. */
  image(file) {
    const url = this.copy("media", file);
    return { url, ...imageSize(this.#copied.get(file).buf) };
  }

  /** @font-face rules for the subsets of a variable font the site needs, and their URLs. */
  font(family, pkg, subsets) {
    const root = dirname(require.resolve(`${pkg}/package.json`));
    const faces = readFileSync(join(root, "index.css"), "utf8").split(/(?=\/\* )/);
    return subsets.map(subset => {
      const face = faces.find(text => text.includes(`-${subset}-wght-normal.woff2`));
      const url = this.copy("fonts", join(root, /url\(\.\/(files\/[^)]+)\)/.exec(face)[1]));
      const range = /unicode-range: ([^;]+);/.exec(face)[1];
      return { subset, url, css: `@font-face{font-family:"${family}";font-weight:100 900;font-display:swap;src:url(${url}) format("woff2");unicode-range:${range}}` };
    });
  }
}
