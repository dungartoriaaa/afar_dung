import type { Message } from '../vendor/deps.js'

export type Diff = NonNullable<Extract<Message, { type: 'decision.request' }>['diff']>
type Line = Diff['lines'][number]
type Op = { kind: 'ctx' | 'del' | 'add'; text: string }

/** Unchanged lines kept around each change, as Claude Code's own diff shows them. */
const CONTEXT = 3
/** What one decision carries to the phone; the person reads the rest on the computer. */
const MAX_LINES = 400
const MAX_CHARS = 48_000
const LINE_CHARS = 400
/** Edit distance beyond which the diff shows the old lines, then the new ones. */
const MAX_EDITS = 800

function lines(text: string): string[] {
  const split = text.split(/\r?\n/)
  if (split.length > 1 && split.at(-1) === '') split.pop()
  return split
}

/**
 * Myers' shortest edit script over lines. Undefined when the two sides differ
 * by more than `limit` lines, so a whole-file rewrite costs no more than this.
 */
function shortestEdit(a: string[], b: string[], limit: number): Op[] | undefined {
  const n = a.length, m = b.length
  const offset = limit + 1
  const v = new Int32Array(2 * limit + 3)
  const trace: Int32Array[] = []
  let found = false
  for (let d = 0; d <= limit && !found; d++) {
    trace.push(v.slice())
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[offset + k - 1]! < v[offset + k + 1]!) ? v[offset + k + 1]! : v[offset + k - 1]! + 1
      let y = x - k
      while (x < n && y < m && a[x] === b[y]) { x++; y++ }
      v[offset + k] = x
      if (x >= n && y >= m) { found = true; break }
    }
  }
  if (!found) return undefined
  const ops: Op[] = []
  let x = n, y = m
  for (let d = trace.length - 1; d >= 0; d--) {
    const before = trace[d]!
    const k = x - y
    const fromK = k === -d || (k !== d && before[offset + k - 1]! < before[offset + k + 1]!) ? k + 1 : k - 1
    const fromX = before[offset + fromK]!
    const fromY = fromX - fromK
    while (x > fromX && y > fromY) ops.push({ kind: 'ctx', text: a[--x]! }), y--
    if (d > 0) ops.push(x === fromX ? { kind: 'add', text: b[--y]! } : { kind: 'del', text: a[--x]! })
  }
  return ops.reverse()
}

function lineOps(a: string[], b: string[]): Op[] {
  return shortestEdit(a, b, MAX_EDITS) ?? [
    ...a.map(text => ({ kind: 'del' as const, text })),
    ...b.map(text => ({ kind: 'add' as const, text })),
  ]
}

function clip(text: string) {
  return text.length > LINE_CHARS ? text.slice(0, LINE_CHARS - 1) + '…' : text
}

/**
 * Hunks with three lines of context, a gap line between them, real line
 * numbers when `numbered` (the new file's for added and kept lines, the old
 * file's for removed ones), cut to what one decision may carry.
 */
function hunks(file: string, ops: Op[], numbered: boolean, firstLine = 1): Diff {
  const changed = ops.map(op => op.kind !== 'ctx')
  const keep = ops.map((_, i) => {
    for (let j = Math.max(0, i - CONTEXT); j <= Math.min(ops.length - 1, i + CONTEXT); j++) if (changed[j]) return true
    return false
  })
  const out: Line[] = []
  let oldNo = firstLine, newNo = firstLine, chars = 0, truncated = false, skipped = false
  for (const [i, op] of ops.entries()) {
    const line = op.kind === 'del' ? oldNo : newNo
    if (op.kind !== 'add') oldNo++
    if (op.kind !== 'del') newNo++
    if (!keep[i]) { skipped = out.length > 0; continue }
    if (truncated) continue
    if (skipped) { out.push({ kind: 'gap', text: '' }); skipped = false }
    const text = clip(op.text)
    if (out.length >= MAX_LINES || chars + text.length > MAX_CHARS) { truncated = true; continue }
    chars += text.length
    out.push({ kind: op.kind, text, ...(numbered && { line }) })
  }
  return {
    file, lines: out, truncated,
    added: ops.filter(op => op.kind === 'add').length,
    removed: ops.filter(op => op.kind === 'del').length,
  }
}

