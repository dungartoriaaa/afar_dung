// Rules the extension enforces on its own: the native host and the mod are not
// trusted for these (docs/chrome-link.md). With the person's "Full DevTools
// access" switch off, the list below names each method, because several
// methods in the allowed domains run page script or reach files
// (DOM.setOuterHTML, DOM.setFileInputFiles,
// Page.addScriptToEvaluateOnNewDocument, Network.loadNetworkResource). Add a
// method here only when a tool needs it. With the switch on, any method passes
// except those in fullCdpRefusal.
import { isFixedExpression } from "../expressions";

const RELAYED: ReadonlySet<string> = new Set([
  // Accessibility: read only.
  "Accessibility.enable",
  "Accessibility.disable",
  "Accessibility.getFullAXTree",
  "Accessibility.getPartialAXTree",
  "Accessibility.queryAXTree",
  "Accessibility.getRootAXNode",
  "Accessibility.getChildAXNodes",
  "Accessibility.getAXNodeAndAncestors",
  // DOM: reading, geometry and focus; nothing that writes markup, attributes or files.
  "DOM.enable",
  "DOM.disable",
  "DOM.getDocument",
  "DOM.describeNode",
  "DOM.requestChildNodes",
  "DOM.querySelector",
  "DOM.querySelectorAll",
  "DOM.getAttributes",
  "DOM.getOuterHTML",
  "DOM.getBoxModel",
  "DOM.getContentQuads",
  "DOM.getNodeForLocation",
  "DOM.getFrameOwner",
  "DOM.pushNodesByBackendIdsToFrontend",
  "DOM.performSearch",
  "DOM.getSearchResults",
  "DOM.discardSearchResults",
  "DOM.scrollIntoViewIfNeeded",
  "DOM.focus",
  // Input: what a person can do with a mouse, keys and touch.
  "Input.dispatchMouseEvent",
  "Input.dispatchKeyEvent",
  "Input.insertText",
  "Input.dispatchTouchEvent",
  // Page: navigation (checked below), screenshots and layout.
  // No Page.disable: it would drop the extension's own input listener (user-input.ts).
  "Page.enable",
  "Page.navigate",
  "Page.reload",
  "Page.stopLoading",
  "Page.getNavigationHistory",
  "Page.getFrameTree",
  "Page.getLayoutMetrics",
  "Page.captureScreenshot",
  "Page.bringToFront",
  "Page.handleJavaScriptDialog",
  // Runtime: only the fixed expressions (checked below).
  "Runtime.evaluate",
  // Network: on and off only; bodies need full DevTools access.
  "Network.enable",
  "Network.disable",
  "Emulation.setDeviceMetricsOverride",
]);

/** Domains the host may never reach, named so the refusal says so. */
const NEVER = new Set(["Browser", "Target", "Storage", "Fetch"]);

/** Runtime.evaluate options that cannot widen what a fixed expression does. */
const EVALUATE_KEYS = new Set(["expression", "returnByValue", "silent", "timeout", "contextId", "uniqueContextId"]);

