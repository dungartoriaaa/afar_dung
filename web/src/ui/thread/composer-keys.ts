// The composer's small rules, kept apart from the DOM so they can be tested: how
// long a Stop stays pressed, and where a key moves focus in the "+" menu.

/** How long a Stop stays pressed while the turn runs on: the computer may not have heard it. */
export const STOP_RETRY_MS = 5000;

/**
 * A press shown as held until `release` (the turn ended), or for `ms` at most, so
 * a Stop the computer never acted on (lost on the way, or for a turn it no longer
 * runs) can be pressed again.
 */
export function heldPress(onChange: (isHeld: boolean) => void, ms = STOP_RETRY_MS) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const release = () => {
    clearTimeout(timer);
    onChange(false);
  };
  return {
    press() {
      clearTimeout(timer);
      onChange(true);
      timer = setTimeout(release, ms);
    },
    release,
  };
}

/** Slash completion takes plain editing keys while the field points at an option. */
export function slashKey(e: KeyboardEvent, index: number, count: number): number | "accept" | "dismiss" | undefined {
  if (!count || e.isComposing || e.keyCode === 229 || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === "Escape") return "dismiss";
  if (e.key === "Enter" || e.key === "Tab") return "accept";
  if (e.key === "ArrowUp" || e.key === "ArrowDown") return menuStep(e.key, index, count);
}

/**
 * The item a key moves a menu's focus to, from `index` (-1 for none yet) among
 * `count`, as WAI-ARIA's menu pattern reads it: arrows step and wrap, Home and End
 * go to the ends. Undefined for any other key.
 */
export function menuStep(key: string, index: number, count: number): number | undefined {
  if (count === 0) return undefined;
  if (key === "ArrowDown") return (index + 1) % count;
  if (key === "ArrowUp") return index <= 0 ? count - 1 : index - 1;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return undefined;
}
