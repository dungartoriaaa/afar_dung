import type { Answer, Request } from './routes'

// The dashboard's helper: `afar-core dashboard`, a child of this session that
// serves the page on 127.0.0.1 and hands each browser request over on stdout
// (core/README.md, "Dashboard"). The mod answers through the helper's control
// API with its bearer token and keeps it alive with a heartbeat; the helper
// stops on its own when the page closes, after 15 idle minutes, or 20 s after
// the last heartbeat. The page's link is made here and opened in the default
// browser; it never reaches the transcript or Claude.

/** How often the mod beats; the helper stops 20 s after the last one. */
export const BEAT_MS = 5_000
/** How long the helper has to print its ready line. */
export const READY_MS = 10_000

export type Chunk = { stream: string; text: string }
export type Stream = AsyncIterable<Chunk> & { return(value?: never): Promise<unknown> }

export type ChildDeps = {
  spawn(argv: string[]): Stream
  /** POSTs JSON to the helper's control API; the status, or undefined when it did not answer. */
  post(port: number, token: string, path: string, body?: unknown): Promise<number | undefined>
  every(ms: number, fn: () => void): { cancel(): void }
  after(ms: number, fn: () => void): { cancel(): void }
  /** Opens the page's link in the default browser; whether it started. */
  open(url: string): Promise<boolean>
  answer(request: Request): Promise<Answer>
  /** One line for the dashboard's log; never a link or a token. */
  note(text: string): void
}

type Ready = { port: number; token: string; open: string; helperVersion: string }
export type Running = { port: number; helperVersion: string; stop(): Promise<void>; done: Promise<string> }

const STOPPED = 'The dashboard stopped.'
export const STOP_REASONS: Record<string, string> = {
  stop: STOPPED,
  idle: 'The dashboard stopped after 15 idle minutes.',
  closed: 'The dashboard stopped because its page was closed.',
  lease: 'The dashboard stopped because this Claude Code session stopped answering it.',
  unused: 'The dashboard stopped because its link was not opened within a minute.',
  reused: 'The dashboard stopped because its link was used twice; something else on this computer may have read it.',
}

/** Starts the helper and opens its page; undefined when it did not start, with why in `problem`. */
export async function startChild(binary: string, parentPid: string, deps: ChildDeps): Promise<Running | { problem: string }> {
  let stream: Stream
  try {
    stream = deps.spawn([binary, 'dashboard', '--parent-pid', parentPid])
  } catch {
    return { problem: 'Afar could not start its helper for the dashboard.' }
  }
  let resolveReady: (ready: Ready | undefined) => void = () => {}
  const ready = new Promise<Ready | undefined>(resolve => { resolveReady = resolve })
  let resolveDone: (reason: string) => void = () => {}
  const done = new Promise<string>(resolve => { resolveDone = resolve })
  const timer = deps.after(READY_MS, () => resolveReady(undefined))
  let endpoint: Ready | undefined
  let reason = 'stop'
  void (async () => {
    let buffer = ''
    try {
      for await (const chunk of stream) {
        if (chunk.stream !== 'stdout') continue
        buffer += chunk.text
        for (let end = buffer.indexOf('\n'); end >= 0; end = buffer.indexOf('\n')) {
          const line = buffer.slice(0, end)
          buffer = buffer.slice(end + 1)
          let event: Record<string, unknown>
          try { event = JSON.parse(line) } catch { continue }
          if (!endpoint) {
            if (isReady(event)) { endpoint = event; timer.cancel(); resolveReady(event) }
            continue
          }
          if (event.type === 'request') void serve(endpoint, event)
          else if (event.type === 'stopped' && typeof event.reason === 'string') reason = event.reason
        }
      }
    } catch { /* The child ended or could not start. */ }
    timer.cancel()
    resolveReady(undefined)
    resolveDone(reason)
  })()

  async function serve(at: Ready, event: Record<string, unknown>) {
    const request = toRequest(event)
    if (!request) return
    const answered = await deps.answer(request).catch((): Answer => ({ status: 500, body: { error: 'Afar could not do that.' } }))
    await deps.post(at.port, at.token, '/v1/reply', { id: event.id, status: answered.status, body: answered.body }).catch(() => undefined)
  }

  const at = await ready
  if (!at) {
    void stream.return().catch(() => {})
    return { problem: 'Afar could not start its helper for the dashboard.' }
  }
  const beat = deps.every(BEAT_MS, () => void deps.post(at.port, at.token, '/v1/heartbeat').catch(() => undefined))
  void done.then(why => {
    beat.cancel()
    deps.note(STOP_REASONS[why] ?? STOPPED)
  })
  // The one-time token rides in the fragment, which no request and no
  // Referer ever carries; the page trades it itself. Opened by the OS, never printed.
  const isOpened = await deps.open(`http://127.0.0.1:${at.port}/#t=${at.open}`).catch(() => false)
  if (!isOpened) {
    void stream.return().catch(() => {})
    return { problem: 'Afar could not open the dashboard in your default browser.' }
  }
  deps.note('The dashboard started.')
  return {
    port: at.port,
    helperVersion: at.helperVersion,
    done,
    async stop() {
      const status = await deps.post(at.port, at.token, '/v1/shutdown').catch(() => undefined)
      if (status !== 204) void stream.return().catch(() => {})
      await done
    },
  }
}

function isReady(event: Record<string, unknown>): event is Ready & Record<string, unknown> {
  return event.type === 'ready' && event.dashboard === 2 && Number.isSafeInteger(event.port) &&
    typeof event.token === 'string' && typeof event.open === 'string' && /^[\w-]{16,}$/.test(event.open) &&
    typeof event.helperVersion === 'string'
}

function toRequest(event: Record<string, unknown>): Request | undefined {
  if (!Number.isSafeInteger(event.id) || typeof event.op !== 'string') return undefined
  if (event.method !== 'GET' && event.method !== 'POST') return undefined
  return { method: event.method, op: event.op, body: event.body ?? null }
}
