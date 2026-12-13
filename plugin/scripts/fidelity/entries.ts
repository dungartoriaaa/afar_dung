// A transcript file's entries as Claude Code appended them, rows of every
// type: the order a live session raised them in, and its terminal shows them.

export type Entry = Record<string, any>
export type Block = { type: string; [field: string]: any }

export const blocksOf = (content: unknown): Block[] => typeof content === 'string' ? [{ type: 'text', text: content }]
  : Array.isArray(content) ? content.filter((b): b is Block => !!b && typeof b === 'object' && typeof b.type === 'string') : []
export const textOf = (blocks: Block[]) => blocks.flatMap(b => (b.type === 'text' && typeof b.text === 'string' ? [b.text] : [])).join('\n')
export const timeOf = (e: Entry) => (typeof e.timestamp === 'string' ? Date.parse(e.timestamp) : NaN)

/** The newest `most` entries of the main conversation (no subagent's), in the order they were written. */
export function entriesOf(text: string, most: number): Entry[] {
  const entries: Entry[] = []
  for (const line of text.split('\n')) {
    try {
      const entry = JSON.parse(line)
      if (entry && typeof entry === 'object' && typeof entry.uuid === 'string' && entry.isSidechain !== true) entries.push(entry)
    } catch { /* a blank or cut line */ }
  }
  // Opened on a person's row, as a phone that came mid-session reads from a turn's start.
  let start = Math.max(0, entries.length - most)
  while (start > 0 && !(entries[start]!.type === 'user' && typeof entries[start]!.message?.content === 'string')) start--
  return entries.slice(start)
}
