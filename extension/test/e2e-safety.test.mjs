// The end-to-end tests load the extension into a real Chromium on this
// computer. Without the key and native messaging they can never run under
// Afar's real id or start an installed Afar helper (test/e2e/manifest-guard.mjs).
// Plain JavaScript like the guard it tests: it reads files with Node's own
// modules, which the typed tests do without (tsconfig "types": []).
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { assertSafeExtension, testManifest } from "./e2e/manifest-guard.mjs";

const testDir = fileURLToPath(new URL(".", import.meta.url));
const manifest = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));

const temps = [];
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A folder whose manifest.json is `content`. */
function folderWith(content) {
  const dir = mkdtempSync(join(tmpdir(), "afar-e2e-safety-"));
  temps.push(dir);
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(content));
  return dir;
}

describe("the test extension's manifest", () => {
  it("drops the key and native messaging from the real manifest and keeps the rest", () => {
    const stripped = testManifest(manifest);
    expect(stripped).not.toHaveProperty("key");
    expect(stripped.permissions).not.toContain("nativeMessaging");
    expect(stripped.permissions).toEqual(manifest.permissions.filter((permission) => permission !== "nativeMessaging"));
    expect(stripped.permissions).toEqual(expect.arrayContaining(["debugger", "tabs", "tabGroups", "storage"]));
    expect(stripped.short_name).toBe(manifest.short_name);
    expect(manifest).toHaveProperty("key");
  });

  it("is refused before Chromium starts while it has a key or native messaging", () => {
    expect(() => assertSafeExtension(folderWith({ ...testManifest(manifest), key: manifest.key }))).toThrow(/a key/);
    expect(() => assertSafeExtension(folderWith({ ...testManifest(manifest), permissions: ["nativeMessaging"] }))).toThrow(/nativeMessaging/);
    expect(() => assertSafeExtension(folderWith({ ...testManifest(manifest), optional_permissions: ["nativeMessaging"] }))).toThrow(/nativeMessaging/);
    expect(() => assertSafeExtension(folderWith(manifest))).toThrow(/a key and the nativeMessaging permission/);
    expect(() => assertSafeExtension(folderWith(testManifest(manifest)))).not.toThrow();
  });

  it("is checked by every e2e before it starts Chromium", () => {
    const files = readdirSync(testDir, { recursive: true }).map(String).filter((path) => path.endsWith(".e2e.mjs"));
    expect(files.length).toBeGreaterThanOrEqual(2);
    const unchecked = files.filter((file) => {
      const source = readFileSync(join(testDir, file), "utf8");
      const check = source.indexOf("assertSafeExtension(");
      const firstSpawn = source.indexOf("spawn(");
      return check < 0 || (firstSpawn >= 0 && firstSpawn < check);
    });
    expect(unchecked, "e2e files that start Chromium without assertSafeExtension first").toEqual([]);
  });
});
