import { createSignal, onCleanup } from "solid-js";

/** Pixels from the end within which the view follows new rows. */
export const STICKY_PX = 120;
/** How long after a wheel turn or a key the person is taken to be scrolling still. */
const INPUT_MS = 150;
/** How long a flick runs on after the finger lifts, while scroll events keep coming. */
const FLING_MS = 1200;
/** How long a wheel turn's smooth scroll may glide on after it, while scroll events keep coming. */
const GLIDE_MS = 1000;
/** A flick has stopped once no scroll event came for this long. */
const STILL_MS = 120;

const takesOut = (record: MutationRecord) => [...record.removedNodes].some(node => node.nodeType === 1);

/** A row noted where it was: its top in the content and on screen. */
interface Mark {
  id: string;
  y: number;
  top: number;
}

/** A row drawn, by id, and its element. */
export interface RowFound {
  id: string;
  el: HTMLElement;
}

/** How the thread's rows are found on screen (ThreadRows). */
export interface RowLocator {
  /** The first row at least partly in view, and its element; `next`, a few rows drawn right below it. */
  firstInView(list: HTMLElement): (RowFound & { next?: RowFound[] }) | undefined;
  /** The drawn element of the row `id`, if it is drawn. */
  elementOf(id: string): HTMLElement | undefined;
  /** Whether the row `id` is drawn and at least partly in view. */
  isOnScreen(id: string): boolean;
}

/**
 * Keeps a thread's view still while it changes (docs/phone-app.md): at the
 * end it follows new rows and streaming text; scrolled up, the row being read
 * stays where it is on screen whatever grows, shrinks or arrives above or
 * below it, older pages included. Both adjust once a layout, before it is
 * painted (ResizeObserver). While a finger or a flick moves the list, the
 * scroll position is never written (on iOS that stops a flick dead): the
 * content's top margin makes up the change until the list is still, and is
 * then traded for the scroll position in one frame. A thread always opens at
 * its end, before the first paint, and its first rows show only once the
 * fonts they asked for are in (a script's subset loads as its text first
 * draws): drawn in the fallback, they grew under the view a moment later.
 */
