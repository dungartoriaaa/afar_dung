import { createSignal } from "solid-js";

// Light, dark or the system's. tokens.css reads `data-theme` on <html>; with
// none set, `light-dark()` follows the system.
export type Theme = "system" | "light" | "dark";

const KEY = "afar.theme";

function saved(): Theme {
  const value = localStorage.getItem(KEY);
  return value === "light" || value === "dark" ? value : "system";
}

const [theme, setThemeSignal] = createSignal<Theme>(saved());

export { theme };

export function applyTheme(next: Theme = theme()): void {
  if (next === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = next;
}

export function setTheme(next: Theme): void {
  if (next === "system") localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, next);
  setThemeSignal(next);
  applyTheme(next);
}
