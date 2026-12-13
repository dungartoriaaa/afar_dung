import type { EngineInterface } from 'claude-code'
import { DESKTOP_SELF } from '../launch/desktop'

// The session's effort, which no `$` read gives on 2.1.287 to 2.1.335 (not in
// the engine's state, not a /config row). What says it:
// - each main-loop `turn.step`: the level its request asks for, the session's
//   or the model's default; none on a model without effort;
// - `/effort`'s own answer, the same words on 2.1.287 and 2.1.335;
// - in a session Claude Desktop hosts, its session tools: `get_session` reads
//   the level and `set_session_effort` sets it, as its effort menu does.

/** The levels a session thinks at, as `turn.step`, `--effort` and Desktop's session tool name them. */
export const EFFORT_STEPS = ['low', 'medium', 'high', 'xhigh', 'max']

/** Claude Desktop's session tool that sets the session's effort; `get_session` (DESKTOP_SELF) reads it. */
export const DESKTOP_EFFORT = { server: DESKTOP_SELF.server, tool: 'set_session_effort' } as const

/** How long a read of Desktop's session may take: a phone's settings answer waits for it. */
const DESKTOP_READ_MS = 2000

/** A named level; a number (a thinking budget) or anything else reads as none. */
export function effortLevel(value: unknown): string | undefined {
  return typeof value === 'string' && EFFORT_STEPS.includes(value) ? value : undefined
}

/**
 * The level `/effort` says it set: "Set effort level to high...", or, above
 * the cap the settings or organization put on the model, "Effort 'max'
 * exceeds the cap for ...; set to 'xhigh' instead". '' for "Effort level set
 * to auto", the model's own default again. Undefined for any other answer
 * (CLAUDE_CODE_EFFORT_LEVEL overriding it, a failure): nothing changed.
 */
export function effortSet(text: string | undefined): string | undefined {
  if (!text) return undefined
  const level = /^\s*Set effort level to (\w+)/.exec(text)?.[1] ??
    /^\s*Effort '[^']*' exceeds the cap for [\s\S]*?; set to '(\w+)' instead/.exec(text)?.[1]
  if (level !== undefined) return effortLevel(level)
  return /^\s*Effort level set to auto\b/.test(text) ? '' : undefined
}

/** The level in `get_session`'s answer: one text block of JSON with an `effort` key. */
export function effortIn(result: { content?: readonly unknown[]; isError?: boolean }): string | undefined {
  if (result.isError) return undefined
  const block = result.content?.[0] as { type?: unknown; text?: unknown } | undefined
  if (block?.type !== 'text' || typeof block.text !== 'string') return undefined
  try {
    return effortLevel((JSON.parse(block.text) as { effort?: unknown } | null)?.effort)
  } catch {
    return undefined
  }
}

/** The session's effort as Desktop holds it; undefined when it does not answer in time or cannot say. */
export function desktopEffort($: EngineInterface): Promise<string | undefined> {
  return new Promise(resolve => {
    const timer = $.clock.after(DESKTOP_READ_MS, () => resolve(undefined))
    void $.mcp.call(DESKTOP_SELF.server, DESKTOP_SELF.tool, { session_id: 'self' })
      .then(effortIn, () => undefined)
      .then(level => {
        timer.cancel()
        resolve(level)
      })
  })
}
