import { createSignal } from "solid-js";

// The direct link's two switches (docs/direct-link.md), for every computer this
// phone pairs with, and the last link offered to each computer. Small and read
// when a link starts, so localStorage.

const DIRECT_KEY = "afar:direct";
const TURN_KEY = "afar:turn";

const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage full or blocked: the switch holds until the app closes.
  }
};

/** On by default: messages go straight to the computer when they can. */
const [isDirectOn, setDirect] = createSignal(read(DIRECT_KEY) !== "off");
/** Off by default: a TURN server from the relay, only when the two cannot reach each other. */
const [isTurnOn, setTurn] = createSignal(read(TURN_KEY) === "on");

export { isDirectOn, isTurnOn };

export function setDirectOn(isOn: boolean): void {
  write(DIRECT_KEY, isOn ? null : "off");
  setDirect(isOn);
}

export function setTurnOn(isOn: boolean): void {
  write(TURN_KEY, isOn ? "on" : null);
  setTurn(isOn);
}

const lastLinkKey = (room: string) => `afar:offered-link:${room}`;

/** The link this phone last offered a computer (DirectOptions `lastLink`). */
export const lastLink = (room: string) => ({
  read: () => read(lastLinkKey(room)),
  keep: (linkId: string | null) => write(lastLinkKey(room), linkId),
});
