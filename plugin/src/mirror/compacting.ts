import type { On } from 'claude-code'

/** The part of a session's mirror (mirror/session.ts) that says on its summary whether the conversation compacts. */
export interface CompactingMirror {
  setCompacting(isCompacting: boolean): void
}

/**
 * Phones show a session compacting while Claude Code compacts its main
 * conversation, which can take a minute: `/compact`, the threshold, a prompt
 * too long, a plugin. The summary says so before the compaction runs and stops
 * saying so once it is over, done, skipped or failed; the "Conversation
 * compacted" note then follows from the transcript (mirror/stream.ts). A
 * subagent's own compaction (`agentId`) changes nothing phones show, nor does a
 * `precompute`, worked out ahead in the background while the session goes on.
 * The compaction itself passes through untouched.
 */
export function installCompacting(on: On, active: () => CompactingMirror | undefined) {
  on('session.compact', { trigger: ['manual', 'auto', 'plugin'] }, async ($, e, next) => {
    const mirror = e.agentId === undefined ? active() : undefined
    mirror?.setCompacting(true)
    try {
      return await next(e)
    } finally {
      mirror?.setCompacting(false)
    }
  })
}
