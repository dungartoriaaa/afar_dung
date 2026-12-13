// The manifest an end-to-end test loads into Chromium: without the key, so the
// extension never runs under Afar's real id, and without native messaging, so
// the test profile can never start an Afar helper installed on this computer.
// Every e2e checks the folder it loads before Chromium starts.
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** The extension's manifest with `key` and the `nativeMessaging` permission taken out. */
export function testManifest(manifest) {
  const { key: _key, ...rest } = manifest;
  return { ...rest, permissions: (manifest.permissions ?? []).filter((permission) => permission !== "nativeMessaging") };
}

/** Throws when the manifest in `folder` still has a key or native messaging. */
export function assertSafeExtension(folder) {
  const manifest = JSON.parse(readFileSync(join(folder, "manifest.json"), "utf8"));
  const permissions = [...(manifest.permissions ?? []), ...(manifest.optional_permissions ?? [])];
  const problems = [...("key" in manifest ? ["a key"] : []), ...(permissions.includes("nativeMessaging") ? ["the nativeMessaging permission"] : [])];
  if (problems.length) {
    throw new Error(`Chromium not started: the test extension in ${folder} has ${problems.join(" and ")}, so it could reach an installed Afar helper`);
  }
}
