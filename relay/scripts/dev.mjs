import { spawnSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"

const relay = fileURLToPath(new URL("../", import.meta.url))
const require = createRequire(import.meta.url)
const manifest = require.resolve("wrangler/package.json")
const cli = path.resolve(path.dirname(manifest), require(manifest).bin.wrangler)
// A local vars file can supply the owner's own phone dev origin.
const localVars = path.join(relay, ".dev.vars")
const hasOrigins = existsSync(localVars) && /^\s*(?:export\s+)?ALLOWED_APP_ORIGINS\s*=/m.test(readFileSync(localVars, "utf8"))
const defaults = hasOrigins ? [] :
  ["--var", "ALLOWED_APP_ORIGINS:http://127.0.0.1:5174,http://localhost:5174"]
const result = spawnSync(process.execPath, [cli, "dev", "--local", ...defaults, ...process.argv.slice(2)], {
  cwd: relay, stdio: "inherit",
})
if (result.error) throw result.error
process.exitCode = result.status ?? 1
