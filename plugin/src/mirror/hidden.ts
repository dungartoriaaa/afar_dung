import type { EngineInterface } from 'claude-code'

/** Sessions taken off the phones with `/afar hide`, by id; kept across restarts and resumes. */
export const HIDDEN = 'mirror.hidden.'

/** Match only the worker's own session. Child processes can inherit the environment. */
export async function hideHelperSession($: EngineInterface): Promise<boolean> {
  const worker = await $.env.get('AFAR_HIDDEN_SESSION_ID').catch(() => undefined)
  if (!worker || worker !== await $.session.id()) return false
  await $.store.set(HIDDEN + worker, true)
  return true
}

/** True when the session `sessionId` was hidden from phones with `/afar hide`. */
export async function isHiddenId($: EngineInterface, sessionId: string): Promise<boolean> {
  return (await $.store.get(HIDDEN + sessionId)) === true
}

/** The QR can outlive a hide, /clear or /resume. Never open a different session on the phone. */
export async function welcomeSession($: EngineInterface, original: string): Promise<string | undefined> {
  if (await $.session.id() !== original || await isHiddenId($, original)) return
  return original
}

/** Every session hidden from phones, read in one look at the store's keys rather than one read per conversation. */
export async function hiddenIds($: EngineInterface): Promise<Set<string>> {
  const keys = (await $.store.keys()).filter(key => key.startsWith(HIDDEN))
  const marks = await Promise.all(keys.map(key => $.store.get(key)))
  return new Set(keys.filter((_, i) => marks[i] === true).map(key => key.slice(HIDDEN.length)))
}
