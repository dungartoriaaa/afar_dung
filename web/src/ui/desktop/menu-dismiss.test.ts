import { expect, it, vi } from "vitest";
import { dismissMenuKey } from "./menu-dismiss";

it("closes on Tab and lets the browser advance from the trigger", () => {
  const event = { key: "Tab", preventDefault: vi.fn(), stopPropagation: vi.fn() };
  const trigger = { focus: vi.fn() };
  const close = vi.fn();
  expect(dismissMenuKey(event, trigger, close, true)).toBe(true);
  expect(trigger.focus).toHaveBeenCalledOnce();
  expect(close).toHaveBeenCalledOnce();
  expect(event.preventDefault).not.toHaveBeenCalled();
});

it("consumes Escape after restoring the trigger, and leaves navigation keys alone", () => {
  const event = { key: "ArrowDown", preventDefault: vi.fn(), stopPropagation: vi.fn() };
  const trigger = { focus: vi.fn() };
  const close = vi.fn();
  expect(dismissMenuKey(event, trigger, close, true)).toBe(false);
  expect(dismissMenuKey({ ...event, key: "Escape" }, trigger, close, true)).toBe(true);
  expect(close).toHaveBeenCalledOnce();
  expect(trigger.focus).toHaveBeenCalledOnce();
  expect(event.preventDefault).toHaveBeenCalledOnce();
  expect(event.stopPropagation).toHaveBeenCalledOnce();
});
