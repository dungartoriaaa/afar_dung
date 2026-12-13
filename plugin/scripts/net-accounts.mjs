// One Linux server with many ways in: a company relay and two Tailscale
// identities publishing the relay on the server, phones paired on each, and
// two of the ways dying in turn (net-accounts.ts says how; docs/server.md).
// Needs a built afar-core (`cargo build -p afar-core`), afar-net
// (`cd net && go build`) and afar-net's test binary (`cd net && go test -c`),
// all for the machine it runs on. Linux or macOS: the stand-in nodes stop on SIGTERM.
//
//   node scripts/net-accounts.mjs <afar-core> <afar-net> <afar-net test binary> [seconds]
//   node scripts/net-accounts.mjs --bundle <file>    only bundles, to run the file elsewhere with Node 18 or newer
//
// Prints one JSON object: each identity and path, each phone's paths, switches,
// text and decisions, and who took each decision.
import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { engineShim } from './engine-shim.mjs'

const [first, second] = process.argv.slice(2)
const outfile = first === '--bundle' && second ? second : join(mkdtempSync(join(tmpdir(), 'afar-net-accounts-')), 'net-accounts.mjs')
await build({
  entryPoints: [fileURLToPath(new URL('./net-accounts.ts', import.meta.url))],
  bundle: true, platform: 'node', format: 'esm', target: 'node18', outfile, logLevel: 'warning', plugins: [engineShim],
})
if (first === '--bundle') process.exit(0)
// Node 18 has WebCrypto only behind this flag; later versions ignore it.
const run = spawnSync(process.execPath, ['--experimental-global-webcrypto', outfile, ...process.argv.slice(2)], { stdio: 'inherit' })
process.exit(run.status ?? 1)
