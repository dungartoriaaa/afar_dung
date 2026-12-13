// The lines Afar showed on this computer in this session (transcript notes,
// relay setup steps, what the dashboard did), the last LOG_LINES of them, for
// the dashboard's Log. Module state: a reload starts it empty. Every line is
// cleaned first, so it never keeps a link's path, a token or a code.

export const LOG_LINES = 200
const MOST_CHARS = 500

export type LogLine = { at: number; text: string }

/** `text` with no link past its origin, no long token and no 6-digit code. */
export function withoutSecrets(text: string): string {
  return text
    .replace(/\bhttps?:\/\/[^\s"'<>)]+/gi, found => {
      // A sentence's own stop after a link is not part of it.
      const stop = /[.,;:!?]+$/.exec(found)?.[0] ?? ''
      try {
        const url = new URL(found.slice(0, found.length - stop.length))
        return (url.pathname.length > 1 || url.search || url.hash ? url.origin + '/…' : url.origin) + stop
      } catch {
        return '[link]' + stop
      }
    })
    .replace(/[A-Za-z0-9_-]{24,}/g, '[hidden]')
    .replace(/(?<![\d.:])\d{6}(?![\d.:])/g, '[code]')
}

export function createLog(now: () => number = Date.now) {
  const lines: LogLine[] = []
  return {
    add(text: string) {
      const clean = withoutSecrets(text).trim().slice(0, MOST_CHARS)
      // A step said again while it waits (a sign-in looked at every few seconds) is one line.
      if (!clean || lines[lines.length - 1]?.text === clean) return
      lines.push({ at: now(), text: clean })
      if (lines.length > LOG_LINES) lines.splice(0, lines.length - LOG_LINES)
    },
    read: (): readonly LogLine[] => lines.slice(),
  }
}
export type AfarLog = ReturnType<typeof createLog>

/** This session's lines, fed where Afar writes its notes and `$.ui.log` lines. */
export const afarLines = createLog()