export function isWebUrl(url: unknown): url is string {
  if (typeof url !== "string") return false;
  try {
    const { protocol } = new URL(url);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

/** Why a CDP call from the host is refused, or null when it may be relayed. */
export function cdpRefusal(method: unknown, params: unknown): string | null {
  if (typeof method !== "string") return "method must be a string";
  const domain = method.split(".")[0] ?? "";
  if (NEVER.has(domain)) return `${domain}.* is never relayed`;
  if (!RELAYED.has(method)) return `${method} is not relayed`;
  if (params !== undefined && (typeof params !== "object" || params === null || Array.isArray(params))) {
    return "params must be an object";
  }
  const p = (params ?? {}) as Record<string, unknown>;
  if (method === "Runtime.evaluate") return evaluateRefusal(p);
  if (method === "Page.navigate" && !isWebUrl(p.url)) return "only http and https URLs";
  if (method === "Page.reload" && "scriptToEvaluateOnLoad" in p) return "scripts on load are not relayed";
  return null;
}

/**
 * Domains refused even with full DevTools access: they act on the whole
 * browser or profile (every site's storage and cookies, service workers,
 * extensions, this one's switch included, installed apps), or reach tabs and
 * targets other than the one Claude may use, which could close the person's
 * tabs or open pages outside the site question.
 */
const FULL_NEVER_DOMAINS = new Set(["Browser", "Target", "Storage", "ServiceWorker", "Extensions", "PWA", "Tethering", "Cast"]);

/** The extension holds the page's requests itself (guard.ts): Fetch from the host could let one go without the person. */
const HOLDS = "would let go of the page's requests that Afar holds for the person's answer";

const PROFILE = "acts on every site in the profile, not only this page";
const FILES = "reaches files on the computer";
const THE_TAB = "closes or wipes the person's tab";
const WATCH = "would blind Afar to the person's own input in the tab";

/** Methods in otherwise open domains refused even with full DevTools access, and why. */
const FULL_NEVER = new Map<string, string>([
  ["Network.getAllCookies", PROFILE],
  ["Network.setCookie", PROFILE],
  ["Network.setCookies", PROFILE],
  ["Network.deleteCookies", PROFILE],
  ["Network.clearBrowserCookies", PROFILE],
  ["Network.clearBrowserCache", PROFILE],
  ["Security.setIgnoreCertificateErrors", PROFILE],
  ["DOM.setFileInputFiles", FILES],
  ["Page.setDownloadBehavior", FILES],
  ["Network.loadNetworkResource", FILES],
  ["Network.setRequestInterception", HOLDS],
  ["Page.close", THE_TAB],
  ["Page.crash", THE_TAB],
  ["Page.resetNavigationHistory", THE_TAB],
  // user-input.ts: the listener needs Runtime and Page enabled, its binding and its script.
  ["Page.disable", WATCH],
  ["Runtime.disable", WATCH],
  ["Runtime.removeBinding", WATCH],
  ["Page.removeScriptToEvaluateOnNewDocument", WATCH],
  ["Input.setIgnoreInputEvents", WATCH],
]);

/**
 * Why a CDP call is refused with full DevTools access on, or null. Any page
 * script and any DevTools method on the tab passes; what stays refused keeps
 * the rules that hold in both modes: web pages only, the person's tabs never
 * closed, other sites and files out of reach, and their input still pausing
 * Claude.
 */
export function fullCdpRefusal(method: unknown, params: unknown): string | null {
  if (typeof method !== "string") return "method must be a string";
  const domain = method.split(".")[0] ?? "";
  if (FULL_NEVER_DOMAINS.has(domain)) return `${domain}.* is never relayed: it acts beyond the page`;
  if (domain === "Fetch") return `Fetch.* is never relayed: it ${HOLDS}`;
  const why = FULL_NEVER.get(method);
  if (why) return `${method} is never relayed: it ${why}`;
  if (params !== undefined && (typeof params !== "object" || params === null || Array.isArray(params))) {
    return "params must be an object";
  }
  const p = (params ?? {}) as Record<string, unknown>;
  if (method === "Page.navigate" && !isWebUrl(p.url)) return "only http and https URLs";
  if (method === "Network.getCookies" && p.urls !== undefined) return "only this page's own cookies: leave out urls";
  const drag = p.data as { files?: unknown } | undefined;
  if (method === "Input.dispatchDragEvent" && Array.isArray(drag?.files) && drag.files.length > 0) return `${method} with files is never relayed: it ${FILES}`;
  return null;
}

function evaluateRefusal(p: Record<string, unknown>): string | null {
  if (!isFixedExpression(p.expression)) return "only the fixed page expressions";
  if (p.returnByValue !== true) return "returnByValue must be true";
  const extra = Object.keys(p).filter((key) => !EVALUATE_KEYS.has(key));
  return extra.length > 0 ? `Runtime.evaluate does not take ${extra.join(", ")}` : null;
}
