// One row of a thread as both sides are compared: a category, the key that
// must match (normalized text, or a step's id and status), and when it happened.

export type Item = {
  /** What the row is: `prompt:computer`, `prompt:phone`, `text`, `thinking`, `step`, `agent`, `interrupted`, ... */
  cat: string
  key: string
  /** For a report: the kind of row Claude Code shows (`mid-turn message`, `hook output`, ...); defaults to `cat`. */
  label?: string
  /** Epoch ms the row appeared (on the computer: its transcript time). */
  at?: number
}

const MAX = 240
/** Text as compared: whitespace runs as one space, the first MAX characters. */
export function norm(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > MAX ? flat.slice(0, MAX) : flat
}
