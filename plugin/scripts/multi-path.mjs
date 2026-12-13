// One computer on several relays, many computers on one relay, a relay dying
// and coming back, through the mod's real writer, transport, outbox and
// permission path (multi-path.ts says how; docs/relay-paths.md). Needs a built
// afar-core (`cargo build -p afar-core`) and the workspace's Wrangler, which
// runs the Worker in relay/ on 127.0.0.1.
//
//   node scripts/multi-path.mjs <absolute path to afar-core> [seconds]
//
// Prints one JSON object: for each phone whether it got every row and decision
// of its computer, phone 4's switch from the dead relay, phone 1 back on it,
// and each computer's decisions taken once.
import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { engineShim } from './engine-shim.mjs'

const entry = new URL('./multi-path.ts', import.meta.url)
const outfile = join(mkdtempSync(join(tmpdir(), 'afar-multi-path-')), 'multi-path.mjs')
await build({
  entryPoints: [fileURLToPath(entry)],
  bundle: true, platform: 'node', format: 'esm', target: 'es2023', outfile, logLevel: 'warning', plugins: [engineShim],
  // Paths to relay/ resolve from the script's own place, not the bundle's.
  define: { 'import.meta.url': JSON.stringify(entry.href) },
})
const run = spawnSync(process.execPath, [outfile, ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } })
process.exit(run.status ?? 1)
