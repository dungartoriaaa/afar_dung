// The phone: the app's own thread reducer (web/src/remote/live-state.ts) fed
// the computer's messages, and its rows read back as compared items.
import './env'
import { LiveState } from '../../../web/src/remote/live-state'
import type { ThreadItem } from '../../../web/src/model/types'
import type { Message } from '../../src/vendor/deps.js'
import { norm, type Item } from './items'

export function phoneFor(sessionId: string, at: number) {
  const state = new LiveState(undefined, () => {})
  state.apply({ v: 1, type: 'session.update', session: { sessionId, title: 'replay', status: 'idle' } } as Message, at)
  return {
    state,
    apply: (message: Message, when: number) => state.apply(message as never, when),
    rows: (): ThreadItem[] => state.thread(sessionId)[0](),
  }
}

const NOTES: Record<string, string> = { interrupted: 'interrupted', compacted: 'compacted', command: 'command', output: 'output',
  message: 'message', notice: 'notice', agent: 'agent-end' }

/** The phone's rows as compared items, in the order it shows them. */
export function phoneItems(rows: readonly ThreadItem[]): Item[] {
  return rows.flatMap((row): Item[] => {
    switch (row.kind) {
      case 'user': {
        const own: Item = row.isCommand ? { cat: 'command', key: norm(row.text), at: row.at }
          : { cat: 'prompt:' + row.from, key: norm(row.text), at: row.at }
        const images = (row.images ?? []).map((_, i) => ({ cat: 'image', key: norm(row.text).slice(0, 40) + '#' + i, at: row.at }))
        return [own, ...images]
      }
      case 'claude': return row.markdown.trim() ? [{ cat: 'text', key: norm(row.markdown), at: row.at }] : []
      case 'thinking': return row.text.trim() ? [{ cat: 'thinking', key: norm(row.text), at: row.at }] : []
      case 'step': {
        const status = row.status === 'running' ? 'running' : row.status
        return [{ cat: row.tool === 'Agent' || row.tool === 'Task' ? 'agent' : 'step', key: row.id + ':' + status, at: row.at }]
      }
      case 'note': {
        const cat = NOTES[row.note] ?? row.note
        return [{ cat, key: cat === 'command' || cat === 'output' ? norm(row.text) : '', at: row.at }]
      }
      case 'notice': return [{ cat: 'notice', key: '', at: row.at }]
      default: return []
    }
  })
}
