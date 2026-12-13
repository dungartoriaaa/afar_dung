import type { EngineInterface, On, ToolSpec } from 'claude-code'
import { features } from '../compat/features'
import { engineIsSupported } from '../engine'
import { isHost } from '../mirror/host'
import { chromeCommand } from './commands'
import { showLink } from './health'
import { endBrowserSession, endBrowserTurn } from './link'
import { catchUp } from './refresh'
import { checkTypingFirst, serveTool } from './serve'
import { deniedByRules } from '../tool-rules'
import { newState, type BrowserState } from './state'
import { BROWSER_TOOLS, TOOL_NAMES, TOOL_PREFIX, type ToolName } from './tools'

// Local Chrome control in each Claude Code session (docs/chrome-link.md,
// "Mod tools"): the browser tools, the turn's tidy-up and `/afar chrome`.

/** This process's session; started over at each session.start. */
const state: BrowserState = newState()

/**
 * Apps that drive Claude Code through the SDK with a person in them, whose
 * sessions start with `isInteractive` false, by `CLAUDE_CODE_ENTRYPOINT`:
 * only those checked live. Any other (`-p` as `sdk-cli`, the background host
 * among them, an SDK program, an Action, an MCP server) may have nobody there,
 * or a program that answers Careful mode's questions by itself.
 */
const PERSON_APPS = new Set(['claude-desktop', 'claude-vscode'])

/** Whether a person can answer the browser's questions: the terminal REPL, or an app in PERSON_APPS. */
export async function canAsk($: EngineInterface, isInteractive: boolean): Promise<boolean> {
  if (isInteractive) return true
  const entry = await $.env.get('CLAUDE_CODE_ENTRYPOINT').catch(() => undefined)
  return entry !== undefined && PERSON_APPS.has(entry)
}

/** Hooks the browser into the mod. */
export function installBrowser(on: On): void {
  let isPersonHere = false
  // Both values: the mirror holds the one unmatched session.start hook.
  on('session.start', { isInteractive: [true, false] }, async ($, e, next) => {
    // Another session in this process: the last one's picks are forgotten (its tabs went at its session.end).
    Object.assign(state, newState(state.generation + 1))
    showLink(undefined)
    isPersonHere = false
    if (await engineIsSupported($) && !(await isHost($)) && await canAsk($, e.isInteractive) && await registerTools($)) {
      isPersonHere = true
      // Chrome's side catches up with Afar by itself once the person set it up (refresh.ts); the session does not wait.
      state.catchingUp = catchUp($)
    }
    return next(e)
  })

  // Served at tool.call, ahead of Claude Code's own dialog, on every build that
  // offers the tools: from 2.1.335 no glob hears tool.run, and 2.1.287 refuses
  // a module that names it, so tool.run cannot be reached from one module on
  // both. The person's deny and ask rules still hold (`$.tool.check`). Profile selection
  // is automatic. Site and action questions depend on the profile's Careful mode.
  on('tool.call', { tool: [...TOOL_NAMES] }, async ($, e) => {
    const input = e as unknown as Record<string, unknown> & { tool: string }
    const name = input.tool.slice(TOOL_PREFIX.length) as ToolName
    // Steps on one tab keep the order they came in; other tabs and profiles run alongside.
    return inTabOrder(state, input.tabId, async () => {
      const refused = await deniedByRules($, input, isPersonHere)
        // A secret field's text is refused before any question or phone shows it.
        ?? (name === 'browser_act' ? await checkTypingFirst($, state, input) : undefined)
      return refused ?? await serveTool($, state, name, input)
    }) as never
  })

  // Every way a turn ends (the engine takes one unmatched hook per event, and
  // the mirror holds it). The main loop's end lets go of the tabs Claude
  // attached to and lifts a Stop; its tabs stay open.
  on('turn.complete', { reason: ['answer', 'aborted', 'refusal', 'error'] }, async ($, e, next) => {
    if (e.agentId === undefined) {
      await endBrowserTurn($, state).catch(() => {})
      state.isStopped = false
    }
    return next(e)
  })

  // The session's end closes the tabs Claude opened, except kept ones (the mirror holds the unmatched hook).
  on('session.end', { reason: ['clear', 'resume', 'logout', 'prompt_input_exit', 'other'] }, async ($, e, next) => {
    await endBrowserSession($, state, e.sessionId).catch(() => {})
    return next(e)
  })

  // `/afar chrome ...`; the rest of /afar is the pane's and the mirror's.
  on('command.run', { command: 'afar' }, async ($, e, next) => {
    const words = /^chrome(?:\s+([\s\S]*))?$/i.exec(e.args.trim())
    if (!words) return next(e)
    return { text: await chromeCommand($, state, words[1] ?? '') }
  })
}

/** Runs a call after the calls already waiting on its tab; a call without a tab runs at once. */
export function inTabOrder<T>(state: BrowserState, tabId: unknown, run: () => Promise<T>): Promise<T> {
  if (typeof tabId !== 'number') return run()
  const before = state.queues.get(tabId)
  const mine = (before ? before.then(() => {}, () => {}) : Promise.resolve()).then(run)
  state.queues.set(tabId, mine)
  const done = () => { if (state.queues.get(tabId) === mine) state.queues.delete(tabId) }
  mine.then(done, done)
  return mine
}

/**
 * Declares the tools for this session. An engine whose `$` has no tool
 * registration (an organization's mod can withhold it) simply gets none, and
 * so does one before 2.1.328, where Afar's Chrome link starts (its helper
 * download says so too).
 */
export async function registerTools($: EngineInterface): Promise<boolean> {
  const engine = await features($)
  if (!engine.toolRun) return false
  const hasDeferral = engine.toolDeferral
  try {
    for (const tool of BROWSER_TOOLS) {
      await $.tool.register({
        name: tool.name, description: tool.description, inputSchema: tool.inputSchema,
        ...(hasDeferral && tool.isUpFront && { isDeferred: false }),
        // Parallel calls run side by side (Claude reads three tabs at once); the mod keeps each tab's steps in order.
        ...(engine.toolConcurrency && !tool.isAlone && { isConcurrencySafe: true }),
      } as ToolSpec)
    }
    return true
  } catch {
    return false
  }
}
