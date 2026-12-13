import type { EngineInterface } from 'claude-code'

import { host, systemTool } from '../compat/host'

// Node's `node` and `npx` on this computer, for deploying a relay with
// Wrangler (cloudflare.ts). On Windows npx is a .cmd script, which only
// cmd.exe runs; the only variable argument is a validated Worker name, and
// it looks for programs on PATH alone. A desktop app on macOS
// starts Claude Code with a short PATH, where a login shell finds Node from
// Homebrew and the like.
//
// Claude Desktop's package container on Windows keeps what these write under
// AppData (npm's cache, Wrangler's sign-in) to itself. That is fine here: the
// sign-in and the deploy both run in it, and the relay's files go to the
// plugin's data folder under the user profile, which is not redirected.

/**
 * The exact Wrangler release Afar deploys with: the one relay/package.json
 * pins (scripts/relay-bundle.test.mjs checks they match), never the newest.
 */
export const WRANGLER = 'wrangler@4.164.0'
/**
 * npx fetches it without running any package's install scripts: Wrangler's
 * own (esbuild, workerd, sharp) only check or link the platform binary npm
 * already installs as an optional dependency, and a deploy needs none of them.
 */
export const WRANGLER_NPX = ['--yes', '--ignore-scripts', WRANGLER] as const
/** The oldest Node Wrangler 4 runs on. */
export const NODE_MAJOR = 22

export type Ran = { exitCode: number; stdout: string; stderr: string }
/** How `node` and `npx` start here: through cmd.exe, by name, or through a login shell. */
export type Via = 'cmd' | 'direct' | 'login'
export type RunInit = { cwd?: string; env?: Record<string, string>; timeoutMs: number; stdin?: string }

/** The argument vector that runs `tool` with `args` the `via` way. */
export async function nodeArgv($: EngineInterface, via: Via, tool: 'node' | 'npx', args: readonly string[]): Promise<string[]> {
  if (via === 'cmd') return [await systemTool($, 'cmd.exe'), '/d', '/c', tool, ...args]
  if (via === 'direct') return [tool, ...args]
  // The arguments stay arguments: the script only runs them.
  const shell = await $.env.get('SHELL').catch(() => undefined)
  return [shell && /^\/[\w./-]+$/.test(shell) ? shell : '/bin/sh', '-lc', 'exec "$0" "$@"', tool, ...args]
}

/** Runs `node` or `npx`; undefined when it could not start. */
export async function runNode($: EngineInterface, via: Via, tool: 'node' | 'npx', args: readonly string[],
  init: RunInit): Promise<Ran | undefined> {
  const argv = await nodeArgv($, via, tool, args)
  // cmd.exe would otherwise look in the working folder before PATH.
  const env = via === 'cmd' ? { ...init.env, NoDefaultCurrentDirectoryInExePath: '1' } : init.env
  try {
    return await $.process.run(argv, { ...init, ...(env && { env }) }) as Ran
  } catch {
    return undefined
  }
}

/** Where Node runs here and is new enough for Wrangler, or why not, in one line. */
export async function findNode($: EngineInterface): Promise<{ via: Via } | { problem: string }> {
  const ways: Via[] = (await host($)).isWindows ? ['cmd'] : ['direct', 'login']
  for (const via of ways) {
    const ran = await runNode($, via, 'node', ['--version'], { timeoutMs: 20_000 })
    const version = ran?.exitCode === 0 ? ran.stdout.trim() : ''
    const major = Number(/^v(\d+)\./.exec(version)?.[1])
    if (!version) continue
    if (!(major >= NODE_MAJOR)) return { problem: `Setting it up needs Node ${NODE_MAJOR} or newer; this computer has Node ${version}.` }
    return { via }
  }
  return { problem: 'Setting it up needs Node (nodejs.org), which this computer does not have.' }
}
