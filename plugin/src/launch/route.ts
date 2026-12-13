import type { EngineInterface } from 'claude-code'

// Which way a new session from a device starts is decided by the kind of host
// reading the ask, never by what happens to be installed (owner's decision,
// 2026-12-09):
// - `desktop`: this process is a session Claude Desktop runs. The person uses
//   Desktop here, so the new session opens in Desktop, under Desktop's own
//   engine and sign-in (launch/desktop.ts). The Claude Code CLI on PATH may be
//   another build signed in to another account: it is never started as a
//   stand-in, and a start Desktop cannot make fails with its reason.
// - `cli`: a terminal session or the background host (a server, a computer
//   with the CLI alone): a terminal window, a tmux session or no window
//   (launch/terminal.ts, launch/headless.ts).

export type HostKind = 'desktop' | 'cli'

/** Claude Desktop sets this for the Claude Code it runs (seen on 2.1.287 to 2.1.337). */
const DESKTOP_ENTRYPOINT = 'claude-desktop'

export async function hostKind($: EngineInterface): Promise<HostKind> {
  const entry = await $.env.get('CLAUDE_CODE_ENTRYPOINT').catch(() => undefined)
  return entry === DESKTOP_ENTRYPOINT ? 'desktop' : 'cli'
}

/** Where a session runs, as phones show it: Claude Desktop, the VS Code extension, or a terminal (any other). */
export type Environment = 'desktop' | 'vscode' | 'cli'

/** The VS Code extension sets this for the Claude Code it runs. */
const VSCODE_ENTRYPOINT = 'claude-vscode'

/**
 * Whether a session starting with `surface` runs in Claude Desktop. Desktop runs its sessions as an SDK host, which
 * can start with no surface yet (2.1.341): its entrypoint then says whose the session is.
 */
export async function startsInDesktop($: EngineInterface, surface: string | null | undefined): Promise<boolean> {
  if (surface === 'desktop') return true
  return (surface === null || surface === undefined) && (await hostKind($)) === 'desktop'
}

export async function sessionEnvironment($: EngineInterface): Promise<Environment> {
  const entry = await $.env.get('CLAUDE_CODE_ENTRYPOINT').catch(() => undefined)
  return entry === DESKTOP_ENTRYPOINT ? 'desktop' : entry === VSCODE_ENTRYPOINT ? 'vscode' : 'cli'
}

/** Where a phone asks a new session to start (`session.new` `environment`), and the kind of host that starts it. */
export type StartEnvironment = 'desktop' | 'terminal'

export function routeOf(environment: string): HostKind | undefined {
  return environment === 'desktop' ? 'desktop' : environment === 'terminal' ? 'cli' : undefined
}
