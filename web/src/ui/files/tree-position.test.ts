import { expect, it, vi } from "vitest";
import { rememberTreePosition } from "./tree-position";

it("restores the scrolled list and focuses the exact file row that opened the preview", () => {
  const list = { scrollTop: 183 };
  const row = { focus: vi.fn() };
  const restore = rememberTreePosition(list, row);
  list.scrollTop = 0;
  restore();
  expect(list.scrollTop).toBe(183);
  expect(row.focus).toHaveBeenCalledWith({ preventScroll: true });
});
