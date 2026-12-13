// Release guard for installed copies (docs/updating.md). Claude Code
// updates an installed Afar only when plugin.json's `version` is higher than
// the one it installed, so a release that changes what the plugin ships
// without raising it never reaches anyone. Compares the working tree with a
// base (the last release's commit, or origin/main by default) and fails when
// shipped files changed and the version did not go up.
//
//   node scripts/version-check.mjs [base]
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** What Claude Code copies and runs from plugin/: a change here is a release. Tests, sources and docs alone are not. */
export const SHIPPED = ['plugin/.claude-plugin', 'plugin/hooks', 'plugin/skills', 'plugin/relay-bundle', 'plugin/bin']

const VERSION = /^(\d{1,9})\.(\d{1,9})\.(\d{1,9})(?:-([0-9A-Za-z.-]{1,20}))?$/

/** Whether `a` is a later version than `b`, as Afar compares them (plugin/src/update/release.ts). */
export function isNewer(a, b) {
  const x = VERSION.exec(a ?? '')
  const y = VERSION.exec(b ?? '')
  if (!x || !y) return false
  for (let i = 1; i <= 3; i++) if (Number(x[i]) !== Number(y[i])) return Number(x[i]) > Number(y[i])
  if (x[4] === y[4]) return false
  if (x[4] === undefined) return true
  if (y[4] === undefined) return false
  return x[4] > y[4]
}

/** The problem with a release, or undefined when it may go out. */
export function versionProblem({ changed, baseVersion, version }) {
  if (!VERSION.test(version ?? '')) return `plugin/.claude-plugin/plugin.json has version "${version}", which is not a plain x.y.z version.`
  if (!changed.length || baseVersion === undefined) return undefined
  if (isNewer(version, baseVersion)) return undefined
  const files = changed.slice(0, 5).join(', ') + (changed.length > 5 ? ', ...' : '')
  return `The plugin changed (${files}) but plugin/.claude-plugin/plugin.json still says ${version}, ` +
    `not higher than ${baseVersion}: Claude Code would not update installed copies. Raise "version" in plugin.json.`
}

const git = (root, args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

export function check(root, base) {
  const changed = git(root, ['diff', '--name-only', base, '--', ...SHIPPED]).split('\n').map(line => line.trim()).filter(Boolean)
  let baseVersion
  try { baseVersion = JSON.parse(git(root, ['show', `${base}:plugin/.claude-plugin/plugin.json`])).version } catch { baseVersion = undefined }
  const { version } = JSON.parse(readFileSync(join(root, 'plugin', '.claude-plugin', 'plugin.json'), 'utf8'))
  return { changed, baseVersion, version, problem: versionProblem({ changed, baseVersion, version }) }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const base = process.argv[2] ?? 'origin/main'
  const here = fileURLToPath(new URL('.', import.meta.url))
  const root = git(here, ['rev-parse', '--show-toplevel']).trim()
  try {
    git(root, ['rev-parse', '--verify', '--quiet', base + '^{commit}'])
  } catch {
    console.error(`version-check: no commit named ${base}; fetch it first or name the last release's commit.`)
    process.exit(2)
  }
  const result = check(root, base)
  if (result.problem) {
    console.error('version-check: ' + result.problem)
    process.exit(1)
  }
  console.log(result.baseVersion === undefined ? `version-check: ${base} has no plugin.json; this is the first release, at ${result.version}.`
    : result.changed.length ? `version-check: plugin ${result.version} is higher than ${result.baseVersion} at ${base}; installed copies will update.`
      : `version-check: nothing the plugin ships changed since ${base}.`)
}
