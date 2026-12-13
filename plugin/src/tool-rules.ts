import type { EngineInterface } from 'claude-code'
import { askAnywhere } from './mirror/asks'

// The mod's own tools are served at tool.call, ahead of Claude Code's dialog:
// from 2.1.335 no glob hears tool.run, and 2.1.287 refuses a module that names
// it, so one module cannot reach tool.run on both. Claude Code's verdict still
// decides whether a call may go on.

/**
 * A bare ask is the mode's ordinary decision. A rule, policy or hook asking for
 * the person needs a fresh answer on this computer before the tool can run.
 */
export async function deniedByRules($: EngineInterface, input: Record<string, unknown> & { tool: string },
  isPersonHere: boolean): Promise<{ deny: string } | undefined> {
  const { tool, tool_use_id: _id, ...args } = input
  const name = tool.replace(/^mcp__afar__/, '')
  try {
    const verdict = await $.tool.check({ tool, input: args })
    if (verdict.decision === 'deny' || verdict.ceiling === 'deny') {
      return { deny: verdict.reason || `Claude Code's permission settings do not allow ${name}.` }
    }
    if (verdict.decision !== 'ask' && verdict.decision !== 'allow') throw new Error('Unknown permission decision')
    if (verdict.ceiling === 'ask' || (verdict.decision === 'ask' && (verdict.rule || verdict.setting || verdict.hook || verdict.plugin))) {
      const yes = 'Allow once'
      if (!isPersonHere || await askAnywhere($, `Claude Code requires your permission to run ${name}. Allow this call?`,
        { header: 'Tool permission', options: ['Not now', yes], phone: 'show' }).catch(() => undefined) !== yes) {
        return { deny: `This computer did not approve ${name}.` }
      }
    }
    return undefined
  } catch {
    return { deny: `Afar could not read Claude Code's permission settings for ${name}, so ${name} did not run.` }
  }
}
