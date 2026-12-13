/** Keep the opener itself: a changed file can have a row both in the tree and in the Changed list. */
export function rememberTreePosition(list: Pick<HTMLElement, "scrollTop">, row: Pick<HTMLElement, "focus">) {
  const top = list.scrollTop;
  return () => {
    list.scrollTop = top;
    row.focus({ preventScroll: true });
  };
}
