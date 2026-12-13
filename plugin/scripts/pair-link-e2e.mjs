// Pair-by-link end to end in headless Chromium (pair-link-e2e.ts says how).
// Needs a built afar-core (`cargo build -p afar-core`), the built web app
// (`cd web && npx vite build`), Playwright's Chromium (or AFAR_CHROME) and `sh`.
// Listens on 127.0.0.1 only: the relay on a free port, the app on 5174.
//
//   node scripts/pair-link-e2e.mjs <absolute path to afar-core>
import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { engineShim } from './engine-shim.mjs'

const outfile = join(mkdtempSync(join(tmpdir(), 'afar-pair-link-e2e-')), 'pair-link-e2e.mjs')
await build({
  entryPoints: [fileURLToPath(new URL('./pair-link-e2e.ts', import.meta.url))],
  bundle: true, platform: 'node', format: 'esm', target: 'es2023', outfile, logLevel: 'warning', plugins: [engineShim],
})
const root = fileURLToPath(new URL('../..', import.meta.url))
const run = spawnSync(process.execPath, [outfile, ...process.argv.slice(2, 3), root], { stdio: 'inherit' })
process.exit(run.status ?? 1)
