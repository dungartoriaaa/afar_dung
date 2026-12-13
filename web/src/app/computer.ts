import { createSignal } from "solid-js";

// Afar is made for the phone. On a computer (a wide window with a mouse or
// trackpad, no touch as its main pointer) the first screen also helps open it
// on the phone. CSS draws the wide layout itself; this is for what only a
// computer is offered.

/** A wide screen whose main pointer hovers and is precise: a computer, not a phone or a tablet. */
export const COMPUTER_QUERY = "(min-width: 720px) and (hover: hover) and (pointer: fine)";

type MediaList = { matches: boolean; addEventListener(type: "change", listener: (event: { matches: boolean }) => void): void };
export type MatchMedia = (query: string) => MediaList;

/**
 * Whether `query` matches now; `onChange` hears every later change (a window
 * resized, a mouse plugged in). Never where the engine has no matchMedia.
 */
export function followMedia(query: string, onChange: (matches: boolean) => void, match: MatchMedia | undefined = globalThis.matchMedia?.bind(globalThis)): boolean {
  if (!match) return false;
  const list = match(query);
  list.addEventListener("change", event => onChange(event.matches));
  return list.matches;
}

const [isComputer, setComputer] = createSignal(false);
setComputer(followMedia(COMPUTER_QUERY, setComputer));

export { isComputer };

/** location.hostname is already canonicalized by the browser, including IPv4 and IPv6 literals. */
export function canShareAppHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return host !== "localhost" && !host.endsWith(".localhost") && host !== "[::1]" && !/^127(?:\.\d{1,3}){3}$/.test(host);
}
