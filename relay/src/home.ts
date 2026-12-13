import { listedOrigin } from "./cors"

// What a person sees who opens the relay's address in a browser: that it is up,
// and that phones use it through the app. Static: nothing about rooms, load or
// secrets. core/src/relay/home.rs serves the same page.

/** Nothing on the page may load or run, and a link out carries no referrer. */
export const HOME_HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cache-control": "no-store"
}

const HEAD = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Afar relay</title>
<style>
:root{--bg:#f7f6f3;--ink:#1c1b19;--muted:#6d6a64;--link:#0a6559}
@media (prefers-color-scheme:dark){:root{--bg:#141413;--ink:#eceae5;--muted:#9a978f;--link:#5fd3bf}}
body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--muted);font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:30rem;padding:2rem}
h1{margin:0 0 1rem;color:var(--ink);font-size:1.5rem;font-weight:600;letter-spacing:-0.01em}
p{margin:0 0 .5rem}
a{color:var(--link);text-underline-offset:.2em}
</style>
</head>
<body>
<main>
<h1>Afar relay</h1>
<p>This is an Afar relay. It is working.</p>
<p>Phones use it through the Afar app, so there is nothing to do here.</p>
`
const TAIL = `</main>
</body>
</html>
`

/** The first listed phone app origin, when it is a plain http(s) origin. */
function appOrigin(configured = "") {
  return configured.split(",").map(entry => entry.trim()).find(entry => listedOrigin(entry, configured))
}

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }

/** Text or an attribute value as HTML reads it back, whatever it holds. */
export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, char => ESCAPES[char]!)

export function homePage(configured?: string) {
  const app = appOrigin(configured)
  return HEAD + (app ? `<p><a href="${escapeHtml(app)}">${escapeHtml("Open the Afar app")}</a></p>\n` : "") + TAIL
}

export function home(request: Request, configured?: string) {
  return new Response(request.method === "HEAD" ? null : homePage(configured), { headers: HOME_HEADERS })
}
