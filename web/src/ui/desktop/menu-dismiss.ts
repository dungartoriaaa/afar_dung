/** Escape ends interaction with a popup and returns to the button that opened it. */
export function dismissMenuKey(
  event: Pick<KeyboardEvent, "key" | "preventDefault" | "stopPropagation">,
  trigger: Pick<HTMLElement, "focus"> | null | undefined,
  close: () => void,
  closeOnTab = false,
): boolean {
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
  } else if (event.key !== "Tab" || !closeOnTab) return false;
  // Tab keeps its default action and advances from the trigger in either direction.
  trigger?.focus();
  close();
  return true;
}
