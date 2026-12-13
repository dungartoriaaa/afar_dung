import type { EngineInterface } from 'claude-code'
import { pathKey } from './places'
import type { ClaudeHome } from './projects'

// The folders a session was started in from a phone, a new one or one picked
// on the computer: projects from then on, listed even before Claude Code keeps
// a transcript there, and after their transcripts are gone, while the folder
// is still on the computer. Kept per Claude Code home, as its projects are.

const KEY = 'launch.places:'
/** How many are kept; the oldest go first. */
const MOST = 100

export type Remembered = { path: string; at: number }

export async function rememberedPlaces($: EngineInterface, where: ClaudeHome): Promise<Remembered[]> {
  try {
    const kept: unknown = await $.store.get(KEY + where.settingsFile)
    return Array.isArray(kept) ? kept.filter((p): p is Remembered => typeof p?.path === 'string' && typeof p?.at === 'number') : []
  } catch {
    return []
  }
}

/** Keeps `folder` as a project, now its newest use; a store that cannot be written loses nothing else. */
export async function rememberPlace($: EngineInterface, where: ClaudeHome, folder: string): Promise<void> {
  const key = pathKey(folder, where.isWindows)
  const others = (await rememberedPlaces($, where)).filter(p => pathKey(p.path, where.isWindows) !== key)
  try {
    await $.store.set(KEY + where.settingsFile, [...others, { path: folder, at: Date.now() }].slice(-MOST))
  } catch {
    // Listed from Claude Code's own records alone.
  }
}
