// Which build of the extension this is: the first 16 hex characters of a
// SHA-256 over its sources, set by scripts/build.mjs. Afar's helper carries a
// build of its own and asks for a reload when the two differ
// (docs/chrome-link.md, "Extension <-> native host").
declare const __AFAR_BUILD_ID__: string | undefined;

/** "dev" where the build script did not run, as under vitest. */
export const BUILD_ID: string = typeof __AFAR_BUILD_ID__ === "string" ? __AFAR_BUILD_ID__ : "dev";

/** What the helper accepts as a build id. */
export function isBuildId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-z]{3,64}$/.test(value);
}
