// Gzip copies of the built text files, beside them as `<name>.gz`, for a relay
// that serves the app itself (core/src/relay/app.rs sends one to a browser
// that accepts gzip). On plain http there is no service worker to keep the
// app, so each first visit loads it all again, and browsers offer brotli over
// https only. A copy that saves less than a tenth is left out. Plain
// JavaScript so the app's type check needs no Node types.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { constants, gzipSync } from "node:zlib";

const TEXT = /\.(?:js|css|html|svg|json|webmanifest)$/;

function files(folder) {
  return readdirSync(folder, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? files(join(folder, entry.name)) : [join(folder, entry.name)]);
}

export function gzipped(bytes) {
  const packed = gzipSync(bytes, { level: constants.Z_BEST_COMPRESSION });
  return packed.length < bytes.length * 0.9 ? packed : undefined;
}

export function precompress() {
  let outDir = "dist";
  return {
    name: "afar-precompress",
    apply: "build",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      for (const path of files(outDir).filter(name => TEXT.test(name))) {
        const packed = gzipped(readFileSync(path));
        if (packed) writeFileSync(`${path}.gz`, packed);
      }
    },
  };
}
