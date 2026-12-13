/** The enabled radio beside the current one in reading order. */
export function nextRadio<T>(key: string, radios: readonly T[], current: T): T | undefined {
  const index = radios.indexOf(current);
  if (index < 0) return;
  if (key === "ArrowRight" || key === "ArrowDown") return radios[(index + 1) % radios.length];
  if (key === "ArrowLeft" || key === "ArrowUp") return radios[(index + radios.length - 1) % radios.length];
}

/** Keep focus in the group. The caller selects the returned row through its own draft. */
export function moveRadio(event: KeyboardEvent & { currentTarget: HTMLElement }): HTMLButtonElement | undefined {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return;
  const radios = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="radio"]:enabled')];
  const next = nextRadio(event.key, radios, event.target as HTMLButtonElement);
  if (next) {
    event.preventDefault();
    event.stopPropagation();
    next.focus();
  }
  return next;
}
