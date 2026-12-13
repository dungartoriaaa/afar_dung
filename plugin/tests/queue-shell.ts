import type { EngineInterface } from 'claude-code'
import { backgroundCall, releaseShells, trackShell } from '../src/mirror/background'

/** On abort the foreground Bash hook returns the task Claude Code kept running. */
export function queueShell($: EngineInterface, sessionId: string, turnId: string, stopped: string[]) {
  const finish = trackShell(sessionId, turnId, 'Bash')!
  const abort = $.turn.abort
  Object.assign($.turn, { async abort(input: { turnId: string }) {
    await abort(input)
    const result = { backgroundTaskId: 'sleep', backgroundedByTurnAbort: true }
    backgroundCall(sessionId, { tool_use_id: 'call', tool: 'Bash', input: {}, result }, 1)
    finish(result)
    releaseShells(sessionId, turnId)
  } })
  Object.assign($, { tool: {
    check: async () => ({ decision: 'allow' }),
    call: async ({ task_id }: { task_id: string }) => { stopped.push('stop ' + task_id); return { result: {} } },
  } })
}
