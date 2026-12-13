import { expect, it } from "vitest"
import { SECURITY_HEADERS } from "../../web/build/headers"
import { appPath } from "./app"
import { env, makeAuth, randomAddress } from "./fixtures.test-support"
import worker from "./index"

// A relay of a person's own serving the phone app from its ASSETS binding. The
// fake answers like workerd's disk service: a file as octet-stream, a folder as
// a JSON listing, anything else 404.

const INDEX = "<!doctype html><title>Afar</title>"
const SCRIPT = "console.log('app')"
const APP = { version: "0.0.0", build: "abc1234" }
const FILES: Record<string, string> = {
  "/index.html": INDEX, "/sw.js": "self.x = 1", "/app.json": JSON.stringify(APP), "/_headers": "/*\n  X: y\n",
  "/manifest.webmanifest": "{}", "/icon.svg": "<svg/>", "/assets/index-abc123.js": SCRIPT, "/assets/style-abc123.css": "a{}"
}

function assets(files: Record<string, string> = FILES) {
  const asked: string[] = []
  const binding = {
    async fetch(request: Request) {
      const { pathname } = new URL(request.url)
      asked.push(pathname)
      if (pathname in files) return new Response(files[pathname], { headers: { "content-type": "application/octet-stream" } })
      if (pathname === "/" || pathname.replace(/\/$/, "") === "/assets") return Response.json([{ name: "index.html", type: "file" }])
      return new Response("Not Found", { status: 404 })
    }
  }
  return { asked, bindings: { ...env, ASSETS: binding as unknown as Fetcher } }
}

function get(bindings: typeof env, path: string, init: RequestInit = {}) {
  return worker.fetch(new Request("https://relay.example" + path, init), bindings)
}

it("serves index.html at / and for app routes, with the app's security headers and no caching", async () => {
  const { bindings } = assets()
  for (const path of ["/", "/settings", "/s/0123456789abcdef", "/assets", "/assets/"]) {
    const response = await get(bindings, path)
    expect(response.status, path).toBe(200)
    expect(await response.text()).toBe(INDEX)
    expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8")
    expect(response.headers.get("cache-control")).toBe("no-cache")
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) expect(response.headers.get(name), name).toBe(value)
  }
})

