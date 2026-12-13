import { createSignal, onCleanup } from "solid-js";

import { RefreshRunner, type RefreshView } from "./refresh-runner";
import { remote } from "./remote";

// The app's one refresh (app/refresh-runner.ts): a pull, the refresh button and
// its shortcut show the same states, and the app's own catch-up uses it too.
// A refresh dials the computer again if the link is down and asks for its
// sessions and the threads on screen (remote.refresh), then each screen's own
// lists. What a screen shows stays meanwhile; only what is new is added.

const [view, setView] = createSignal<RefreshView>({ isBusy: false, isUnanswered: false });
/** The screens' own lists to read again, while those screens are open. */
const screenLists = new Set<() => void>();

const runner = new RefreshRunner(() => {
  // Each ask shows in the browser's performance timeline, for checks and profiles.
  performance.mark("afar:refresh");
  const answer = remote.refresh();
  for (const read of screenLists) read();
  return answer;
}, setView);

export const refreshView = view;

/** Asks for what changed; `quiet` when the app asks by itself, with no spinner unless the answer is slow. */
export function refreshNow(quiet = false): Promise<void> {
  return runner.run(quiet);
}

/** Reads `read`, a screen's own lists, with every refresh while the calling component lives. */
export function refreshAlso(read: () => void): void {
  screenLists.add(read);
  onCleanup(() => screenLists.delete(read));
}
