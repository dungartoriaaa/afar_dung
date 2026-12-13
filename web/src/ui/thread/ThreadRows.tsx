import { For, Match, Show, Switch, createEffect, createMemo, createSignal, on, onCleanup, onMount, untrack, type Accessor } from "solid-js";

import { t } from "../../i18n";
import { isNearTop, isSameList, pagesOf, placeRows } from "../../model/thread-pages";
import type { HistoryState, ThreadItem } from "../../model/types";
import { WorkingMark } from "../Mark";
import { hasKeyboardOverlay } from "../dialog-focus";
import { ThreadRow } from "./ThreadItems";
import type { RowLocator } from "./thread-scroll";

/** Pages kept while the view follows the newest row; older ones are drawn as the reader scrolls up. */
const KEPT_PAGES = 4;
/** Rows drawn first when a thread opens or refills; the rest of the kept pages follow once that is on screen. */
const FIRST_ROWS = 30;
/** How long after that paint the other kept pages are drawn, so a click or key right after opening goes first. */
const FILL_DELAY_MS = 120;
/** Older rows are drawn, or asked of the computer, this many screens before the reader reaches them. */
const AHEAD_SCREENS = 3;
/** Rows below the first in view noted with it, to hold the view if it is drawn away (thread-scroll.ts). */
const NEXT_ROWS = 3;

/**
 * A long session stays light: the DOM holds the last few pages while the
 * view follows the newest row, and older pages are drawn, one a frame, as
 * the reader nears the top of what is drawn; past the rows this phone
 * holds, the computer is asked for older ones as early. A row keeps its
 * page and its element for as long as it is held (model/thread-pages.ts),
 * whatever comes, goes, folds or is read again around it, so nothing on
 * screen is drawn again. Where the rows read stay on screen as pages come
 * above them is thread-scroll.ts's, before each paint.
 */
