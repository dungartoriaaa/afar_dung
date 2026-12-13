/** How long a row is held before its actions open. */
export const LONG_PRESS_MS = 500;
/** How far a finger may drift and still be holding, not scrolling. */
const DRIFT_PX = 10;

/** The context-menu key, or Shift+F10, as a keyboard asks for a row's actions. */
export const isMenuKey = (e: KeyboardEvent) => e.key === "ContextMenu" || (e.shiftKey && e.key === "F10");

/**
 * A press held on a row opens its actions: after LONG_PRESS_MS without moving, or at once where the browser asks
 * for a context menu (Android's long press, a right click). A move, a scroll or a lifted finger cancels it, and the
 * click that ends a long press opens nothing.
 */
export function longPress(onPress: () => boolean) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let start: { x: number; y: number } | undefined;
  let isFired = false;
  const cancel = () => {
    clearTimeout(timer);
    timer = undefined;
    start = undefined;
  };
  const fire = () => {
    cancel();
    isFired = onPress();
  };
  return {
    onPointerDown(e: PointerEvent) {
      isFired = false;
      if (e.button !== 0) return;
      start = { x: e.clientX, y: e.clientY };
      timer = setTimeout(fire, LONG_PRESS_MS);
    },
    onPointerMove(e: PointerEvent) {
      if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > DRIFT_PX) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    onContextMenu(e: MouseEvent) {
      if (isFired) return e.preventDefault();
      cancel();
      if (onPress()) {
        e.preventDefault();
        isFired = true;
      }
    },
    /** True once after a long press: the click it ends with is not a tap. */
    takeLong(): boolean {
      const was = isFired;
      isFired = false;
      return was;
    },
  };
}