it("serves built files by type, hashed ones for a year and the rest checked each time", async () => {
  const { bindings } = assets()
  const script = await get(bindings, "/assets/index-abc123.js")
  expect([script.status, await script.text()]).toEqual([200, SCRIPT])
  expect(script.headers.get("content-type")).toBe("text/javascript; charset=utf-8")
  expect(script.headers.get("cache-control")).toBe("public, max-age=31536000, immutable")
  expect(script.headers.get("content-security-policy")).toBe(SECURITY_HEADERS["Content-Security-Policy"])
  const types = { "/assets/style-abc123.css": "text/css; charset=utf-8", "/sw.js": "text/javascript; charset=utf-8",
    "/app.json": "application/json", "/manifest.webmanifest": "application/manifest+json", "/icon.svg": "image/svg+xml" }
  for (const [path, type] of Object.entries(types)) {
    const response = await get(bindings, path)
    expect(response.headers.get("content-type"), path).toBe(type)
    expect(response.headers.get("cache-control"), path).toBe(path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache")
  }
})

it("answers a missing file and _headers with a plain 404, and never asks for a folder", async () => {
  const { bindings, asked } = assets()
  for (const path of ["/assets/missing.js", "/_headers", "/odd%20name.js"]) {
    const response = await get(bindings, path)
    expect(response.status, path).toBe(404)
    expect(await response.text()).toBe("Not found")
    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8")
  }
  await get(bindings, "/assets/")
  expect(asked).not.toContain("/_headers")
  expect(asked.filter(path => !path.includes("."))).toEqual([])
  expect(["/", "/a/b", "/x.js", "/_headers", "/a b.js"].map(appPath))
    .toEqual(["/index.html", "/index.html", "/x.js", null, null])
})

it("answers HEAD with the headers and no body", async () => {
  const { bindings } = assets()
  const head = await get(bindings, "/", { method: "HEAD" })
  expect(head.status).toBe(200)
  expect(head.headers.get("content-type")).toBe("text/html; charset=utf-8")
  expect(head.headers.get("x-content-type-options")).toBe("nosniff")
  expect(await head.text()).toBe("")
  const missing = await get(bindings, "/assets/missing.js", { method: "HEAD" })
  expect([missing.status, await missing.text()]).toEqual([404, ""])
})

it("keeps the API first: /v1/info names the app, unknown API paths and other methods stay JSON 404", async () => {
  const { bindings, asked } = assets()
  const info = await get(bindings, "/v1/info")
  expect(await info.json()).toEqual({ afar: 1, version: expect.any(String), origins: ["https://phone.example", "https://second.example"], keyRequired: false, app: APP })
  for (const [path, method] of [["/v1/nothing", "GET"], ["/v1", "GET"], ["/", "POST"], ["/settings", "DELETE"]]) {
    const response = await get(bindings, path!, { method })
    expect(response.status, path).toBe(404)
    expect(await response.json()).toEqual({ error: "not-found" })
  }
  await get(bindings, "/v1/info")
  // app.json is read once per binding.
  expect(asked.filter(path => path === "/app.json")).toHaveLength(1)
})

it("lets the app it serves call it from its own address, as Host or a proxy's X-Forwarded-Host names it", async () => {
  const { bindings } = assets()
  const computer = await makeAuth("computer")
  const ways: Record<string, string>[] = [
    { origin: "https://relay.example", host: "relay.example" },
    { origin: "https://relay.example:8443", host: "RELAY.example:8443" },
    { origin: "https://relay.example", host: "127.0.0.1:8080", "x-forwarded-host": "relay.example, proxy.internal" }
  ]
  for (const headers of ways) {
    const preflight = await get(bindings, "/v1/rooms", { method: "OPTIONS", headers: { ...headers, "access-control-request-method": "POST" } })
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get("access-control-allow-origin")).toBe(headers.origin)
    const made = await get(bindings, "/v1/rooms", { method: "POST", body: JSON.stringify({ computerTokenHash: computer.hash }),
      headers: { ...headers, "content-type": "application/json", "CF-Connecting-IP": randomAddress() } })
    expect(made.status).toBe(201)
    expect(made.headers.get("access-control-allow-origin")).toBe(headers.origin)
  }
})

it("still refuses a foreign origin, and a proxy's second host", async () => {
  const { bindings } = assets()
  const refused: Record<string, string>[] = [
    { origin: "https://evil.example", host: "relay.example" },
    { origin: "https://relay.example", host: "relay.example:8443" },
    { origin: "https://relay.example/", host: "relay.example" },
    { origin: "null", host: "null" },
    { origin: "https://relay.example", host: "127.0.0.1:8080", "x-forwarded-host": "proxy.internal, relay.example" }
  ]
  for (const headers of refused) {
    for (const method of ["OPTIONS", "POST"]) {
      const denied = await get(bindings, "/v1/rooms", { method, headers })
      expect(denied.status, JSON.stringify(headers)).toBe(403)
      expect(denied.headers.get("access-control-allow-origin")).toBeNull()
    }
  }
})

it("without the app: the root page, no app in /v1/info and no same-origin rule", async () => {
  for (const bindings of [env, assets({ "/index.html": INDEX }).bindings]) {
    const root = await get(bindings, "/")
    expect(await root.text()).toContain("<p>This is an Afar relay. It is working.</p>")
    expect((await get(bindings, "/settings")).status).toBe(404)
    expect(await (await get(bindings, "/v1/info")).json()).not.toHaveProperty("app")
    const own = await get(bindings, "/v1/rooms", { method: "OPTIONS", headers: { origin: "https://relay.example", host: "relay.example" } })
    expect(own.status).toBe(403)
  }
})
