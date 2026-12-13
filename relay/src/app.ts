import { SECURITY_HEADERS } from "../../web/build/headers"

// The phone app (web/, built) served by a relay of a person's own, so the
// pairing QR opens it on their own address. ASSETS holds the built files:
// Workers static assets on Cloudflare, a read-only disk service under workerd
// (deploy/workerd.capnp). Both answer the exact file asked for, so this module
// picks the file and sets every header itself. The shared relay has no ASSETS.
// The Rust relay (core/, afar-core relay serve) serves it by the same rules.

export type AppInfo = { version: string; build: string }

const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  json: "application/json",
  webmanifest: "application/manifest+json",
  svg: "image/svg+xml",
  png: "image/png",
  woff2: "font/woff2"
}

/** Built files under /assets/ carry a content hash; everything else is checked again each time. */
const IMMUTABLE = "public, max-age=31536000, immutable"

/** What each bundle's app.json said, read once per binding. */
const known = new WeakMap<Fetcher, Promise<AppInfo | null>>()

/** The bundle's file at `path`, or null when it has none. */
async function file(assets: Fetcher, path: string, base: string) {
  const response = await assets.fetch(new Request(new URL(path, base)))
  if (response.status === 200) return response
  await response.body?.cancel()
  return null
}

async function readInfo(assets: Fetcher, base: string): Promise<AppInfo | null> {
  const found = await file(assets, "/app.json", base)
  // As bytes: the binding names no text type, and workerd warns on .json() then.
  const data = found && JSON.parse(new TextDecoder().decode(await found.arrayBuffer())) as Partial<AppInfo> | null
  return typeof data?.version === "string" && typeof data.build === "string" ? { version: data.version, build: data.build } : null
}

/** The app's version and build when this relay serves the app, else null. A failed read is tried again next time. */
export function appInfo(request: Request, assets: Fetcher | undefined): Promise<AppInfo | null> {
  if (!assets) return Promise.resolve(null)
  let info = known.get(assets)
  if (!info) {
    info = readInfo(assets, request.url).catch(() => { known.delete(assets); return null })
    known.set(assets, info)
  }
  return info
}

/**
 * The bundle file a GET or HEAD outside /v1 names: index.html for `/` and for
 * any path whose last segment has no dot (the app routes in the browser), else
 * the file itself; null for one it never serves. The bundle has no file without
 * a dot but `_headers`, and workerd's disk service answers a folder with a
 * listing, so a dotless path is never fetched as it is.
 */
export function appPath(pathname: string): string | null {
  if (!pathname.slice(pathname.lastIndexOf("/") + 1).includes(".")) return pathname === "/_headers" ? null : "/index.html"
  return /^(?:\/[\w.-]+)+$/.test(pathname) ? pathname : null
}

function headersFor(path: string) {
  const type = TYPES[path.slice(path.lastIndexOf(".") + 1)] ?? "application/octet-stream"
  return { ...SECURITY_HEADERS, "Content-Type": type, "Cache-Control": path.startsWith("/assets/") ? IMMUTABLE : "no-cache" }
}

/** Answers a GET or HEAD outside /v1 from the bundle, with a plain 404 for a file it does not have. */
export async function serveApp(request: Request, assets: Fetcher, pathname: string) {
  const path = appPath(pathname)
  const found = path === null ? null : await file(assets, path, request.url)
  if (!path || !found) {
    return new Response(request.method === "HEAD" ? null : "Not found", { status: 404, headers: {
      ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache"
    } })
  }
  if (request.method !== "HEAD") return new Response(found.body, { headers: headersFor(path) })
  await found.body?.cancel()
  return new Response(null, { headers: headersFor(path) })
}

/**
 * Whether `origin` is this relay's own address, as the browser named it in Host
 * or a proxy in front (Caddy before Docker) in X-Forwarded-Host. A browser sets
 * Host itself and sends X-Forwarded-Host only after a preflight, which another
 * origin fails; tokens guard every room route anyway.
 */
export function sameOrigin(request: Request, origin: string) {
  let url: URL
  try { url = new URL(origin) } catch { return false }
  if (!/^https?:$/.test(url.protocol) || url.origin !== origin) return false
  const forwarded = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim()
  return [request.headers.get("host"), forwarded].some(host => host?.toLowerCase() === url.host)
}
