import { createSignal } from "solid-js";

// The last prompts sent from this phone, newest first, for the composer's
// Recent prompts. Kept on this phone alone, never sent anywhere; Settings
// clears them.

const KEY = "afar:recentPrompts";
export const RECENT_MOST = 20;
/** A prompt longer than this is not kept: reusing a long one whole is rare, and storage is shared. */
const LENGTH_MOST = 4000;

function read(): string[] {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(kept) ? kept.filter((p): p is string => typeof p === "string").slice(0, RECENT_MOST) : [];
  } catch {
    return [];
  }
}

const [recent, setRecent] = createSignal<string[]>(read());
export const recentPrompts = recent;

function keep(list: string[]): void {
  setRecent(list);
  try {
    if (list.length) localStorage.setItem(KEY, JSON.stringify(list));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage full or blocked: the list still holds for this visit.
  }
}

/** Puts a sent prompt first; one sent before moves up rather than showing twice. */
export function rememberPrompt(text: string): void {
  const prompt = text.trim();
  if (!prompt || prompt.length > LENGTH_MOST) return;
  keep([prompt, ...recent().filter(p => p !== prompt)].slice(0, RECENT_MOST));
}

export function clearRecentPrompts(): void {
  keep([]);
}
