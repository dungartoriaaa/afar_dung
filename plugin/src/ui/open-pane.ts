import type { EngineInterface } from 'claude-code'

/** The /afar pane's id. */
export const PANE = 'afar-pair'
/** The rows of the pane's longest step: the pairing QR code with its link, its buttons and the Setup rows. */
const PANE_ROWS = 60

/**
 * The pane, holding the keys. It names the rows it can fill, as a terminal otherwise gives it a third of the window,
 * less than half of the pairing QR code; it never takes more than it draws. The fullscreen layout keeps it at that
 * third whatever it names, so a step with a QR code asks for the whole window, which Escape gives back (2.1.335;
 * before it the engine drops the word). The engine grants that only to the person's own command, prompt or press, and
 * to a press only while its handler runs: a handler names its `surface`, so the open goes out before anything waits
 * (2.1.346: one that came after an await left the pane small, and took the way back by a click with it).
 */
export async function openPane($: EngineInterface, size?: 'whole-window', surface?: string): Promise<void> {
  const isTerminal = size !== undefined && (surface ?? await $.session.surface().catch(() => null)) === 'terminal'
  await $.ui.open({ id: PANE, title: 'Afar', focus: true, rows: PANE_ROWS, ...(isTerminal && { placement: 'full' as const }) })
}
