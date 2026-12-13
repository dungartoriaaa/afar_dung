import type { EngineInterface } from 'claude-code'
import type { Cue } from './act'
import { call } from './link'
import type { BrowserState } from './state'

// Claude's cursor in the tab (docs/chrome-link.md, "Cursor and frame"): before
// a step's input, the extension draws the cursor gliding to the target and
// answers once it is there (`overlay.step`), so the person sees where Claude
// acts. A cue never fails or holds up the step: an older extension, a paused
// tab or a slow page leaves the step to say so itself.

/** A cue waits out a glide of at most 330 ms; past this the step goes on without it. */
const CUE_MS = 2_000
const NAME_CHARS = 200

/** The cue for one step on a tab; `name` is the element's name from the last read, when the step used a ref. */
export function cueFor($: EngineInterface, state: BrowserState, tabId: number, name?: string): Cue {
  return async (kind, { point, target, label }) => {
    const node = target && 'backendNodeId' in target ? target.backendNodeId : undefined
    const named = label ?? name
    try {
      await call($, state, 'overlay.step', {
        tabId, sessionId: await $.session.id(), kind,
        ...(point && { x: point.x, y: point.y }),
        ...(node !== undefined && { backendNodeId: node }),
        ...(named && { name: named.slice(0, NAME_CHARS) }),
      }, CUE_MS)
    } catch {
      // The step itself reports a paused tab or a lost Chrome.
    }
  }
}
