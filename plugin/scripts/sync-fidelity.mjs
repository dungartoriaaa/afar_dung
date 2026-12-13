// The sync fidelity checker: replays transcripts through the mod's mirror into
// the phone's thread and compares it with what Claude Code shows
// (sync-fidelity.ts says how). Reads only the files named; prints a JSON report.
//
//   node scripts/sync-fidelity.mjs <transcript.jsonl>... [--verbose]
import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { engineShim } from './engine-shim.mjs'

const outfile = join(mkdtempSync(join(tmpdir(), 'afar-sync-fidelity-')), 'sync-fidelity.mjs')
await build({
  entryPoints: [fileURLToPath(new URL('./sync-fidelity.ts', import.meta.url))],
  bundle: true, platform: 'node', format: 'esm', target: 'es2023', outfile, logLevel: 'warning', plugins: [engineShim],
})
const run = spawnSync(process.execPath, ['--max-old-space-size=4096', outfile, ...process.argv.slice(2)], { stdio: 'inherit' })
process.exit(run.status ?? 1)
