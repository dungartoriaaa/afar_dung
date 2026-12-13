import type { EngineInterface, HttpInit, HttpResponse } from 'claude-code'

import { features } from './features'
import { removeFile, writeFromBase64Files } from './files'
import { curlPath, host } from './host'
import { b64urlEncode } from '../vendor/deps.js'

// `$.http.fetch` with what later builds added. 2.1.335 brought `timeoutMs` and
// `redirect`; before it a request has no time limit of its own and redirects
// are followed (up to five). 2.1.335 also lets a plugin send `{ base64 }`
// bodies (2.1.323 to 2.1.332 keep them for the engine's own requests); before
// it bytes (an encrypted push) go through curl, which ships with Windows 10
// and later, macOS and most Linux.

class Timeout extends Error {}

/** Request options as 2.1.335 declares them, so callers compile against any build's declarations. */
export type CompatHttpInit = Omit<HttpInit, 'body'> & {
  body?: string | { base64: string }
  timeoutMs?: number
  redirect?: 'follow' | 'manual'
}

/** Fetch on every build: the options a build lacks are left out, and a time limit is kept here instead. */
export async function fetchCompat($: EngineInterface, url: string, init: CompatHttpInit = {}): Promise<HttpResponse> {
  const known = await features($)
  if (known.httpOptions) return $.http.fetch(url, init as HttpInit)
  const { timeoutMs, redirect: _redirect, ...rest } = init
  const body = rest.body
  const request = typeof body === 'object' && body && 'base64' in body && !known.binaryBody
    ? postBytes($, url, rest.method ?? 'POST', rest.headers ?? {}, body.base64)
    : $.http.fetch(url, rest as HttpInit)
  if (!timeoutMs) return request
  return Promise.race([request, $.clock.sleep(timeoutMs).then(() => { throw new Timeout('request timed out') })])
}

/** Sends bytes with curl; the headers go on stdin, so no token shows in a process list. */
async function postBytes($: EngineInterface, url: string, method: string, headers: Record<string, string>, base64: string): Promise<HttpResponse> {
  const { temp, separator, isWindows } = await host($)
  const name = temp + separator + 'afar-body-' + b64urlEncode(crypto.getRandomValues(new Uint8Array(12)))
  await $.fs.write(name + '.txt', base64)
  try {
    if (!(await writeFromBase64Files($, [name + '.txt'], name))) throw new Error('could not stage the body')
    const lines = Object.entries(headers).map(([key, value]) => key + ': ' + value).join('\n')
    const result = await $.process.run([await curlPath($), '-sS', '-X', method, '-H', '@-', '--data-binary', '@' + name,
      '-o', isWindows ? 'NUL' : '/dev/null', '-D', '-', '-w', '\n%{http_code}', '--max-time', '30', url],
    { stdin: lines + '\n', timeoutMs: 40_000 })
    return parsed(result.stdout)
  } finally {
    await removeFile($, name + '.txt')
    await removeFile($, name)
  }
}

/** curl's `-D -` headers then the status line `-w` adds. */
function parsed(stdout: string): HttpResponse {
  const lines = stdout.trimEnd().split(/\r?\n/)
  const status = Number(lines.pop())
  const headers: Record<string, string> = {}
  for (const line of lines) {
    const colon = line.indexOf(':')
    if (colon > 0) headers[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 1).trim()
  }
  if (!Number.isInteger(status) || status < 100) throw new Error('no response')
  return { status, ok: status >= 200 && status < 300, headers, text: '' } as HttpResponse
}

