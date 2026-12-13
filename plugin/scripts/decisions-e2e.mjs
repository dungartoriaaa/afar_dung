// Every question and approval the computer shows reaches the phones, and an
// answer on either side closes it on both: the mod's real approvals and
// transport, a relay on 127.0.0.1 and phone WebSockets (decisions-e2e.ts says
// how). Needs a built afar-core (`cargo build -p afar-core`).
//
//   node scripts/decisions-e2e.mjs <absolute path to afar-core>
//
// Prints one JSON line per kind and exits 1 when any kind failed.
import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { engineShim } from './engine-shim.mjs'

const outfile = join(mkdtempSync(join(tmpdir(), 'afar-decisions-e2e-')), 'decisions-e2e.mjs')
await build({
  entryPoints: [fileURLToPath(new URL('./decisions-e2e.ts', import.meta.url))],
  bundle: true, platform: 'node', format: 'esm', target: 'es2023', outfile, logLevel: 'warning', plugins: [engineShim],
})
const run = spawnSync(process.execPath, [outfile, ...process.argv.slice(2)], { stdio: 'inherit' })
process.exit(run.status ?? 1)
