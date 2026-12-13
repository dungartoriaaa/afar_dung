import type { MessageKey } from "../i18n/en";
import { CACHE, run } from "./db";

// Notification preferences live in IndexedDB, not localStorage, because the
// service worker reads them when a push arrives and has no localStorage.

export type PushKind = "decision" | "done" | "error" | "usage";

/** The lines a notification shows when its push carries no preview. */
export const PUSH_WORDS = ["push.decision", "push.done", "push.usage", "push.error", "push.generic"] as const satisfies readonly MessageKey[];
export type PushWord = (typeof PUSH_WORDS)[number];

export type Prefs = {
  /** The person asked for notifications on this phone. */
  isPushOn: boolean;
  kinds: PushKind[];
  /** Show the session title and command on the lock screen, not just "needs a decision". */
  hasPreviews: boolean;
  /** Those lines in the app's language, kept by the app: the service worker cannot load a language. */
  words: Partial<Record<PushWord, string>>;
};

const KEY = "prefs";

export const DEFAULT_PREFS: Prefs = { isPushOn: false, kinds: ["decision", "done", "error"], hasPreviews: false, words: {} };

export async function loadPrefs(): Promise<Prefs> {
  const saved = await run<Partial<Prefs> | undefined>(CACHE, "readonly", store => store.get(KEY)).catch(() => undefined);
  return { ...DEFAULT_PREFS, ...saved };
}

export async function savePrefs(prefs: Prefs): Promise<void> {
  await run(CACHE, "readwrite", store => store.put(prefs, KEY));
}
