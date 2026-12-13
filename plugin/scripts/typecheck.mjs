// Type-checks the mod against the API declarations Claude Code lays in
// .claude-plugin/types when it loads the mod from a --plugin-dir folder.
// Those files are not committed, so a machine without them skips the check.
import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const run = (args, cwd = '.') => spawnSync('tsc', args, { stdio: 'inherit', shell: true, cwd }).status ?? 1

if (!existsSync('.claude-plugin/types/claude-code/index.d.ts')) {
  console.log('plugin typecheck skipped: start Claude Code once with --plugin-dir plugin to lay the API types')
  process.exit(0)
}
process.exit(run(['-p', 'tsconfig.json']))
