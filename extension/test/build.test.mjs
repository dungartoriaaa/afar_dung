// The build id (scripts/build.mjs). Plain JavaScript like the script it tests:
// it reads files with Node's own modules, which the typed tests do without
// (tsconfig "types": []).
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildId } from "../scripts/build.mjs";

const temps = [];
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** An extension folder with every kind of input, plus files that are not inputs. */
function fakeSources() {
  const dir = mkdtempSync(join(tmpdir(), "afar-build-"));
  temps.push(dir);
  for (const folder of ["src/background", "_locales/en", "icons", "dist", "test"]) mkdirSync(join(dir, folder), { recursive: true });
  writeFileSync(join(dir, "manifest.json"), '{"manifest_version":3}');
  writeFileSync(join(dir, "src/build-id.ts"), "export const A = 1;\n");
  writeFileSync(join(dir, "src/background/index.ts"), "start();\n");
  writeFileSync(join(dir, "_locales/en/messages.json"), "{}");
  writeFileSync(join(dir, "icons/icon-16.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 255]));
  return dir;
}

describe("build id", () => {
  it("is the first 16 hex of SHA-256 over each input's path, a NUL and its bytes, sorted by path", () => {
    const dir = fakeSources();
    const hash = createHash("sha256");
    for (const [path, bytes] of [
      ["_locales/en/messages.json", "{}"],
      ["icons/icon-16.png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 255])],
      ["manifest.json", '{"manifest_version":3}'],
      ["src/background/index.ts", "start();\n"],
      ["src/build-id.ts", "export const A = 1;\n"],
    ]) {
      hash.update(path).update("\0").update(bytes);
    }
    expect(buildId(dir)).toBe(hash.digest("hex").slice(0, 16));
  });

  it("stays the same for the same sources and ignores files that are not inputs", () => {
    const dir = fakeSources();
    const id = buildId(dir);
    expect(id).toMatch(/^[0-9a-f]{16}$/);
    writeFileSync(join(dir, "dist/build.json"), '{"buildId":"x"}');
    writeFileSync(join(dir, "test/a.test.ts"), "it();\n");
    writeFileSync(join(dir, "README.md"), "# notes\n");
    expect(buildId(dir)).toBe(id);
  });

  it("changes with a byte of any input or a renamed file", () => {
    const dir = fakeSources();
    const id = buildId(dir);
    writeFileSync(join(dir, "_locales/en/messages.json"), "{ }");
    const edited = buildId(dir);
    expect(edited).not.toBe(id);
    renameSync(join(dir, "src/background/index.ts"), join(dir, "src/background/main.ts"));
    expect(buildId(dir)).not.toBe(edited);
  });
});
