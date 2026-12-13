// Many computers on one relay: C computers, each with its own room, keys and D
// devices, streaming and answering decisions on ONE relay on 127.0.0.1
// (relay-load.ts says how). No Claude Code, no network beyond loopback.
//
//   node scripts/relay-load.mjs worker [--computers 10] [--devices 3] [--closed none|half] [--seconds 30]
//        [--decide-every 8] [--shards n] [--tmp <folder>] [--no-lift] [--probe]
//        [--helper <afar-core>] [--via helper|http] [--url <relay> [--key <access key>]]
//        [--disrupt "<command>" --disrupt-after <seconds>]
//   node scripts/relay-load.mjs home --core <absolute path to afar-core> ...
//
// `worker` runs the TypeScript relay in relay/ under workerd with the same
// bundle and config as relay/Dockerfile; `home` runs `afar-core relay serve
// --team`. Computers hold the helper's socket (one `afar-core serve` each)
// when a helper binary is given (--core or --helper), else plain HTTP.
// The Worker allows 12 new rooms an hour per source address (relay/src/index.ts
// `limits`) and every generated computer is 127.0.0.1, so that limit is lifted
// with RELAY_ROOMS_PER_HOUR=0 unless --no-lift. --probe only creates
// rooms (--computers of them) and reports where the relay refuses.
// Prints one JSON line.
import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { engineShim } from './engine-shim.mjs'

const outfile = join(mkdtempSync(join(tmpdir(), 'afar-relay-load-bundle-')), 'relay-load.mjs')
await build({
  entryPoints: [fileURLToPath(new URL('./relay-load.ts', import.meta.url))],
  bundle: true, platform: 'node', format: 'esm', target: 'es2023', outfile, logLevel: 'warning', plugins: [engineShim],
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
})
const run = spawnSync(process.execPath, [outfile, ...process.argv.slice(2)], { stdio: 'inherit',
  env: { ...process.env, AFAR_RELAY_DIR: fileURLToPath(new URL('../../relay', import.meta.url)) } })
process.exit(run.status ?? 1)
