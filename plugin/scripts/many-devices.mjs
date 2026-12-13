// Many devices and sessions on one relay, through the mod's real writer,
// transport and permission path, a relay and helper on 127.0.0.1 and one
// WebSocket per phone (many-devices.ts says how). Needs a built afar-core
// (`cargo build -p afar-core`).
//
//   node scripts/many-devices.mjs <absolute path to afar-core> shared|helper|loopback [open phones] [sessions] [closed phones] [seconds] [phones on a second relay] [fail]
//
// Prints one JSON line: chunk-to-phone delay (the median of the phones' p50s
// and their worst p95), whether every phone got every message once, decisions
// taken once and cleared on every phone, the computer's CPU, memory and
// requests, and what the relay kept for the closed phones.
import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { engineShim } from './engine-shim.mjs'

const outfile = join(mkdtempSync(join(tmpdir(), 'afar-many-devices-')), 'many-devices.mjs')
await build({
  entryPoints: [fileURLToPath(new URL('./many-devices.ts', import.meta.url))],
  bundle: true, platform: 'node', format: 'esm', target: 'es2023', outfile, logLevel: 'warning', plugins: [engineShim],
})
const run = spawnSync(process.execPath, [outfile, ...process.argv.slice(2)], { stdio: 'inherit' })
process.exit(run.status ?? 1)
