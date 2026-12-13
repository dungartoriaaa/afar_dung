import type { EngineInterface } from 'claude-code'

/** Sessions taken off the phones with `/afar hide`, by id; kept across restarts and resumes. */
export const HIDDEN = 'mirror.hidden.'

/** True when the session `sessionId` was hidden from phones with `/afar hide`. */
export async function isHiddenId($: EngineInterface, sessionId: string): Promise<boolean> {
  return (await $.store.get(HIDDEN + sessionId)) === true
}

/** Every session hidden from phones, read in one look at the store's keys rather than one read per conversation. */
export async function hiddenIds($: EngineInterface): Promise<Set<string>> {
  const keys = (await $.store.keys()).filter(key => key.startsWith(HIDDEN))
  const marks = await Promise.all(keys.map(key => $.store.get(key)))
  return new Set(keys.filter((_, i) => marks[i] === true).map(key => key.slice(HIDDEN.length)))
}
