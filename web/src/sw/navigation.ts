// A navigation (opening the app, a reload, a link to a session) is answered by
// the network when it brings the app page, and by the app page kept from before
// when it does not: offline, too slow, or a host that answers with something
// else while it restarts (a relay's JSON error, a 502 from a tunnel). The app
// then shows its last state and says it is reconnecting, never raw JSON or a
// blank page. With no page kept yet, a small page says so and tries again.

import { isAppPage } from "./assets";

/** How long a navigation waits on the network before the kept app page answers instead. */
export const NAVIGATION_WAIT_MS = 4_000;
/** How often the stand-in page tries again. */
export const RETRY_S = 5;

/** What answers a navigation the network replied to: that reply (and whether to keep it as the app page), or the kept app page. */
export type NavigationChoice = { use: "network"; isKept: boolean } | { use: "kept" };

/** Whether a path names a file (`/icon.svg`), not one of the app's own routes (`/s/abc`, `/settings`). */
function isFilePath(pathname: string): boolean {
  return /\.[a-z0-9]+$/i.test(pathname.split("/").pop() ?? "");
}

/**
 * The network's reply is used when it is the app page, or a file opened as a
 * page. A redirect is shown but never kept: it may lead to a sign-in or error page.
 */
export function navigationChoice(response: Response, pathname: string): NavigationChoice {
  if (response.ok && isAppPage(response)) return { use: "network", isKept: !response.redirected && !isFilePath(pathname) };
  if (response.ok && isFilePath(pathname)) return { use: "network", isKept: false };
  return { use: "kept" };
}

/**
 * No app page kept and the host did not send one: a page that says the app is
 * reconnecting and loads again by itself, in the words the worker has.
 */
export function standInPage(reconnecting: string): Response {
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`
    + `<meta name="color-scheme" content="light dark"><meta http-equiv="refresh" content="${RETRY_S}"><title>Afar</title>`
    + `<style>body{margin:0;min-height:100dvh;display:grid;place-items:center;font:15px system-ui,sans-serif;`
    + `background:light-dark(#f7f6f3,#141413);color:light-dark(#6b6862,#a19e97)}</style></head>`
    + `<body><p role="status">${escapeHtml(reconnecting)}</p></body></html>`;
  return new Response(html, { status: 503, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

/**
 * The answer to a navigation: the network's when it is fit to show, else the kept
 * app page, else the stand-in. With a page kept, the network gets `waitMs`; past
 * that the kept page answers and the network's reply still refreshes it (`network`
 * keeps it itself).
 */
export async function answerNavigation(
  network: Promise<{ response: Response; choice: NavigationChoice }>,
  kept: Response | undefined,
  standIn: () => Response,
  waitMs = NAVIGATION_WAIT_MS,
): Promise<Response> {
  const fetched = network.catch(() => undefined);
  const late = kept ? new Promise<undefined>(resolve => setTimeout(resolve, waitMs, undefined)) : new Promise<never>(() => {});
  const got = await Promise.race([fetched, late]);
  if (got?.choice.use === "network") return got.response;
  return kept ?? standIn();
}
