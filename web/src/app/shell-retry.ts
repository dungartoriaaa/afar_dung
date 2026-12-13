// While the host restarts (a relay this computer runs, a deploy), a screen's code
// can fail to load, which would leave a blank page. The app says it is
// reconnecting instead, asks the host every few seconds, and loads again by itself
// once the host answers with the app page. The probe is a plain fetch, which the
// service worker leaves to the network (sw.ts answers navigations and assets only).

/** How often the host is asked while it does not answer. */
export const SHELL_CHECK_MS = 4_000;

/** Whether the host is back: it answers the app's address with the app page, not an error or JSON. */
export function isShellBack(response: Response | undefined): boolean {
  return response?.ok === true && (response.headers.get("content-type") ?? "").toLowerCase().includes("text/html");
}

/**
 * Calls `onBack` once, the first time the host answers with the app page: asked
 * every `everyMs` and whenever the device comes back online. Returns the stop.
 */
export function watchShellBack(
  onBack: () => void,
  probe: () => Promise<Response> = () => fetch("/", { cache: "no-store" }),
  everyMs = SHELL_CHECK_MS,
): () => void {
  let isStopped = false;
  const check = async () => {
    const response = await probe().catch(() => undefined);
    if (isStopped || !isShellBack(response)) return;
    stop();
    onBack();
  };
  const onOnline = () => void check();
  const timer = setInterval(onOnline, everyMs);
  globalThis.addEventListener?.("online", onOnline);
  function stop() {
    isStopped = true;
    clearInterval(timer);
    globalThis.removeEventListener?.("online", onOnline);
  }
  return stop;
}
