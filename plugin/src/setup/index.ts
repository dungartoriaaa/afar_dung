import type { EngineInterface, ToolSpec } from 'claude-code'
import { canAsk } from '../browser/index'
import { TOOL_PREFIX } from '../browser/tools'
import { features } from '../compat/features'
import { serveSetupTool, type Reply, type SetupPane } from './serve'
import { SETUP_TOOLS, type SetupToolName } from './tools'

// Setting Afar up by asking Claude in plain words: each `/afar` setup step as
// a tool Claude can call (docs/agents.md). The commands stay the person's
// manual path, and the only path on engines without mod tools.

/** Whether someone can answer on this computer in this process's session; set at each session.start. */
const session: { isPersonHere: boolean } = { isPersonHere: false }

/**
 * Answers one call, from register.tsx's tool.call hook on SETUP_TOOL_NAMES.
 * Served there, ahead of Claude Code's permission dialog, on every build
 * that offers the tools: from 2.1.335 a namespace hook no longer hears
 * tool.run, and naming tool.run would refuse the module on 2.1.287. Each
 * tool keeps the person in charge itself instead: a deny rule refuses it
 * (serve.ts), keep-on and keep-off ask first, and browser_connect runs for
 * the request that needed Chrome, keeping the install's own checks.
 */
export function serveSetup($: EngineInterface, tool: string, pane: SetupPane): Promise<Reply> {
  return serveSetupTool($, tool.slice(TOOL_PREFIX.length) as SetupToolName, { isPersonHere: session.isPersonHere, pane })
}

/**
 * At a session's start (not the background host's): notes whether someone can
 * answer here and declares the tools. `claude -p` and SDK sessions get them
 * too, so Claude can say what to type instead; the tools that need the person
 * refuse there.
 */
export async function startSetup($: EngineInterface, isInteractive: boolean): Promise<void> {
  session.isPersonHere = await canAsk($, isInteractive)
  await registerSetupTools($)
}

/**
 * Declares the tools where the browser tools may be declared: from 2.1.328,
 * the first build with tool.run and the Chrome helper's download. Before it,
 * and on an engine whose `$` has no tool registration, the commands remain.
 */
export async function registerSetupTools($: EngineInterface): Promise<boolean> {
  if (!(await features($)).toolRun) return false
  try {
    for (const tool of SETUP_TOOLS) {
      await $.tool.register({ name: tool.name, description: tool.description, inputSchema: tool.inputSchema } as ToolSpec)
    }
    return true
  } catch {
    return false
  }
}
