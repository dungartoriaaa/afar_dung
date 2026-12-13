import { forgetIndexes } from '../src/launch/transcript-index'
import { DEFAULT, fakeComputer, HOME, NOW, transcript } from './accounts-fakes'

// Two conversations for the activity tests (conversations-activity*.test.ts): Claude Code writes rows into a
// transcript when it restarts a session, which moves the file's time with nothing said.

export const SHOP = HOME + '/code/shop'
export const GARDEN = HOME + '/code/garden'
export const MIN = 60_000
export const A = '11111111-1111-4111-8111-111111111111'
export const B = '22222222-2222-4222-8222-222222222222'
export const file = (cwd: string, sessionId: string) => `${DEFAULT}/projects/${cwd.replace(/[^a-zA-Z0-9]/g, '-')}/${sessionId}.jsonl`
const iso = (minutes: number) => new Date(NOW - minutes * MIN).toISOString()
export const asked = (cwd: string, text: string, minutes: number) => ({ type: 'user', cwd, entrypoint: 'cli', timestamp: iso(minutes),
  message: { role: 'user', content: [{ type: 'text', text }] } })
export const answered = (cwd: string, minutes: number) => ({ type: 'assistant', cwd, entrypoint: 'cli', timestamp: iso(minutes),
  message: { role: 'assistant', content: [{ type: 'text', text: 'Done.' }] } })
/** What a restart writes: no prompt and no answer. */
export const restarted = (minutes: number) => transcript({ type: 'last-prompt', lastPrompt: 'Fix the cart' }, { type: 'cost-state', timestamp: iso(minutes) },
  { type: 'user', isMeta: true, timestamp: iso(minutes), message: { role: 'user', content: 'caveat' } })

/** SHOP's conversation A answered two hours ago and restarted a minute ago; GARDEN's B answered half an hour ago. */
export function computer(version = '2.1.335') {
  forgetIndexes()
  const pc = fakeComputer({
    version,
    files: {
      [HOME + '/.claude.json']: JSON.stringify({ projects: { [SHOP]: { hasTrustDialogAccepted: true }, [GARDEN]: { hasTrustDialogAccepted: true } } }),
      [file(SHOP, A)]: transcript(asked(SHOP, 'Fix the cart', 121), answered(SHOP, 120)) + restarted(1),
      [file(GARDEN, B)]: transcript(asked(GARDEN, 'Plant the beds', 31), answered(GARDEN, 30)),
    },
    times: { [file(SHOP, A)]: NOW - MIN, [file(GARDEN, B)]: NOW - 30 * MIN },
  })
  pc.folders.add(GARDEN)
  return pc
}
