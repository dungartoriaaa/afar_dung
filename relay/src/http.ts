export class HttpError extends Error {
  constructor(readonly status: number, code: string) { super(code) }
}

export function requireValue(condition: unknown, status = 400, code = "invalid-request"): asserts condition {
  if (!condition) throw new HttpError(status, code)
}

export function json(value: unknown, status = 200): Response {
  return Response.json(value, { status, headers: { "cache-control": "no-store" } })
}

export function failure(error: unknown): Response {
  if (error instanceof HttpError) return json({ error: error.message }, error.status)
  return json({ error: "relay-error" }, 500)
}

export const MAX_BODY = 256 * 1024
export function object(input: unknown): Record<string, unknown> {
  requireValue(input && typeof input === "object" && !Array.isArray(input))
  return input as Record<string, unknown>
}

export async function body(request: Request, max = MAX_BODY) {
  return object(await readJson(request, max))
}

export async function readJson(request: Request, max = MAX_BODY): Promise<unknown> {
  requireValue(Number(request.headers.get("content-length") ?? 0) <= max, 413, "too-large")
  const reader = request.body?.getReader()
  requireValue(reader)
  const parts: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > max) {
      void reader.cancel().catch(() => {})
      throw new HttpError(413, "too-large")
    }
    parts.push(value)
  }
  try {
    const bytes = new Uint8Array(size)
    let offset = 0
    for (const part of parts) { bytes.set(part, offset); offset += part.length }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes))
  } catch { throw new HttpError(400, "invalid-json") }
}

export function id(value: unknown): string {
  requireValue(typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value))
  return value
}

export function integer(value: unknown): number {
  requireValue(typeof value === "number" && Number.isSafeInteger(value) && value >= 0)
  return value
}

export function param(url: URL, key: string, max = Number.MAX_SAFE_INTEGER) {
  const raw = url.searchParams.get(key) ?? "0"
  requireValue(/^\d+$/.test(raw))
  const n = integer(Number(raw))
  requireValue(n <= max)
  return n
}

export function hashBytes(value: unknown): Uint8Array<ArrayBuffer> {
  requireValue(typeof value === "string")
  if (/^[a-fA-F0-9]{64}$/.test(value)) {
    return Uint8Array.from(value.match(/../g)!, byte => parseInt(byte, 16))
  }
  requireValue(/^[a-zA-Z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(value))
  return Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0))
}

export async function credentials(who: unknown, token: unknown) {
  try {
    return { id: id(who), hash: await crypto.subtle.digest("SHA-256", hashBytes(token)) }
  } catch { throw new HttpError(401, "unauthorized") }
}

export function sealed(value: unknown): string {
  requireValue(typeof value === "string" && value.length > 0 && /^[\w.-]+$/.test(value))
  return value
}

