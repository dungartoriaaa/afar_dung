// The relay the mod deploys to a person's own Cloudflare account
// (relay-bundle/, made by build.mjs from relay/). Plain Node (node --test):
// the mod's own tests run inside Claude Code, where the plugin's files are not
// read from disk. CI checks the bundle matches its source.
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { test } from 'node:test'

const bundle = new URL('../relay-bundle/', import.meta.url)
const toml = readFileSync(new URL('wrangler.toml', bundle), 'utf8')

test('the Worker is one module exporting the relay and its Durable Objects, well under a Worker size limit', () => {
  const worker = readFileSync(new URL('worker.js', bundle), 'utf8')
  assert.ok(statSync(new URL('worker.js', bundle)).size < 96 * 1024)
  assert.match(worker, /^export \{[^}]*\bBudget\b[^}]*\bRoom\b[^}]*\bindex_default as default\b/m)
  // Nothing to fetch at deploy time: the Workers runtime's own module alone.
  for (const line of worker.match(/^import .*$/gm) ?? []) assert.match(line, / from "cloudflare:workers";$/)
})

test('its wrangler.toml uploads the bundle as it is, with the bindings and migration the relay needs and no share', () => {
  assert.match(toml, /^name = "afar-relay"$/m)
  assert.match(toml, /^main = "worker\.js"\nno_bundle = true\nworkers_dev = true\nfind_additional_modules = false$/m)
  assert.match(toml, /\[\[durable_objects\.bindings\]\]\nname = "ROOMS"\nclass_name = "Room"/)
  assert.match(toml, /\[\[durable_objects\.bindings\]\]\nname = "BUDGET"\nclass_name = "Budget"/)
  assert.match(toml, /\[\[migrations\]\]\ntag = "v1"\nnew_sqlite_classes = \["Room", "Budget"\]/)
  assert.match(toml, /^ROOM_DAILY_BUDGET = "0"$/m)
  assert.match(toml, /^ALLOWED_APP_ORIGINS = "https:\/\/afar-app\.afarhq\.workers\.dev"$/m)
  // No dev port, and no cron: a free account has five, and only the shared relay's TURN check uses one.
  assert.doesNotMatch(toml, /^\[(dev|triggers)\]/m)
})

test('it serves the phone app from app/ beside the Worker, with the Worker answering every request first', () => {
  assert.match(toml, /\n\[assets\]\ndirectory = "app"\nbinding = "ASSETS"\nrun_worker_first = true\nhtml_handling = "none"\nnot_found_handling = "none"\n$/)
  // The shared relay never serves the app.
  assert.doesNotMatch(readFileSync(new URL('../../relay/wrangler.toml', import.meta.url), 'utf8'), /^\[assets\]/m)
})

test('the mod deploys it with the exact Wrangler release the relay pins, never the newest', () => {
  const pinned = JSON.parse(readFileSync(new URL('../../relay/package.json', import.meta.url), 'utf8')).devDependencies.wrangler
  assert.match(pinned, /^\d+\.\d+\.\d+$/)
  const node = readFileSync(new URL('../src/own-relay/node.ts', import.meta.url), 'utf8')
  assert.ok(node.includes(`\nexport const WRANGLER = 'wrangler@${pinned}'\n`), `node.ts does not deploy with wrangler@${pinned}`)
})
