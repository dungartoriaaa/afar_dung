import { createSignal } from "solid-js";

import { navigate } from "../../app/router";
import type { StartTarget } from "../../model/home";
import type { StartSettings } from "../../model/start-settings";
import type { Carried } from "../../remote/client";

// The folder a new session's empty thread starts in, and the prompt sent from the
// home screen to start it right away, with what it carries. Kept in memory only: a
// folder's path never goes into the address bar, which the page's host would see on
// a reload, and photos and files never go into storage.

export type { Carried };

export interface Draft {
  target: StartTarget;
  /** Sent from the home screen's composer: the thread starts the session at once. */
  prompt?: string;
  /** What that prompt carries. */
  carried?: Carried;
  /** Explicit choices for this start, including a mode too wide to save for the next one. */
  settings?: StartSettings;
}

const [draft, setDraft] = createSignal<Draft>();

export { draft };

/** Whether a message carries anything. */
export const carriesAny = (carried: Carried | undefined) => !!carried && (carried.photos.length > 0 || carried.files.length > 0);

/**
 * Opens a new session's empty thread in `target`; with `prompt` (empty when only
 * `carried` goes) or `carried`, starts it there at once.
 */
export function openDraft(target: StartTarget, prompt?: string, carried?: Carried, settings?: StartSettings): void {
  setDraft({ target, ...(prompt && { prompt }), ...(carriesAny(carried) && { carried }), ...(settings && { settings }) });
  navigate({ name: "new" });
}

/** The prompt was taken: coming back to the thread must not send it again. Undefined when nothing was sent. */
export function takeDraftPrompt(): { prompt: string; carried?: Carried } | undefined {
  const d = draft();
  setDraft(now => now && { target: now.target });
  if (!d?.prompt && !d?.carried) return undefined;
  return { prompt: d.prompt ?? "", ...(d.carried && { carried: d.carried }) };
}
