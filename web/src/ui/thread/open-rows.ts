import { createContext, createSignal, useContext } from "solid-js";

/**
 * The rows the person opened in a thread (a step, a thought, a turn's work),
 * by row id: a row drawn again (a turn that folds as it ends, a thread read
 * again, a page drawn anew) opens as they left it.
 */
export interface OpenRows {
  isOpen(id: string): boolean;
  set(id: string, isOpen: boolean): void;
}

export function openRows(): OpenRows {
  const open = new Set<string>();
  return {
    isOpen: id => open.has(id),
    set: (id, isOpen) => void (isOpen ? open.add(id) : open.delete(id)),
  };
}

export const OpenRowsContext = createContext<OpenRows>();

/** A row's open state, kept by its id; it starts open as it was left, or when `isOpenFirst` says. */
export function createOpen(id: () => string, isOpenFirst?: (rows: OpenRows) => boolean) {
  const rows = useContext(OpenRowsContext);
  const [open, setOpen] = createSignal(rows ? rows.isOpen(id()) || (isOpenFirst?.(rows) ?? false) : false);
  const set = (value: boolean) => {
    setOpen(value);
    rows?.set(id(), value);
  };
  return [open, set] as const;
}
