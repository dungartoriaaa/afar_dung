import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

test('the shipped session.start matcher keeps both boolean values readable by Claude Code', () => {
  const hooks = readFileSync(new URL('../hooks/register.js', import.meta.url), 'utf8')
  // The runtime evaluates [!0,!1] the same way, but the static hook scanner reports [?|?].
  const matcher = /\(\s*["']session\.start["']\s*,\s*\{\s*isInteractive\s*:\s*\[([^\]]*)\]/.exec(hooks)
  assert.deepEqual(matcher?.[1].split(',').map(value => value.trim()), ['true', 'false'])
})

test('the scanner can follow register and the engine calls by name', () => {
  const hooks = readFileSync(new URL('../hooks/register.js', import.meta.url), 'utf8')
  assert.match(hooks, /export function register\(on\d*\)/)
  assert.match(hooks, /\$\d*\.session\.id\(\)/)
  assert.match(hooks, /on\d*\("session\.start",/)
})
