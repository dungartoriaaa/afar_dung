import type { EngineInterface } from 'claude-code'
import { systemTool } from '../compat/host'

// A session a Claude Code without Afar runs now, seen by its process: one
// started with `--resume <id>` or `--session-id <id>` names its id on its
// command line, however long it has been idle or in one tool call. One picked
// in Claude Code's own list (`claude --resume` alone, `/resume`, `--continue`)
// names none: for those the transcript's last write is the only sign
// (launch/resume.ts RUNNING_MS).

/** Counts the processes whose command line holds the id in AFAR_LAUNCH_SESSION: the id never reaches a command line. */
export const WINDOWS_NAMED = '$id = $env:AFAR_LAUNCH_SESSION; ' +
  '@(Get-CimInstance Win32_Process -ErrorAction Stop | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($id) }).Count'

/**
 * Whether a process on this computer names `sessionId` (a checked session id)
 * on its command line; undefined when the computer would not say.
 */
export async function namedByProcess($: EngineInterface, sessionId: string, isWindows: boolean): Promise<boolean | undefined> {
  try {
    if (isWindows) {
      const program = await systemTool($, 'WindowsPowerShell\\v1.0\\powershell.exe')
      const ran = await $.process.run(
        [program, '-NoProfile', '-NonInteractive', '-Command', WINDOWS_NAMED],
        { env: { AFAR_LAUNCH_SESSION: sessionId }, timeoutMs: 15_000 })
      const count = Number(ran.stdout.trim())
      return ran.exitCode === 0 && ran.stdout.trim() !== '' && Number.isInteger(count) ? count > 0 : undefined
    }
    const ran = await $.process.run(['ps', '-A', '-o', 'args='], { timeoutMs: 15_000 })
    return ran.exitCode === 0 ? ran.stdout.split('\n').some(line => line.includes(sessionId)) : undefined
  } catch {
    return undefined
  }
}
