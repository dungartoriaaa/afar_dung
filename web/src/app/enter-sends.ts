import { createSignal } from "solid-js";

import { ENTER_SENDS_QUERY } from "../model/enter-key";

// Whether Enter sends in the composers: the person's choice in Settings, kept on
// this device, else the device's default (model/enter-key.ts), which follows a
// mouse or trackpad being attached or not.

const KEY = "afar.enterSends";

function saved(): boolean | undefined {
  try {
    const value = localStorage.getItem(KEY);
    return value === "on" ? true : value === "off" ? false : undefined;
  } catch {
    return undefined;
  }
}

const media = typeof matchMedia === "function" ? matchMedia(ENTER_SENDS_QUERY) : undefined;
const [deviceSends, setDeviceSends] = createSignal(media?.matches === true);
media?.addEventListener("change", () => setDeviceSends(media.matches));
const [choice, setChoice] = createSignal(saved());

export const enterSends = () => choice() ?? deviceSends();

export function setEnterSends(isOn: boolean): void {
  setChoice(isOn);
  try {
    localStorage.setItem(KEY, isOn ? "on" : "off");
  } catch {
    // Kept for this visit only.
  }
}
