import type { Message } from '../vendor/deps.js'

// Older pages: what a phone scrolling up asks for once it holds the newest rows, a page at a time above the oldest
// row it holds (`history.get` `before`). The engine reads a transcript only from its end (`last`), so a page older
// than a row is read as the newest messages back to that row and the rows before it, the read growing until it
// holds them. Rows are named by the prompt they follow (history.ts); the rows a read holds above its first prompt
// have none and are named by where the read began, so a page is cut only where its rows keep their ids in any read.

/** Rows an older page holds at most: each goes as one relay envelope, and a room keeps 2,000. */
export const OLDER_PAGE = 100
/** The most transcript messages a read for an older page takes: the engine's ranged read gives 4096 at most. */
export const OLDER_READ_MOST = 4096

/** The rows of the newest `last` transcript messages, and whether the transcript has more before them. */
export type PageRead = (last: number) => Promise<{ rows: Message[]; hasMore: boolean } | undefined>

/** An older page: its rows, oldest first, whether more lie before them, and the row to ask from next. */
export type OlderPage = { rows: Message[]; hasMore: boolean; olderFrom?: string }

/** The id a row goes by on the phone, for the rows a page may be asked from; none for an image, which goes with its row. */
export function cursorOf(row: Message): string | undefined {
  if (row.type === 'turn.start') return row.turnId
  if (row.type === 'turn.delta' || row.type === 'turn.note') return row.rowId
  if (row.type === 'step.update') return row.stepId
  return undefined
}

/**
 * The row of the newest page an older page may be asked from: its first prompt's, the first row named the same in
 * any read. Undefined where the page holds no prompt (one long turn): the phone then asks for a longer page.
 */
export function newestOlderFrom(rows: readonly Message[]): string | undefined {
  const prompt = rows.find(row => row.type === 'turn.start')
  return prompt && cursorOf(prompt)
}

/** Where the reads for each session's next older page start: as long as the one that found the row it is asked from. */
const depths = new Map<string, number>()
const DEPTHS_KEPT = 100
export function rememberDepth(sessionId: string, row: string | undefined, last: number) {
  if (!row) return
  depths.set(sessionId + '\n' + row, last)
  if (depths.size > DEPTHS_KEPT) depths.delete(depths.keys().next().value!)
}

/**
 * Up to `want` rows older than the row `before`, read as `read` reads a page. Undefined where `read` reads nothing
 * (a conversation a phone may not read). A row no read reaches (cleared, compacted away, or past the farthest
 * read) gives no rows and more before them, with no row to ask from: the phone says the rest stays on the computer.
 */
export async function olderPage(sessionId: string, read: PageRead, before: string, want = OLDER_PAGE): Promise<OlderPage | undefined> {
  let last = Math.min(OLDER_READ_MOST, (depths.get(sessionId + '\n' + before) ?? want) + want)
  for (;;) {
    const page = await read(last)
    if (!page) return undefined
    const at = page.rows.findIndex(row => cursorOf(row) === before)
    const canGrow = page.hasMore && last < OLDER_READ_MOST
    const grown = Math.min(OLDER_READ_MOST, last * 2)
    if (at < 0) {
      if (canGrow) { last = grown; continue }
      return { rows: [], hasMore: true }
    }
    // From the read's first prompt on, every row keeps its id in a longer read; the whole transcript has no longer one.
    const prompt = page.rows.findIndex(row => row.type === 'turn.start')
    // Opening on a row of its own: an image goes with the row before it.
    let from = Math.max(0, at - want)
    while (from > 0 && cursorOf(page.rows[from]!) === undefined) from--
    const isKept = !page.hasMore || (prompt >= 0 && prompt <= from)
    if (!isKept && canGrow) { last = grown; continue }
    // At the farthest read, one turn longer than it: its rows from its prompt, if the read holds it.
    const start = isKept ? from : prompt >= 0 && prompt < at ? prompt : at
    const rows = page.rows.slice(start, at)
    const hasMore = start > 0 || page.hasMore
    const next = hasMore ? rows.map(cursorOf).find(id => id !== undefined) : undefined
    rememberDepth(sessionId, next, last)
    return { rows, hasMore, ...(next && { olderFrom: next }) }
  }
}
