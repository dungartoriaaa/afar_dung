// pin-core.mjs pins one release for both downloads: afar-core for the Chrome
// helper and afar-net for the relay with no server. Run against a copy of
// core-release.ts in a temporary folder, never the real one.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const SCRIPT = fileURLToPath(new URL('./pin-core.mjs', import.meta.url))
const PIN = fileURLToPath(new URL('../src/browser/core-release.ts', import.meta.url))
const TARGETS = ['x86_64-pc-windows-msvc', 'aarch64-pc-windows-msvc', 'x86_64-apple-darwin', 'aarch64-apple-darwin',
  'x86_64-unknown-linux-musl', 'aarch64-unknown-linux-musl']

function sums(programs) {
  return programs.flatMap((program, p) => TARGETS.map((target, t) =>
    `${String(p * 6 + t).repeat(64).slice(0, 64)}  ${program}-${target}${target.endsWith('-windows-msvc') ? '.exe' : ''}`)).join('\n') + '\n'
}

function pinIn(sumsText) {
  const folder = mkdtempSync(join(tmpdir(), 'afar-pin-'))
  try {
    mkdirSync(join(folder, 'src', 'browser'), { recursive: true })
    copyFileSync(PIN, join(folder, 'src', 'browser', 'core-release.ts'))
    writeFileSync(join(folder, 'SHA256SUMS'), sumsText)
    const run = spawnSync(process.execPath, [SCRIPT, '0.2.0', 'SHA256SUMS'], { cwd: folder, encoding: 'utf8' })
    return { run, pinned: readFileSync(join(folder, 'src', 'browser', 'core-release.ts'), 'utf8') }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

test('a release is pinned with afar-core and afar-net for all six builds', () => {
  const { run, pinned } = pinIn(sums(['afar-core', 'afar-net']))
  assert.equal(run.status, 0, run.stderr)
  assert.match(pinned, /version: '0\.2\.0',\n  baseUrl: 'https:\/\/github\.com\/nk-batman21\/afar\/releases\/download\/core-v0\.2\.0\/',/)
  assert.match(pinned, /  sha256: \{\n    'x86_64-pc-windows-msvc': '0{64}',[\s\S]*?'aarch64-unknown-linux-musl': '5{64}',\n  \},/)
  assert.match(pinned, /  netSha256: \{\n    'x86_64-pc-windows-msvc': '6{64}',[\s\S]*?'aarch64-unknown-linux-musl': '(?:11){32}',\n  \},\n\}/)
})

test('a release without every afar-net build is not pinned', () => {
  const { run, pinned } = pinIn(sums(['afar-core']))
  assert.equal(run.status, 1)
  assert.match(run.stderr, /lists no afar-net-x86_64-pc-windows-msvc\.exe/)
  assert.equal(pinned, readFileSync(PIN, 'utf8'))
})
