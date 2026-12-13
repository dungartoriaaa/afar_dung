// Every way the Pair tab pairs a phone, end to end (pair-paths.ts says how).
// Needs a built afar-core (`cargo build -p afar-core`). Listens on 127.0.0.1 only.
//
//   node scripts/pair-paths.mjs <afar-core> [all|expired]
//
// Prints one JSON line of checks and exits 1 when any failed.
import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { engineShim } from './engine-shim.mjs'

const dir = mkdtempSync(join(tmpdir(), 'afar-pair-paths-'))
const bundle = (entry, outfile) => build({ entryPoints: [fileURLToPath(new URL(entry, import.meta.url))], bundle: true,
  platform: 'node', format: 'esm', target: 'es2023', outfile, logLevel: 'warning', plugins: [engineShim] })
const main = join(dir, 'pair-paths.mjs')
// One copy per Claude Code process: each keeps module state of its own.
const processes = ['hub.mjs', 'pane.mjs'].map(name => join(dir, name))
await bundle('./pair-paths.ts', main)
for (const outfile of processes) await bundle('./pair-delay-process.ts', outfile)
const [helper, ...rest] = process.argv.slice(2)
const run = spawnSync(process.execPath, [main, ...(helper ? [resolve(helper)] : []), ...rest], { stdio: 'inherit',
  env: { ...process.env, AFAR_PAIR_PROCESSES: processes.join(';') } })
process.exit(run.status ?? 1)
