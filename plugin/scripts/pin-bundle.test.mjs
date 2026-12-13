// pin-bundle.mjs pins the helpers a test build carries in its plugin folder,
// with no download address, in the shape pin-core.mjs reads back. Run against
// a copy of core-release.ts in a temporary folder, never the real one.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const SCRIPT = fileURLToPath(new URL('./pin-bundle.mjs', import.meta.url))
const PIN_CORE = fileURLToPath(new URL('./pin-core.mjs', import.meta.url))
const PIN = fileURLToPath(new URL('../src/browser/core-release.ts', import.meta.url))
const sha = text => createHash('sha256').update(text).digest('hex')

/** Pins a folder holding `files` (name to content); then, given `sums`, a release over it with pin-core.mjs. */
function pinIn(files, sums) {
  const folder = mkdtempSync(join(tmpdir(), 'afar-pin-bundle-'))
  try {
    mkdirSync(join(folder, 'src', 'browser'), { recursive: true })
    mkdirSync(join(folder, 'helpers'))
    copyFileSync(PIN, join(folder, 'src', 'browser', 'core-release.ts'))
    for (const [name, text] of Object.entries(files)) writeFileSync(join(folder, 'helpers', name), text)
    const run = spawnSync(process.execPath, [SCRIPT, 'helpers'], { cwd: folder, encoding: 'utf8' })
    const pinned = readFileSync(join(folder, 'src', 'browser', 'core-release.ts'), 'utf8')
    if (!sums) return { run, pinned }
    writeFileSync(join(folder, 'SHA256SUMS'), sums)
    const release = spawnSync(process.execPath, [PIN_CORE, '0.2.0', 'SHA256SUMS'], { cwd: folder, encoding: 'utf8' })
    return { run, pinned, release, repinned: readFileSync(join(folder, 'src', 'browser', 'core-release.ts'), 'utf8') }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

test('the helpers in the folder are pinned by their SHA-256 as 0.1.0-test with no download address', () => {
  const { run, pinned } = pinIn({
    'afar-core-x86_64-pc-windows-msvc.exe': 'core win', 'afar-net-x86_64-pc-windows-msvc.exe': 'net win',
    'afar-core-aarch64-apple-darwin': 'core mac', 'afar-net-aarch64-apple-darwin': 'net mac',
    'afar-core-x86_64-unknown-linux-musl': 'core linux', 'README.txt': 'not a helper',
  })
  assert.equal(run.status, 0, run.stderr)
  assert.match(pinned, /version: '0\.1\.0-test',\n  baseUrl: '',\n/)
  assert.ok(pinned.includes(`  sha256: {\n    'x86_64-pc-windows-msvc': '${sha('core win')}',\n    'aarch64-apple-darwin': '${sha('core mac')}',\n` +
    `    'x86_64-unknown-linux-musl': '${sha('core linux')}',\n  },\n`))
  assert.ok(pinned.includes(`  netSha256: {\n    'x86_64-pc-windows-msvc': '${sha('net win')}',\n    'aarch64-apple-darwin': '${sha('net mac')}',\n  },\n}\n`))
})

test('a folder with no afar-core, or an afar-net without its afar-core, is not pinned', () => {
  const empty = pinIn({ 'afar-net-x86_64-pc-windows-msvc.exe': 'net' })
  assert.equal(empty.run.status, 1)
  assert.match(empty.run.stderr, /holds no afar-core-<target> file/)
  const lone = pinIn({ 'afar-core-x86_64-pc-windows-msvc.exe': 'core', 'afar-net-aarch64-apple-darwin': 'net' })
  assert.equal(lone.run.status, 1)
  assert.match(lone.run.stderr, /afar-net but no afar-core for aarch64-apple-darwin/)
  assert.equal(lone.pinned, readFileSync(PIN, 'utf8'))
})

test('a release pinned with pin-core.mjs afterwards replaces the test pin', () => {
  const targets = ['x86_64-pc-windows-msvc', 'aarch64-pc-windows-msvc', 'x86_64-apple-darwin', 'aarch64-apple-darwin',
    'x86_64-unknown-linux-musl', 'aarch64-unknown-linux-musl']
  const sums = ['afar-core', 'afar-net'].flatMap(program => targets.map(target =>
    `${'a'.repeat(64)}  ${program}-${target}${target.endsWith('-windows-msvc') ? '.exe' : ''}`)).join('\n') + '\n'
  const { run, release, repinned } = pinIn({ 'afar-core-x86_64-pc-windows-msvc.exe': 'core' }, sums)
  assert.equal(run.status, 0, run.stderr)
  assert.equal(release.status, 0, release.stderr)
  assert.match(repinned, /version: '0\.2\.0',\n  baseUrl: 'https:\/\/github\.com\/nk-batman21\/afar\/releases\/download\/core-v0\.2\.0\/',/)
  assert.doesNotMatch(repinned, /0\.1\.0-test/)
})
