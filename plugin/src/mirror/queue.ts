/**
 * Prompts a phone sent while Claude worked (`isQueued`), held by the computer until the
 * turn ends, when they run in order as Claude Code's own queue runs them, or until the
 * phone says Send now (into the running turn) or takes one back. Held here, not on the
 * phone, so a phone that sleeps loses none.
 */
export type HeldPrompt = {
  promptId: string
  turnId: string
  /** Hands it to Claude Code: into the running turn (`isNow`), or as a turn of its own. */
  submit(isNow: boolean): void
  /** Taken back before Claude Code had it. */
  drop(): void
}

export function heldPrompts() {
  const held: HeldPrompt[] = []
  return {
    /** Keeps it at the end; its place in the queue, from 0. */
    hold(prompt: HeldPrompt): number {
      held.push(prompt)
      return held.length - 1
    },
    /** The one with this id, out of the queue; undefined when it is gone already. */
    take(promptId: string): HeldPrompt | undefined {
      const index = held.findIndex(p => p.promptId === promptId)
      return index < 0 ? undefined : held.splice(index, 1)[0]
    },
    /** All of them, oldest first, leaving none. */
    drain(): HeldPrompt[] {
      return held.splice(0)
    },
  }
}