/**
 * A file written whole: every line added when it is new, else the change against what is there. `unknownBefore`: a
 * file is there that could not be compared (too large, unreadable), so its lines read as the new contents, not a new file.
 */
export function writeDiff(file: string, content: string, existing: string | undefined, unknownBefore?: string): Diff {
  if (unknownBefore) return { ...hunks(file, lineOps([], lines(content)), true), unknownBefore }
  if (existing === undefined) return { ...hunks(file, lineOps([], lines(content)), true), isNew: true }
  return hunks(file, lineOps(lines(existing), lines(content)), true)
}

/**
 * An Edit tool call. With the file's text the change shows in place, on whole
 * lines, numbered as in the file. Without it (unreadable, or the text moved)
 * only the two strings are compared.
 */
export function editDiff(file: string, before: string, after: string, replaceAll: boolean, existing?: string): Diff {
  const at = existing === undefined || !before ? -1 : existing.indexOf(before)
  if (at < 0) return hunks(file, lineOps(lines(before), lines(after)), false)
  const updated = replaceAll ? existing!.split(before).join(after)
    : existing!.slice(0, at) + after + existing!.slice(at + before.length)
  return hunks(file, lineOps(lines(existing!), lines(updated)), true)
}

/** A notebook cell's new source, added as it will read. */
export function cellDiff(file: string, source: string): Diff {
  return hunks(file, lineOps([], lines(source)), false)
}

/** One hunk of the engine's unified patch, as an Edit or Write result stores it. */
export type PatchHunk = { oldStart: number; oldLines: number; newStart: number; newLines: number; lines: string[] }

/** Reads `structuredPatch` from a tool's stored record; undefined when it is missing or malformed. */
export function patchOf(value: unknown): PatchHunk[] | undefined {
  if (!Array.isArray(value)) return undefined
  const valid = value.every(h => h && typeof h === 'object' && Number.isSafeInteger(h.oldStart) &&
    Number.isSafeInteger(h.newStart) && Array.isArray(h.lines) && h.lines.every((l: unknown) => typeof l === 'string'))
  return valid ? value as PatchHunk[] : undefined
}

/**
 * The engine's own patch for a finished change, numbered as in the file and
 * cut like any other diff the phone gets. A line starting with a backslash
 * ("No newline at end of file") is left out.
 */
export function patchDiff(file: string, patch: readonly PatchHunk[], isNew = false): Diff {
  const out: Line[] = []
  let chars = 0, truncated = false, added = 0, removed = 0
  for (const [index, hunk] of patch.entries()) {
    if (index > 0 && !truncated) out.push({ kind: 'gap', text: '' })
    let oldNo = hunk.oldStart, newNo = hunk.newStart
    for (const raw of hunk.lines) {
      const sign = raw[0]
      if (sign === '\\') continue
      const kind = sign === '+' ? 'add' : sign === '-' ? 'del' : 'ctx'
      const line = kind === 'del' ? oldNo : newNo
      if (kind !== 'add') oldNo++
      if (kind !== 'del') newNo++
      if (kind === 'add') added++
      if (kind === 'del') removed++
      if (truncated) continue
      const text = clip(raw.slice(1))
      if (out.length >= MAX_LINES || chars + text.length > MAX_CHARS) { truncated = true; continue }
      chars += text.length
      out.push({ kind, text, line })
    }
  }
  return { file, lines: out, truncated, added, removed, ...(isNew && { isNew: true }) }
}

/** Lines added and removed by a patch, without building it. */
export function patchCounts(patch: readonly PatchHunk[]): { added: number; removed: number } {
  let added = 0, removed = 0
  for (const hunk of patch) for (const raw of hunk.lines) {
    if (raw[0] === '+') added++
    else if (raw[0] === '-') removed++
  }
  return { added, removed }
}

/** Lines in a text as a file holds them (a final newline ends the last line). */
export function lineCount(text: string): number {
  return text ? lines(text).length : 0
}
