// version-check.mjs fails a release that changes what the plugin ships
// without raising plugin.json's version. Run against a throwaway repository.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

import { isNewer, versionProblem } from './version-check.mjs'

const SCRIPT = fileURLToPath(new URL('./version-check.mjs', import.meta.url))

test('versions compare as numbers, a pre-release before its release', () => {
  assert.equal(isNewer('0.1.1', '0.1.0'), true)
  assert.equal(isNewer('0.10.0', '0.9.0'), true)
  assert.equal(isNewer('0.1.0', '0.1.0'), false)
  assert.equal(isNewer('0.2.0', '0.2.0-rc.1'), true)
  assert.equal(isNewer('0.2.0-rc.1', '0.2.0'), false)
})

test('a shipped change needs a higher version; tests or sources alone do not', () => {
  assert.equal(versionProblem({ changed: [], baseVersion: '0.1.0', version: '0.1.0' }), undefined)
  assert.equal(versionProblem({ changed: ['plugin/hooks/register.js'], baseVersion: '0.1.0', version: '0.1.1' }), undefined)
  assert.match(versionProblem({ changed: ['plugin/hooks/register.js'], baseVersion: '0.1.0', version: '0.1.0' }), /Raise "version"/)
  assert.match(versionProblem({ changed: [], baseVersion: '0.1.0', version: 'next' }), /not a plain x\.y\.z/)
})

/** A repository with a plugin at 0.1.0 committed, the working tree then changed by `change`. */
function repository(change) {
  const root = mkdtempSync(join(tmpdir(), 'afar-version-'))
  const run = (...args) => execFileSync('git', ['-C', root, ...args], { stdio: 'ignore' })
  mkdirSync(join(root, 'plugin', '.claude-plugin'), { recursive: true })
  mkdirSync(join(root, 'plugin', 'hooks'), { recursive: true })
  mkdirSync(join(root, 'plugin', 'scripts'), { recursive: true })
  mkdirSync(join(root, 'plugin', 'tests'), { recursive: true })
  writeFileSync(join(root, 'plugin', '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'afar', version: '0.1.0' }))
  writeFileSync(join(root, 'plugin', 'hooks', 'register.js'), 'export const register = () => {}\n')
  writeFileSync(join(root, 'plugin', 'tests', 'a.test.ts'), '\n')
  copyFileSync(SCRIPT, join(root, 'plugin', 'scripts', 'version-check.mjs'))
  run('init', '-q')
  run('-c', 'user.name=test', '-c', 'user.email=test@example.com', 'add', '.')
  run('-c', 'user.name=test', '-c', 'user.email=test@example.com', 'commit', '-q', '-m', 'release 0.1.0')
  run('tag', 'v0.1.0')
  change(root)
  const result = spawnSync(process.execPath, [join(root, 'plugin', 'scripts', 'version-check.mjs'), 'v0.1.0'], { encoding: 'utf8' })
  rmSync(root, { recursive: true, force: true })
  return result
}

test('the script fails a rebuilt bundle at the same version and passes one with the version raised', () => {
  const same = repository(root => writeFileSync(join(root, 'plugin', 'hooks', 'register.js'), 'export const register = () => 1\n'))
  assert.equal(same.status, 1, same.stdout)
  assert.match(same.stderr, /plugin\/hooks\/register\.js/)
  const raised = repository(root => {
    writeFileSync(join(root, 'plugin', 'hooks', 'register.js'), 'export const register = () => 1\n')
    writeFileSync(join(root, 'plugin', '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'afar', version: '0.1.1' }))
  })
  assert.equal(raised.status, 0, raised.stderr)
  assert.match(raised.stdout, /0\.1\.1 is higher than 0\.1\.0/)
  const testsOnly = repository(root => writeFileSync(join(root, 'plugin', 'tests', 'a.test.ts'), '// more\n'))
  assert.equal(testsOnly.status, 0, testsOnly.stderr)
  assert.match(testsOnly.stdout, /nothing the plugin ships changed/)
})