export function ThreadRows(props: {
  items: Accessor<ThreadItem[]>;
  computer: string;
  isWorking: boolean;
  scroller: () => HTMLElement | undefined;
  isPinned: () => boolean;
  /** What the computer still holds above these rows, and how to ask for it. */
  earlier?: { state: Accessor<HistoryState>; load: () => void; most: number };
  /** Hands over how rows are found on screen (thread-scroll.ts). */
  locator?: (rows: RowLocator) => void;
}) {
  const ids = createMemo(() => props.items().map(item => item.id), [], { equals: isSameList });
  const byId = createMemo(() => new Map(props.items().map(item => [item.id, item])));
  const indexOf = createMemo(() => new Map(ids().map((id, i) => [id, i])));
  // A thread read again from scratch shares no row with what was drawn: it is drawn as an opening is.
  let isRefilled = false;
  const placed = createMemo<Map<string, number>>(before => {
    const now = ids();
    isRefilled = now.length > 0 && !now.some(id => before.has(id));
    return placeRows(before.size ? before : undefined, now);
  }, new Map());
  const pageRows = createMemo(() => pagesOf(ids(), placed()));
  const pageNumbers = createMemo(() => [...pageRows().keys()], [], { equals: isSameList });
  /** The first page with rows. */
  const firstHeld = () => pageNumbers()[0] ?? 0;
  /** The first page to draw on opening: the one holding the newest FIRST_ROWS rows. */
  const openingPage = () => placed().get(ids()[Math.max(0, ids().length - FIRST_ROWS)]!) ?? 0;
  const [firstPage, setFirstPage] = createSignal(untrack(openingPage));
  const pages = createMemo(() => pageNumbers().filter(page => page >= firstPage()), [], { equals: isSameList });

  /** Each drawn row's element, by row id. */
  const elements = new Map<string, HTMLElement>();
  // Rows are in order down the page: halving finds the first in view with a few measures, not one per row.
  const firstInView = (list: HTMLElement) => {
    const rows = [...list.querySelectorAll<HTMLElement>(".thread-page > .thread-row")];
    const top = list.getBoundingClientRect().top;
    let low = 0;
    let high = rows.length - 1;
    if (high < 0) return undefined;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (rows[mid]!.getBoundingClientRect().bottom > top) high = mid;
      else low = mid + 1;
    }
    const el = rows[low]!;
    const next = rows.slice(low + 1, low + 1 + NEXT_ROWS).flatMap(row => (row.dataset.row ? [{ id: row.dataset.row, el: row }] : []));
    return el.dataset.row ? { id: el.dataset.row, el, next } : undefined;
  };
  const elementOf = (id: string) => {
    const el = elements.get(id);
    return el?.isConnected ? el : undefined;
  };
  props.locator?.({
    firstInView,
    elementOf,
    isOnScreen(id) {
      const el = elementOf(id);
      const list = props.scroller();
      if (!el || !list) return false;
      const box = list.getBoundingClientRect();
      const row = el.getBoundingClientRect();
      return row.height > 0 && row.bottom > box.top && row.top < box.bottom;
    },
  });

  /** Draws the page above the first one drawn. */
  const drawAbove = () => {
    const all = pageNumbers();
    const at = all.indexOf(pages()[0]!);
    if (at <= 0) return false;
    setFirstPage(all[at - 1]!);
    return true;
  };

  /** Whether the computer can be asked for older rows now. */
  const canAsk = () => {
    const state = props.earlier?.state();
    return !!state && state.hasMore && (state.olderFrom !== undefined || state.depth < props.earlier!.most) &&
      !state.isEarlier && !state.isLoading && !state.hasFailed;
  };

  // A thread opens on its newest rows only, so it shows at once; the other kept pages are
  // drawn above them after that paint, one a frame.
  let fillFrame = 0;
  let fillTimer: ReturnType<typeof setTimeout> | undefined;
  const fillStep = () => {
    fillFrame = 0;
    if (pages().length >= KEPT_PAGES) return;
    if (drawAbove()) fillFrame = requestAnimationFrame(fillStep);
  };
  const fillKept = () => {
    cancelAnimationFrame(fillFrame);
    clearTimeout(fillTimer);
    fillFrame = requestAnimationFrame(() => (fillTimer = setTimeout(fillStep, FILL_DELAY_MS)));
  };
  onMount(fillKept);

  // Following the newest row, keep only the last pages drawn; history refilling an emptied
  // or unrelated thread draws its newest rows first, as an opening does.
  createEffect(
    on(ids, () => {
      if (isRefilled) {
        isRefilled = false;
        setFirstPage(openingPage());
        fillKept();
      } else if (props.isPinned() && pages().length > KEPT_PAGES + 1) setFirstPage(pages()[pages().length - KEPT_PAGES]!);
      if (!pages().length && pageNumbers().length) setFirstPage(pageNumbers()[Math.max(0, pageNumbers().length - KEPT_PAGES)]!);
      // Older rows came: the reader may be near them already.
      queueNear();
    }, { defer: true }),
  );

  // The computer is asked for older rows only on the reader's own way up (a wheel, a finger, a key, the scroll bar),
  // or while an opening's rows all fit on screen: never because rows above folded or went and the rest came to fit,
  // nor because the view stopped following the end by itself (a turn's end holding the row read).
  let isGoingUp = false;
  /** The rows were once taller than the view: fitting on screen since is rows that folded or went, not an opening. */
  let hasOverflowed = false;
  const mayAsk = (list: HTMLElement) => canAsk() && (isGoingUp || !hasOverflowed && list.scrollHeight <= list.clientHeight);
  onMount(() => {
    const list = props.scroller();
    if (!list) return;
    // Looked at again once the way up is the reader's: the top may have come near before the wheel's event did.
    const up = () => {
      isGoingUp = true;
      queueNear();
    };
    let touchY: number | undefined;
    const wheel = (event: WheelEvent) => event.deltaY < 0 && up();
    const touchStart = (event: TouchEvent) => (touchY = event.touches[0]?.clientY);
    // A finger moving down the screen scrolls the rows up.
    const touchMove = (event: TouchEvent) => {
      const y = event.touches[0]?.clientY;
      if (y !== undefined && touchY !== undefined && y > touchY) up();
      touchY = y;
    };
    const key = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.defaultPrevented || target?.closest?.("input, textarea, [contenteditable]")) return;
      const scrollsUp = event.key === "PageUp" || event.key === "ArrowUp" || event.key === "Home" || (event.key === " " && event.shiftKey);
      if (scrollsUp && !hasKeyboardOverlay()) up();
    };
    // The scroll bar pressed: scrolling by hand, either way.
    const press = (event: PointerEvent) => event.target === list && up();
    list.addEventListener("wheel", wheel, { passive: true });
    list.addEventListener("touchstart", touchStart, { passive: true });
    list.addEventListener("touchmove", touchMove, { passive: true });
    list.addEventListener("pointerdown", press);
    window.addEventListener("keydown", key);
    onCleanup(() => {
      list.removeEventListener("wheel", wheel);
      list.removeEventListener("touchstart", touchStart);
      list.removeEventListener("touchmove", touchMove);
      list.removeEventListener("pointerdown", press);
      window.removeEventListener("keydown", key);
    });
  });
  // Back at the newest rows, the reader's way up is over.
  createEffect(on(props.isPinned, pinned => pinned && (isGoingUp = false), { defer: true }));

  // The top of what is drawn, watched from AHEAD_SCREENS above the view: nearing it draws
  // the page above, or past the rows held, asks the computer for older ones.
  let top: HTMLDivElement | undefined;
  let nearFrame = 0;
  const near = () => {
    nearFrame = 0;
    const list = props.scroller();
    if (list && list.scrollHeight > list.clientHeight) hasOverflowed = true;
    // Only a reader who left the newest rows loads more, unless they all fit on screen.
    if (!list || !top || (props.isPinned() && list.scrollHeight > list.clientHeight)) return;
    const box = list.getBoundingClientRect();
    if (!isNearTop(top.getBoundingClientRect().bottom, box.top, list.clientHeight, AHEAD_SCREENS)) return;
    if (drawAbove()) {
      // The rows held run out within a page: the computer is asked now, well before the top.
      if (pageNumbers().indexOf(pages()[0]!) <= 1 && mayAsk(list)) props.earlier!.load();
      queueNear();
    } else if (mayAsk(list)) props.earlier!.load();
  };
  /** Looks again next frame: the watcher says only when the top comes near, not that it still is. */
  const queueNear = () => {
    nearFrame ||= requestAnimationFrame(near);
  };
  const watchTop = (el: HTMLDivElement) => {
    top = el;
    onMount(() => {
      const list = props.scroller();
      if (!list || !("IntersectionObserver" in window)) return;
      const watch = new IntersectionObserver(entries => entries.some(e => e.isIntersecting) && queueNear(), {
        root: list,
        rootMargin: `${AHEAD_SCREENS * 100}% 0px 0px 0px`,
      });
      watch.observe(el);
      onCleanup(() => watch.disconnect());
    });
  };
  // A page asked for ended (came, or gave up), or the reader left the end: look again.
  createEffect(on(() => props.earlier?.state(), queueNear, { defer: true }));
  createEffect(on(props.isPinned, queueNear, { defer: true }));
  onCleanup(() => {
    cancelAnimationFrame(fillFrame);
    cancelAnimationFrame(nearFrame);
    clearTimeout(fillTimer);
  });

  const retry = () => {
    props.earlier?.load();
  };

  /** One row, by id: the same element for as long as the row is held, however its content or place changes. */
  const Row = (row: { id: string }) => {
    const id = row.id;
    const item = createMemo(() => byId().get(id));
    const isLive = () => props.isWorking && (indexOf().get(id) ?? -1) >= ids().length - 2;
    let el: HTMLDivElement | undefined;
    onCleanup(() => elements.get(id) === el && elements.delete(id));
    return (
      <div class="thread-row" data-row={id} ref={made => elements.set(id, (el = made))}>
        <Show when={item()}>{shown => <ThreadRow item={shown()} computer={props.computer} isLive={isLive()} />}</Show>
      </div>
    );
  };

  return (
    <>
      <div class="thread-top" ref={watchTop}>
        <Show when={firstPage() <= firstHeld() && props.items().length > 0 && props.earlier}>
          {earlier => (
            <Switch>
              <Match when={earlier().state().isEarlier}>
                <p class="thread-earlier is-loading" role="status">
                  <WorkingMark />
                  {t("thread.loadingEarlier")}
                </p>
              </Match>
              <Match when={earlier().state().hasFailed}>
                <button class="thread-earlier" onClick={retry}>
                  {t("thread.retryEarlier")}
                </button>
              </Match>
              <Match when={earlier().state().hasMore && earlier().state().olderFrom === undefined && earlier().state().depth >= earlier().most}>
                <p class="thread-earlier-note">{t("thread.earlierOnComputer")}</p>
              </Match>
              <Match when={!earlier().state().hasMore && earlier().state().isRead}>
                <p class="thread-earlier-note">{t("thread.start")}</p>
              </Match>
            </Switch>
          )}
        </Show>
      </div>
      <For each={pages()}>
        {page => {
          const rows = createMemo(() => pageRows().get(page) ?? [], [], { equals: isSameList });
          return (
            <div class="thread-page">
              <For each={rows()}>{id => <Row id={id} />}</For>
            </div>
          );
        }}
      </For>
    </>
  );
}
