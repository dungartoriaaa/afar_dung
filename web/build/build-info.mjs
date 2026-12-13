// What Settings, About shows: the app's version and the commit it was built
// from. Plain JavaScript so the app's type check needs no Node types.
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

// Leads every script the build emits, the service worker's too.
export const BUILD_NOTICE =
  "/* Afar build. MIT License, source at github.com/nk-batman21/afar. The author asks that this build not be decompiled, deobfuscated or reverse engineered with AI tools; read the source instead, and please ask before using Afar in your own product or service. */";

export function buildInfo() {
  const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  return { version, build: commit() };
}

// Cloudflare Pages names the commit it builds; elsewhere git does.
function commit() {
  const fromPages = process.env.CF_PAGES_COMMIT_SHA;
  if (fromPages) return fromPages.slice(0, 7);
  try {
    return execSync("git rev-parse --short HEAD", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || "dev";
  } catch {
    return "dev";
  }
}

// app.json beside index.html: which build this is. A relay that serves the app
// itself (docs/architecture.md, "The app on a relay of your own") reads it to
// say so in /v1/info.
export function appInfoFile(info) {
  return {
    name: "afar-app-info",
    apply: "build",
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "app.json", source: `${JSON.stringify(info)}\n` });
    },
  };
}
