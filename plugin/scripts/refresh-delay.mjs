// Pull to refresh end to end: the phone app in headless Chromium, the mod's
// real hub on the fake engine, a relay on 127.0.0.1 and the phone's distance
// between them (refresh-delay.ts says how). Needs a built afar-core
// (`cargo build -p afar-core`) and the app built (`cd web && npx vite build`).
//
//   node scripts/refresh-delay.mjs <afar-core> <web dist> [rtt ms] idle|busy [afar-net relay proxy, or -] [refreshes]
//
// Prints one JSON line and exits 1 when a refresh took longer than its bound.
import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { engineShim } from './engine-shim.mjs'

const dir = mkdtempSync(join(tmpdir(), 'afar-refresh-delay-'))
const outfile = join(dir, 'refresh-delay.mjs')
const seed = join(dir, 'seed.js')
await build({
  entryPoints: [fileURLToPath(new URL('./refresh-delay.ts', import.meta.url))],
  bundle: true, platform: 'node', format: 'esm', target: 'es2023', outfile, logLevel: 'warning', plugins: [engineShim],
})
await build({
  entryPoints: [fileURLToPath(new URL('./refresh-seed.ts', import.meta.url))],
  bundle: true, platform: 'browser', format: 'iife', target: 'es2022', outfile: seed, logLevel: 'warning',
})
const [helper, dist, ...rest] = process.argv.slice(2)
const args = [...[helper, dist].filter(Boolean).map(path => resolve(path)), ...rest]
const run = spawnSync(process.execPath, [outfile, ...args], { stdio: 'inherit', env: { ...process.env, AFAR_REFRESH_SEED: seed } })
process.exit(run.status ?? 1)
