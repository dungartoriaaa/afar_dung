import { onCleanup, onMount } from "solid-js";

interface OpenDialog {
  element: HTMLElement;
  opener: HTMLElement | null;
}

const stack: OpenDialog[] = [];
const madeInert = new Set<HTMLElement>();
const top = () => stack.at(-1);

/** All three modal surfaces are portals under body. Leave the active portal's backdrop interactive. */
function isolate() {
  for (const element of madeInert) element.inert = false;
  madeInert.clear();
  const dialog = top();
  if (!dialog) return;
  for (const element of document.body.children) {
    if (!(element instanceof HTMLElement) || element.contains(dialog.element) || element.inert) continue;
    element.inert = true;
    madeInert.add(element);
  }
}

function controls(dialog: HTMLElement) {
  return [...dialog.querySelectorAll<HTMLElement>("button, input, select, textarea, a[href], [tabindex], [contenteditable=true]")]
    .filter(el => el.tabIndex >= 0 && !el.matches(":disabled") && !el.closest("[inert], [hidden], [aria-hidden=true]") && el.getClientRects().length > 0);
}

/** A mounted dialog takes keyboard input until it closes. Native inert also blocks background clicks and focus(). */
export function dialogFocus(element: HTMLElement, close: () => void) {
  onMount(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = { element, opener };
    stack.push(dialog);
    isolate();
    if (!element.contains(document.activeElement)) (controls(element)[0] ?? element).focus({ preventScroll: true });

    const onKey = (event: KeyboardEvent) => {
      if (top() !== dialog || event.defaultPrevented) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        close();
      } else if (event.key === "Tab") {
        const items = controls(element);
        const ends = event.shiftKey ? items[0] : items.at(-1);
        if (document.activeElement === ends || !items.includes(document.activeElement as HTMLElement)) {
          event.preventDefault();
          ((event.shiftKey ? items.at(-1) : items[0]) ?? element).focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    onCleanup(() => {
      document.removeEventListener("keydown", onKey);
      const index = stack.indexOf(dialog);
      const next = stack[index + 1];
      if (next && element.contains(next.opener)) next.opener = dialog.opener;
      stack.splice(index, 1);
      isolate();
      if (next) return;
      const parent = top()?.element;
      if (dialog.opener?.isConnected && (!parent || parent.contains(dialog.opener))) {
        dialog.opener.focus({ preventScroll: true });
      } else if (parent) {
        (controls(parent)[0] ?? parent).focus({ preventScroll: true });
      }
    });
  });
}

/** A menu can be opened by pointer while its trigger still has focus. Check the surface itself. */
export const hasKeyboardOverlay = () => !!top() || !!document.querySelector('[role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"]');
