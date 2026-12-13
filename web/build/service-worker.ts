import { build } from "esbuild";
import type { Plugin } from "vite";

import { BUILD_NOTICE } from "./build-info.mjs";

// The service worker is one classic script at /sw.js (its scope is the whole
// app), bundled from src/sw/sw.ts with the protocol package inside it. Vite
// does not build workers at a fixed root path, so this plugin does: on request
// in development, as an emitted asset in a build.
const ENTRY = "src/sw/sw.ts";

async function compile(version: string, minify: boolean, assets: string[] = []): Promise<string> {
  const result = await build({
    entryPoints: [ENTRY],
    bundle: true,
    format: "iife",
    target: "es2022",
    minify,
    write: false,
    define: { SW_VERSION: JSON.stringify(version), SW_ASSETS: JSON.stringify(assets) },
    banner: { js: BUILD_NOTICE },
    logLevel: "silent",
  });
  return result.outputFiles[0]!.text;
}

export function serviceWorker(): Plugin {
  let isBuild = false;
  return {
    name: "afar-service-worker",
    // Use the final assets after Vite extracts the stylesheet and drops its empty JS chunk.
    enforce: "post",
    configResolved(config) {
      isBuild = config.command === "build";
    },
    configureServer(server) {
      server.middlewares.use("/sw.js", (_request, response, next) => {
        compile("dev", false).then(code => {
          response.setHeader("Content-Type", "text/javascript");
          response.setHeader("Cache-Control", "no-cache");
          response.end(code);
        }, next);
      });
    },
    async generateBundle(_options, bundle) {
      if (!isBuild) return;
      // The shell cache is named after the build's own asset names, so a new build replaces it.
      const version = Object.keys(bundle).sort().join("|");
      let hash = 0;
      for (const char of version) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) | 0;
      // Scripts and styles are kept at install; fonts and pictures as they are first shown.
      const assets = Object.keys(bundle).filter(name => /^assets\/.+\.(js|css)$/.test(name)).map(name => `/${name}`);
      this.emitFile({ type: "asset", fileName: "sw.js", source: await compile((hash >>> 0).toString(36), true, assets) });
    },
  };
}
