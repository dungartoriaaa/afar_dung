import type { Message } from '../vendor/deps.js'
import { cursorOf } from './older'

/** Put the saved deliveries in their gap between shared native rows. A normalized mid-turn reminder
 * may already represent one of them under a generated id. Match once per occurrence in this gap. */
function fillGap(gap: Message[], saved: Message[], atEnd: boolean): Message[] {
  const prompts = saved.filter(m => m.type === 'turn.start')
  if (!prompts.length) return gap
  const matched = new Set<number>()
  const restored = new Map<string, string>()
  for (const prompt of prompts) {
    let index = gap.findIndex((m, i) => !matched.has(i) && m.type === 'turn.start' && m.turnId === prompt.turnId)
    if (index < 0) index = gap.findIndex((m, i) => !matched.has(i) && m.type === 'turn.start' && m.text === prompt.text &&
      (m.turnId.endsWith(':said') || prompts.some(p => p.turnId === m.turnId)))
    if (index < 0) continue
    matched.add(index)
    restored.set((gap[index] as typeof prompt).turnId, prompt.turnId)
  }
  // Native rows beyond a trailing file delivery came later (the file may still be catching up).
  // A leading gap ends at its right anchor. Keep any photos with the preceding native row.
  let at = matched.size ? Math.min(...matched) : atEnd ? 0 : gap.length
  while (at < gap.length && gap[at]!.type === 'media.ref') at++
  const extra: Message[] = []
  for (const [i, row] of gap.entries()) {
    if (row.type !== 'media.ref') continue
    const rowId = restored.get(row.rowId)
    if (!rowId) continue
    matched.add(i)
    if (!saved.some(m => m.type === 'media.ref' && m.rowId === rowId && m.mediaId === row.mediaId)) extra.push({ ...row, rowId })
  }
  return [...gap.slice(0, at).filter((_, i) => !matched.has(i)), ...saved, ...extra,
    ...gap.slice(at).filter((_, i) => !matched.has(at + i))]
}

/** Add only the file's queued rows and their photos; native-only rows and tool details stay intact. */
export function withSavedDeliveries(native: Message[], saved: Message[], ids: Set<string>): Message[] {
  if (!ids.size) return native
  const positions = new Map(native.flatMap((m, i) => {
    const id = cursorOf(m)
    return id ? [[id, i] as const] : []
  }))
  const out: Message[] = []
  let start = 0
  let pending: Message[] = []
  for (const row of saved) {
    if ((row.type === 'turn.start' && ids.has(row.turnId)) || (row.type === 'media.ref' && ids.has(row.rowId))) {
      pending.push(row)
      continue
    }
    const id = cursorOf(row)
    const anchor = id ? positions.get(id) : undefined
    if (anchor === undefined || anchor < start) continue
    out.push(...fillGap(native.slice(start, anchor), pending, false), native[anchor]!)
    start = anchor + 1
    pending = []
  }
  return start ? [...out, ...fillGap(native.slice(start), pending, true)] : native
}
