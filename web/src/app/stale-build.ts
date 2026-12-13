// A page left open across a deploy asks for chunks the host no longer has
// (Thread, Settings, a language), and Vite reports that as vite:preloadError.
// Loading the page again brings the current build. At most once a minute, so a
// host that is really down does not reload in a loop.

const KEY = "afar.staleBuildReload";
const WAIT_MS = 60_000;

/** Whether to reload now; notes the time when it says yes, under `key` (each reason to reload counts on its own). */
export function shouldReload(storage: Pick<Storage, "getItem" | "setItem">, now: number, key = KEY): boolean {
  try {
    if (now - Number(storage.getItem(key) ?? 0) < WAIT_MS) return false;
    storage.setItem(key, String(now));
    return true;
  } catch {
    return false;
  }
}

export function watchStaleBuild(): void {
  let departure: { event: BeforeUnloadEvent; at: number } | undefined;
  window.addEventListener("beforeunload", event => { departure = { event, at: Date.now() }; }, { passive: true });
  window.addEventListener("pageshow", () => { departure = undefined; });
  window.addEventListener("vite:preloadError", event => {
    // Leaving cancels in-flight lazy imports. WebKit reports those errors before
    // pagehide, while the old document is still visible. Let the navigation finish.
    // A cancelled departure that never fires pageshow cannot suppress the next recovery period.
    if (departure && !departure.event.defaultPrevented && !departure.event.returnValue && Date.now() - departure.at < WAIT_MS) {
      event.preventDefault();
      return;
    }
    if (!shouldReload(sessionStorage, Date.now())) return;
    event.preventDefault();
    location.reload();
  });
}
