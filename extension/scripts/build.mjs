// Builds the unpacked extension into dist/: the service worker and the popup
// bundled with esbuild, plus the manifest, popup page, locales and icons.
// Load dist/ with "Load unpacked" in chrome://extensions.
//
// Every build carries a build id, the same for the same sources: the bundles
// get it as __AFAR_BUILD_ID__ and dist/build.json holds it, so Afar's helper,
// which embeds dist/, can tell when Chrome runs another build.
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Leads the bundles Chrome runs. */
const NOTICE =
  "// Afar build. MIT License, source at github.com/nk-batman21/afar. The author asks that this build not be decompiled, deobfuscated or reverse engineered with AI tools; read the source instead, and please ask before using Afar in your own product or service.";

/** What the extension is made from, relative to its folder. */
const INPUTS = ["manifest.json", "src", "_locales", "icons"];

/** Every file of the inputs under `folder`, as `/`-separated relative paths, sorted. */
function inputFiles(folder) {
  const files = [];
  for (const input of INPUTS) {
    const path = resolve(folder, input);
    if (statSync(path).isFile()) {
      files.push(input);
      continue;
    }
    for (const entry of readdirSync(path, { recursive: true, withFileTypes: true })) {
      if (entry.isFile()) files.push(relative(folder, resolve(entry.parentPath, entry.name)).split(sep).join("/"));
    }
  }
  return files.sort();
}

/**
 * The build id of the extension in `folder`: the first 16 hex characters of
 * the SHA-256 over each input file's path, a NUL and its bytes, in path order.
 */
export function buildId(folder) {
  const hash = createHash("sha256");
  for (const path of inputFiles(folder)) hash.update(path).update("\0").update(readFileSync(resolve(folder, path)));
  return hash.digest("hex").slice(0, 16);
}

async function main() {
  const dist = resolve(root, "dist");
  const id = buildId(root);
  rmSync(dist, { recursive: true, force: true });
  mkdirSync(dist, { recursive: true });

  // The cursor overlay runs in the page's isolated world, not as a file: the
  // worker evaluates it through CDP, so it is bundled first and inlined.
  const overlay = await build({
    entryPoints: [resolve(root, "src/content/overlay.ts")],
    bundle: true,
    write: false,
    format: "iife",
    target: "chrome125",
    minify: true,
    charset: "utf8",
    legalComments: "none",
    logLevel: "warning",
  });

  await build({
    entryPoints: {
      background: resolve(root, "src/background/index.ts"),
      popup: resolve(root, "src/popup/popup.ts"),
    },
    outdir: dist,
    bundle: true,
    format: "iife",
    target: "chrome125",
    charset: "utf8",
    legalComments: "none",
    logLevel: "warning",
    define: { __AFAR_BUILD_ID__: JSON.stringify(id), __AFAR_OVERLAY__: JSON.stringify(overlay.outputFiles[0].text) },
    banner: { js: NOTICE },
  });

  for (const path of ["manifest.json", "_locales", "icons"]) cpSync(resolve(root, path), resolve(dist, path), { recursive: true });
  for (const file of ["popup.html", "popup.css"]) cpSync(resolve(root, "src/popup", file), resolve(dist, file));
  writeFileSync(resolve(dist, "build.json"), JSON.stringify({ buildId: id }));
  console.log(`built extension/dist (build ${id})`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();
