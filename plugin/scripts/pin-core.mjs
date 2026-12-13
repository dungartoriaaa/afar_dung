// Pins an afar-core release for the mod's helper download: reads the
// release's SHA256SUMS and rewrites CORE_RELEASE in src/browser/core-release.ts,
// which /afar chrome connect checks every download against, with the same
// release's afar-net builds for the relay with no server. Run from plugin/
// after the release workflow has published core-v<version>, then rebuild the
// mod (docs/deploy.md, "Releasing afar-core"):
//
//   node scripts/pin-core.mjs <version> <path to SHA256SUMS>
import { readFileSync, writeFileSync } from 'node:fs'

const RELEASES = 'https://github.com/nk-batman21/afar/releases/download/'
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
  console.error(`pin-core: ${message}`)
  process.exit(1)
}

const [version, sumsFile, ...extra] = process.argv.slice(2)
if (!version || !sumsFile || extra.length) fail('usage: node scripts/pin-core.mjs <version> <path to SHA256SUMS>')
if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?$/.test(version)) fail(`${version} is not a version like 0.2.0`)

// sha256sum's lines: the hex digest, a space, then a space (text) or * (binary) and the name.
const listed = new Map()
for (const line of readFileSync(sumsFile, 'utf8').split(/\r?\n/)) {
  if (!line.trim()) continue
  const match = /^([0-9a-fA-F]{64}) [ *](\S+)$/.exec(line.trim())
  if (!match) fail(`not a SHA256SUMS line: ${line}`)
  listed.set(match[2], match[1].toLowerCase())
}

// Every build or none: a release missing one would leave that computer with no helper.
function sumsOf(program) {
  return TARGETS.map(target => {
    const name = `${program}-${target}${target.endsWith('-windows-msvc') ? '.exe' : ''}`
    const sum = listed.get(name)
    if (!sum) fail(`${sumsFile} lists no ${name}`)
    return `    '${target}': '${sum}',`
  })
}

const block = [
  `/** afar-core ${version}, pinned from its release's SHA256SUMS. */`,
  'export const CORE_RELEASE: CorePin = {',
  `  version: '${version}',`,
  `  baseUrl: '${RELEASES}core-v${version}/',`,
  '  sha256: {',
  ...sumsOf('afar-core'),
  '  },',
  '  netSha256: {',
  ...sumsOf('afar-net'),
  '  },',
  '}',
  '',
].join('\n')

const source = readFileSync(PIN, 'utf8')
const pinned = /\/\*\*[^\n]*\*\/\nexport const CORE_RELEASE: CorePin = \{\n[\s\S]*?\n\}\n/
if (!pinned.test(source)) fail(`${PIN}: CORE_RELEASE is not in the shape this script writes`)
writeFileSync(PIN, source.replace(pinned, block))
console.log(`pinned afar-core and afar-net ${version} in ${PIN}; now run node scripts/build.mjs`)
