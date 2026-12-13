// The measuring and end-to-end scripts bundle the mod's modules with esbuild
// and run them under plain Node, where 'claude-code' does not exist: each one
// must bundle with the engine shim (engine-shim.mjs), so a mod module that
// starts importing the engine at run time cannot break them unnoticed.
// Plain Node (node --test).
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { engineShim } from './engine-shim.mjs'

const SCRIPTS = new URL('./', import.meta.url)
// The page seed runs in the browser and never loads the mod.
const entries = readdirSync(SCRIPTS).filter(name => name.endsWith('.ts') && name !== 'refresh-seed.ts')

test('every script bundles for Node with the engine shim', async () => {
  assert.ok(entries.includes('many-devices.ts') && entries.includes('pair-paths.ts'))
  for (const name of entries) {
    const result = await build({ entryPoints: [fileURLToPath(new URL(name, SCRIPTS))], bundle: true, platform: 'node', format: 'esm',
      target: 'es2023', write: false, logLevel: 'silent', plugins: [engineShim] }).catch(error => ({ errors: error.errors }))
    assert.deepEqual(result.errors.map(e => e.text), [], name)
  }
})

test('every runner that bundles the mod uses the engine shim', () => {
  for (const name of readdirSync(SCRIPTS).filter(n => n.endsWith('.mjs') && !n.endsWith('.test.mjs'))) {
    const text = readFileSync(new URL(name, SCRIPTS), 'utf8')
    if (!/platform: 'node'/.test(text)) continue
    assert.match(text, /plugins: \[engineShim\]/, name)
  }
})
