// Notices the person typing or clicking in a tab Claude is using, so Claude
// pauses there until they hand the tab back (docs/architecture.md, "Stop").
// With no content scripts, the only view of page input is from inside the
// page: a listener in an isolated world, which the page's own scripts cannot
// see or call, reports trusted pointerdown and keydown through a CDP binding.
// Binding calls reach the extension only with Runtime enabled (checked in
// headless Chromium 159), and the listener follows navigations only with Page
// enabled, which is why the host may not send Page.disable.
//
// Claude's cursor and frame (overlay.ts) live in the same world: a press on
// their Stop pill is the person's Stop, not input in the page.

export const INPUT_WORLD = "afar";
export const INPUT_BINDING = "__afarUserInput";
/** What the Stop pill sends through the binding instead of an event type. */
export const STOP_PAYLOAD = "stop";
/** The overlay's object in the world, which says whether an event is on the pill. */
export const OVERLAY_GLOBAL = "__afarOverlay";

/** CDP's Input.dispatch* events are trusted too: input this soon after Claude's own is Claude's. */
export const SYNTHETIC_GRACE_MS = 500;

const LISTENER =
  `(() => { const tell = (event) => { if (event.isTrusted && !globalThis.${OVERLAY_GLOBAL}?.owns(event)) ${INPUT_BINDING}(event.type); };` +
  ` for (const type of ["pointerdown", "keydown"]) addEventListener(type, tell, { capture: true, passive: true }); })()`;

/** Sent by the extension itself right after each attach, never by the host. */
export const WATCH_COMMANDS: readonly (readonly [string, object])[] = [
  ["Runtime.enable", {}],
  ["Page.enable", {}],
  ["Runtime.addBinding", { name: INPUT_BINDING, executionContextName: INPUT_WORLD }],
  ["Page.addScriptToEvaluateOnNewDocument", { source: LISTENER, worldName: INPUT_WORLD, runImmediately: true }],
];

export function isUserInput(method: string, params: unknown): boolean {
  return method === "Runtime.bindingCalled" && (params as { name?: unknown } | undefined)?.name === INPUT_BINDING;
}

/** The person pressed Stop on the overlay's pill. */
export function isStopPress(params: unknown): boolean {
  return (params as { payload?: unknown } | undefined)?.payload === STOP_PAYLOAD;
}
