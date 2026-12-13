// Measures the delay from a streaming chunk on the computer to the phone
// drawing it, through the mod's real writer and transport, a relay and helper
// on 127.0.0.1 and a phone WebSocket (stream-delay.ts says how). Needs a built
// afar-core (`cargo build -p afar-core`) and the web package's dependencies.
//
//   node scripts/stream-delay.mjs <absolute path to afar-core> shared|helper|loopback
//
// Prints one JSON line: p50, p95 and max in milliseconds, for each chunk's
// arrival and drawing, a block's last text, and a tool row.
import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { engineShim } from './engine-shim.mjs'

const outfile = join(mkdtempSync(join(tmpdir(), 'afar-stream-delay-')), 'stream-delay.mjs')
await build({
  entryPoints: [fileURLToPath(new URL('./stream-delay.ts', import.meta.url))],
  bundle: true, platform: 'node', format: 'esm', target: 'es2023', outfile, logLevel: 'warning', plugins: [engineShim],
})
const run = spawnSync(process.execPath, [outfile, ...process.argv.slice(2)], { stdio: 'inherit' })
process.exit(run.status ?? 1)
