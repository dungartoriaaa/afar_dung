// Lines two threads up row by row (a longest common subsequence on category
// and key) and names each difference: a row one side lacks, one only the
// phone shows, a row whose text or outcome differs, one out of order.
import type { Item } from './items'

export type Difference = { kind: 'missing' | 'extra' | 'differs' | 'order'; label: string; expected?: Item; phone?: Item }

const same = (a: Item, b: Item) => a.cat === b.cat && a.key === b.key

/** Matched index pairs of the longest common subsequence (Hunt-Szymanski would be faster; threads here are short). */
function lcs(a: Item[], b: Item[]): [number, number][] {
  const n = a.length, m = b.length
  const width = m + 1
  const table = new Uint32Array((n + 1) * width)
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i * width + j] = same(a[i]!, b[j]!) ? table[(i + 1) * width + j + 1]! + 1
        : Math.max(table[(i + 1) * width + j]!, table[i * width + j + 1]!)
    }
  }
  const pairs: [number, number][] = []
  for (let i = 0, j = 0; i < n && j < m;) {
    if (same(a[i]!, b[j]!)) { pairs.push([i, j]); i++; j++ }
    else if (table[(i + 1) * width + j]! >= table[i * width + j + 1]!) i++
    else j++
  }
  return pairs
}

/**
 * The differences between what Claude Code shows (`expected`) and the phone.
 * `isSuffix`: the phone shows only the newest part (a history page): expected
 * rows before its first match are outside it, not missing.
 */
export function compare(expected: Item[], phone: Item[], isSuffix = false): Difference[] {
  const pairs = lcs(expected, phone)
  const start = isSuffix && pairs.length ? pairs[0]![0] : 0
  const matchedA = new Set(pairs.map(p => p[0]))
  const matchedB = new Set(pairs.map(p => p[1]))
  const missing = expected.flatMap((item, i) => (i >= start && !matchedA.has(i) ? [item] : []))
  const extra = phone.filter((_, j) => !matchedB.has(j))
  const differences: Difference[] = []
  // A row both have, unmatched on both sides: out of order if its key matches, else its text or outcome differs.
  for (const item of missing) {
    const twin = extra.findIndex(other => same(other, item))
    if (twin >= 0) { differences.push({ kind: 'order', label: item.label ?? item.cat, expected: item, phone: extra[twin] }); extra.splice(twin, 1); continue }
    const near = extra.findIndex(other => other.cat === item.cat && (item.cat !== 'step' && item.cat !== 'agent' ? true
      : other.key.split(':')[0] === item.key.split(':')[0]))
    if (near >= 0) { differences.push({ kind: 'differs', label: item.label ?? item.cat, expected: item, phone: extra[near] }); extra.splice(near, 1); continue }
    differences.push({ kind: 'missing', label: item.label ?? item.cat, expected: item })
  }
  for (const item of extra) differences.push({ kind: 'extra', label: item.cat, phone: item })
  return differences
}