export function threadScroll() {
  let list: HTMLElement | undefined;
  let inner: HTMLElement | undefined;
  let rows: RowLocator | undefined;
  const [isPinned, setPinnedSignal] = createSignal(true);
  let pinned = true;
  /**
   * The row being read, its top in the content and its top on screen (below the view's top), while not following the end;
   * with the rows right below it, which hold the view instead if it is drawn away (a fold opened into its rows, a row
   * read again under another id), so the rows read never move by what replaced it.
   */
  let anchor: (Mark & { next: Mark[] }) | undefined;
  /** How far the content's top margin holds the rows up, for changes made up for while the list moved. */
  let shift = 0;
  /** DOM changes seen, and how many of them a layout has drawn: the row read is noted only from a layout that has all. */
  let changes = 0;
  let laidOut = 0;
  /** The last of them that took an element out: only that can shorten the content enough for the browser to pull the view up. */
  let lastCut = 0;
  /** The view's scroll position at the last scroll event, to tell a scroll up from rows growing below. */
  let lastTop = 0;
  let isTouching = false;
  let lastInputAt = -Infinity;
  let lastTouchEndAt = -Infinity;
  let lastScrollAt = 0;
  let settleTimer: ReturnType<typeof setTimeout> | undefined;
  /**
   * Room below the rows, taking the place of rows that went from the end while the view showed it (a turn's
   * checklist card as the turn ends), so the browser never pulls the rows on screen down into it. Given back only as
   * the view leaves it (the person scrolls up) or rows come to fill it, and whole when the person goes to the end.
   */
  let room = 0;
  /** The view's height when last drawn: a view that grew or shrank itself follows its own edge instead. */
  let viewHeight = 0;
  /** Following the end: the first row in view and where it was on screen, to tell rows pulled down into the view. */
  let pinMark: { el: HTMLElement; top: number } | undefined;
  /** No row drawn yet: the first ones wait, hidden, for the fonts their layout asked for. */
  let isFirstDraw = true;

  const setPinned = (value: boolean) => {
    if (pinned === value) return;
    pinned = value;
    setPinnedSignal(value);
    capture();
  };
  const distance = (el: HTMLElement) => el.scrollHeight - el.scrollTop - el.clientHeight;
  /** A finger on the list, or a flick still running: writing the scroll position now would stop it dead. */
  const isFlinging = () => isTouching || (performance.now() - lastTouchEndAt < FLING_MS && performance.now() - lastScrollAt < 100);
  const isUserScrolling = () => {
    const now = performance.now();
    return isFlinging() || now - lastInputAt < INPUT_MS || (now - lastInputAt < GLIDE_MS && now - lastScrollAt < 100);
  };
  /** Where an element's top is below the view's top. */
  const screenTop = (el: HTMLElement) => el.getBoundingClientRect().top - list!.getBoundingClientRect().top;
  /** Where an element's top is in the content, whatever the scroll position. */
  const contentTop = (el: HTMLElement) => screenTop(el) + list!.scrollTop;
  const mark = (row: RowFound): Mark => ({ id: row.id, y: contentTop(row.el), top: screenTop(row.el) });
  /** Notes the row being read, while not following the end. */
  const capture = () => {
    if (!list || !rows || pinned) {
      anchor = undefined;
      return;
    }
    const row = rows.firstInView(list);
    if (row) anchor = { ...mark(row), next: (row.next ?? []).map(mark) };
  };
  /** Notes it only from a layout that drew every change: one not made up for yet would read as where the row is. */
  const note = () => {
    if (laidOut === changes) capture();
  };
  const setShift = (value: number) => {
    if (value === shift) return;
    shift = value;
    if (inner) inner.style.marginTop = shift ? `${-shift}px` : "";
  };
  /** Moves the view by `by`, trading any margin held for the scroll position in the same frame. */
  const scrollBy = (by: number) => {
    if (!list) return;
    const held = shift;
    if (held) setShift(0);
    list.scrollTop += by + held;
    if (anchor) for (const kept of [anchor, ...anchor.next]) kept.y += held;
  };
  const toEnd = () => {
    if (!list) return;
    setShift(0);
    list.scrollTop = list.scrollHeight;
    lastTop = list.scrollTop;
  };
  const setRoom = (value: number) => {
    const next = Math.max(0, Math.ceil(value));
    if (next === room || !inner) return;
    room = next;
    inner.style.borderBottom = room ? `${room}px solid transparent` : "";
  };
  /** The room the view needs for its top to be at `top`: what it would show past where the rows end. */
  const roomFor = (top: number) => top + list!.clientHeight - (list!.scrollHeight - room);
  /** Gives back the room the view no longer shows, which moves nothing on screen. */
  const trimRoom = () => {
    if (room && list) setRoom(Math.min(room, roomFor(list.scrollTop)));
  };
  /** Notes what the view shows as drawn now, for the next layout. */
  const drawnNow = () => {
    if (!list || !rows) return;
    viewHeight = list.clientHeight;
    const row = pinned ? rows.firstInView(list) : undefined;
    pinMark = row && { el: row.el, top: screenTop(row.el) };
  };
  /** Once the list is still, the margin held goes back into the scroll position. */
  const settle = () => {
    clearTimeout(settleTimer);
    if (!shift) return;
    if (isFlinging()) queueSettle();
    else scrollBy(0);
  };
  const queueSettle = () => {
    clearTimeout(settleTimer);
    settleTimer = setTimeout(settle, STILL_MS);
  };

  /** The first rows drawn show once the fonts their layout asked for are in, at the end as they then lie. */
  const showWhenFontsIn = () => {
    if (!isFirstDraw || !list || !inner || !rows?.firstInView(list)) return;
    isFirstDraw = false;
    const fonts = typeof document === "undefined" ? undefined : document.fonts;
    if (fonts?.status !== "loading") return;
    const shown = inner;
    shown.style.visibility = "hidden";
    void fonts.ready.then(() => {
      shown.style.visibility = "";
      if (pinned && !isUserScrolling()) toEnd();
      drawnNow();
    });
  };

  /** After every layout that changed the rows or the view's size, before paint. */
  const keep = () => {
    if (!list) return;
    laidOut = changes;
    showWhenFontsIn();
    if (pinned) {
      if (!isUserScrolling()) {
        // Rows that went from the end pulled the rows on screen down: room takes their place, and they stay.
        const pulled = pinMark?.el.isConnected ? screenTop(pinMark.el) - pinMark.top : 0;
        if (pulled > 0.5 && list.clientHeight === viewHeight) setRoom(Math.max(room, roomFor(list.scrollTop + pulled)));
        else trimRoom();
        toEnd();
      }
      return drawnNow();
    }
    // The row read, else the first row below it still drawn.
    const held = anchor && [anchor, ...anchor.next].find(kept => rows?.elementOf(kept.id));
    const el = held && rows?.elementOf(held.id);
    if (!held || !el) {
      capture();
      return drawnNow();
    }
    // While the person scrolls, only what moved the row in the content is made up for; else whatever moved it
    // on screen is, a browser pulling the view in as rows below it changed too (WebKit does, mid-change).
    const moved = isUserScrolling() ? contentTop(el) - held.y : screenTop(el) - held.top;
    if (Math.abs(moved) < 0.5) {
      trimRoom();
      return drawnNow();
    }
    if (isFlinging()) {
      setShift(shift + moved);
      queueSettle();
    } else {
      // Past where the rows now end (they went from the end as it was read): room there keeps the row read still.
      // Grown before the move, so the move is not cut short; what is left over is given back after it.
      setRoom(Math.max(room, roomFor(list.scrollTop + moved + shift)));
      scrollBy(moved);
      trimRoom();
    }
    capture();
    drawnNow();
  };

  const onScroll = () => {
    if (!list) return;
    lastScrollAt = performance.now();
    // Following the end, only a scroll up leaves it: rows that grew below since the last layout
    // (a page that came, a long reply) are the end's to follow, before that layout's adjustment.
    const top = list.scrollTop;
    const isUp = top < lastTop - 1;
    // WebKit clamps scrollTop while a turn's rows are replaced, even if the final
    // layout is still tall. Its scroll event can arrive before ResizeObserver.
    if (pinned && isUp && laidOut < lastCut && !isUserScrolling()) {
      keep();
      return;
    }
    lastTop = top;
    trimRoom();
    if (!pinned || isUp) setPinned(distance(list) < STICKY_PX);
    note();
    drawnNow();
    if (shift) queueSettle();
  };

  onCleanup(() => clearTimeout(settleTimer));

  return {
    isPinned,
    onScroll,
    isFlinging,
    /** Starts watching, and puts the view where it opens: call before the first paint. */
    attach(scroller: HTMLElement, content: HTMLElement, locator: RowLocator) {
      list = scroller;
      inner = content;
      rows = locator;
      const input = () => (lastInputAt = performance.now());
      const touchStart = () => (isTouching = true);
      const touchEnd = () => {
        isTouching = false;
        lastTouchEndAt = performance.now();
        if (shift) queueSettle();
      };
      scroller.addEventListener("touchstart", touchStart, { passive: true });
      scroller.addEventListener("touchend", touchEnd, { passive: true });
      scroller.addEventListener("touchcancel", touchEnd, { passive: true });
      scroller.addEventListener("wheel", input, { passive: true });
      scroller.addEventListener("keydown", input);
      // A scrollbar dragged: scrolling by hand, with no wheel or key (a press on a row is not).
      const press = (event: Event) => event.target === scroller && input();
      scroller.addEventListener("pointerdown", press, { passive: true });
      scroller.addEventListener("scrollend", settle);
      const watch = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(keep);
      watch?.observe(content);
      watch?.observe(scroller);
      // Changes to the rows, for `note`: drawn by the next frame's layout, or made up for by `keep` in it.
      const changed = typeof MutationObserver === "undefined" ? undefined : new MutationObserver(records => {
        const seen = ++changes;
        // Replacing a markdown block can temporarily shorten it without changing
        // its final height. No resize follows in that case to restore the end.
        // A view moved up as rows only came or a clock ticked was moved by someone:
        // the browser's find, a screen reader.
        if (records.some(takesOut)) {
          lastCut = seen;
          if (pinned && !isUserScrolling() && scroller.scrollTop < lastTop - 1) keep();
        }
        requestAnimationFrame(() => setTimeout(() => (laidOut = Math.max(laidOut, seen))));
      });
      changed?.observe(content, { childList: true, subtree: true, characterData: true });
      onCleanup(() => {
        watch?.disconnect();
        changed?.disconnect();
        scroller.removeEventListener("touchstart", touchStart);
        scroller.removeEventListener("touchend", touchEnd);
        scroller.removeEventListener("touchcancel", touchEnd);
        scroller.removeEventListener("wheel", input);
        scroller.removeEventListener("keydown", input);
        scroller.removeEventListener("pointerdown", press);
        scroller.removeEventListener("scrollend", settle);
      });
      toEnd();
      drawnNow();
    },
    /** Follows the end from now on, as after sending. */
    follow() {
      setRoom(0);
      setPinned(true);
    },
    /** Goes to the end now, from the jump button. */
    jumpToEnd() {
      setRoom(0);
      setPinned(true);
      toEnd();
    },
  };
}
