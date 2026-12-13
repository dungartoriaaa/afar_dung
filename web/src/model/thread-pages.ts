// How a long thread is cut into pages for drawing (ui/thread/ThreadRows.tsx).
// A row keeps the page it was first put in for as long as it is held, so
// rows that come, go or change around it never move it to another page,
// where it would be drawn again: older rows get pages numbered below the
// first, newer ones fill the last page and then new ones.

/** Rows per page. */
export const PAGE = 50;

/** Each row's page, by row id. Page numbers grow down the thread. */
export type PageMap = ReadonlyMap<string, number>;

/**
 * Puts the rows `ids` (in order) in pages, every row held in `before` in its
 * page still. Rows in front of the first one held fill new pages above it,
 * the newest first, so the short page is the oldest. A row inserted between
 * joins the page of the row before it; rows after the last one held fill the
 * last page, then new ones. A row moved up past rows of a later page joins
 * that page, so pages stay in order. With no row held before (a thread read
 * again from scratch), pages start over from 0.
 */
export function placeRows(before: PageMap | undefined, ids: readonly string[]): Map<string, number> {
  const out = new Map<string, number>();
  const known = before ? ids.findIndex(id => before.has(id)) : -1;
  if (!before || known < 0) {
    ids.forEach((id, i) => out.set(id, Math.floor(i / PAGE)));
    return out;
  }
  const first = before.get(ids[known]!)!;
  for (let i = known - 1; i >= 0; i--) out.set(ids[i]!, first - 1 - Math.floor((known - 1 - i) / PAGE));
  let lastKnown = known;
  for (let i = ids.length - 1; i > known; i--) {
    if (before.has(ids[i]!)) {
      lastKnown = i;
      break;
    }
  }
  let page = first;
  let count = 0;
  for (let i = known; i < ids.length; i++) {
    const id = ids[i]!;
    const held = before.get(id);
    if (held !== undefined && held > page) {
      page = held;
      count = 0;
    } else if (held === undefined && i > lastKnown && count >= PAGE) {
      page++;
      count = 0;
    }
    out.set(id, page);
    count++;
  }
  return out;
}

/** The rows of each page, in order, from rows placed by `placeRows`. */
export function pagesOf(ids: readonly string[], placed: PageMap): Map<number, string[]> {
  const pages = new Map<number, string[]>();
  for (const id of ids) {
    const page = placed.get(id)!;
    const rows = pages.get(page);
    if (rows) rows.push(id);
    else pages.set(page, [id]);
  }
  return pages;
}

/** Whether an element whose bottom is at `bottom` is within `screens` screens above the top of a view at `top`, `height` tall. */
export const isNearTop = (bottom: number, top: number, height: number, screens: number) => bottom >= top - height * screens;

/** Whether two lists hold the same items in the same order. */
export const isSameList = <T>(a: readonly T[], b: readonly T[]) => a.length === b.length && a.every((x, i) => x === b[i]);
