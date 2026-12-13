// Pins the helpers a test build of Afar carries in its plugin folder: reads a
// folder of afar-core-<target>[.exe] and afar-net-<target>[.exe], named as a
// release names them, and rewrites CORE_RELEASE in src/browser/core-release.ts
// with their SHA-256, version 0.1.0-test and no download address, so Afar sets
// up only the copies in the plugin's bin/ folder (core-download.ts). Run from
// plugin/, then rebuild the mod and copy the same files into the packaged
// plugin's bin/. A real release is pinned with pin-core.mjs instead.
//
//   node scripts/pin-bundle.mjs <folder of helpers>
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const VERSION = '0.1.0-test'
const TARGETS = [
  'x86_64-pc-windows-msvc',
  'aarch64-pc-windows-msvc',
  'x86_64-apple-darwin',
  'aarch64-apple-darwin',
  'x86_64-unknown-linux-musl',
  'aarch64-unknown-linux-musl',
]
const PIN = 'src/browser/core-release.ts'

function fail(message) {
  console.error(`pin-bundle: ${message}`)
  process.exit(1)
}

const [folder, ...extra] = process.argv.slice(2)
if (!folder || extra.length) fail('usage: node scripts/pin-bundle.mjs <folder of helpers>')

const names = new Set(readdirSync(folder))
const fileName = (program, target) => `${program}-${target}${target.endsWith('-windows-msvc') ? '.exe' : ''}`

/** The pinned lines for each target the folder holds `program` for. */
function sumsOf(program) {
  return TARGETS.filter(target => names.has(fileName(program, target))).map(target => {
    const sum = createHash('sha256').update(readFileSync(join(folder, fileName(program, target)))).digest('hex')
    return `    '${target}': '${sum}',`
  })
}

const core = sumsOf('afar-core')
const net = sumsOf('afar-net')
if (!core.length) fail(`${folder} holds no afar-core-<target> file`)
// Each computer gets both or neither: the relay with no server needs afar-core to run afar-net.
const targetsOf = lines => lines.map(line => line.trim().split("'")[1])
const lone = targetsOf(net).filter(target => !targetsOf(core).includes(target))
if (lone.length) fail(`${folder} holds afar-net but no afar-core for ${lone.join(', ')}`)

const block = [
  `/** A test build's helpers, bundled in the plugin's bin/ folder and pinned by scripts/pin-bundle.mjs: nothing is downloaded. */`,
  'export const CORE_RELEASE: CorePin = {',
  `  version: '${VERSION}',`,
  "  baseUrl: '',",
  '  sha256: {',
  ...core,
  '  },',
  ...(net.length ? ['  netSha256: {', ...net, '  },'] : []),
  '}',
  '',
].join('\n')

const source = readFileSync(PIN, 'utf8')
const pinned = /\/\*\*[^\n]*\*\/\nexport const CORE_RELEASE: CorePin = \{\n[\s\S]*?\n\}\n/
if (!pinned.test(source)) fail(`${PIN}: CORE_RELEASE is not in the shape this script writes`)
writeFileSync(PIN, source.replace(pinned, block))
console.log(`pinned ${core.length} afar-core and ${net.length} afar-net builds as ${VERSION} in ${PIN}; ` +
  'now run node scripts/build.mjs and put the same files in the plugin\'s bin/ folder')
