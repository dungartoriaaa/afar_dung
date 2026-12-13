// Built assets carry a content hash, so a kept copy never goes stale. The host
// answers a path it does not have with the app page (single-page fallback), so
// after a deploy a page from the build before asks for assets that are gone and
// gets HTML back. That is never kept, and is answered as missing: kept, it
// would blank the app on every launch until the next deploy.

/** Whether a response is the app page rather than the asset asked for. */
export function isAppPage(response: Response): boolean {
  return (response.headers.get("content-type") ?? "").toLowerCase().includes("text/html");
}

/** What the worker answers for an asset from the network, and whether it keeps a copy. */
export function assetAnswer(response: Response): { response: Response; isKept: boolean } {
  if (!response.ok) return { response, isKept: false };
  if (isAppPage(response)) return { response: new Response(null, { status: 404, statusText: "Not Found" }), isKept: false };
  return { response, isKept: true };
}
