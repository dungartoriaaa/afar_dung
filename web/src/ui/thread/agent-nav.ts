import { createSignal } from "solid-js";

import type { AgentKnown } from "../../model/types";

/** One agent on the way in: its id, and what the row or list it opened from says of it. */
export interface AgentStop {
  id: string;
  known?: AgentKnown;
}

/**
 * Which agent is open, and the way back from it: a nested agent goes back to
 * the agent that launched it, and one picked from the list back to the list.
 */
export function agentNav() {
  const [stops, setStops] = createSignal<AgentStop[]>([]);
  const [isFromList, setFromList] = createSignal(false);
  return {
    current: () => stops().at(-1),
    /** Opens one from the thread, or from the list (`fromList`), forgetting any way back before. */
    open(stop: AgentStop, fromList = false) {
      setStops([stop]);
      setFromList(fromList);
    },
    /** A nested agent opens in its parent's place. */
    push(stop: AgentStop) {
      setStops(path => [...path, stop]);
    },
    canGoBack: () => stops().length > 1 || isFromList(),
    /** One step back; false once that leaves the agents for their list. */
    back(): boolean {
      const path = stops();
      if (path.length > 1) {
        setStops(path.slice(0, -1));
        return true;
      }
      setStops([]);
      return false;
    },
    clear() {
      setStops([]);
      setFromList(false);
    },
  };
}
