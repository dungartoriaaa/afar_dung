// What Enter does in a composer (docs/phone-app.md): on a computer it sends and
// Shift+Enter starts a new line, as desktop chats do; on a touch screen Return starts
// a new line and only the arrow sends. Ctrl/Cmd+Enter sends everywhere. A key that
// ends an input method's composition (Vietnamese Telex, Japanese) never sends.

type EnterKeys = Pick<KeyboardEvent, "key" | "shiftKey" | "ctrlKey" | "metaKey" | "altKey" | "isComposing" | "keyCode">;

/** True when the key press should send the message; otherwise the field does what it does (a new line). */
export function enterSendsNow(e: EnterKeys, enterSends: boolean): boolean {
  // Safari reports the composition's last Enter with isComposing false but keyCode 229.
  if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return false;
  if (e.ctrlKey || e.metaKey) return true;
  if (e.shiftKey || e.altKey) return false;
  return enterSends;
}

/** The device's own default: a fine pointer that hovers (a mouse or trackpad) sends with Enter. */
export const ENTER_SENDS_QUERY = "(hover: hover) and (pointer: fine)";
