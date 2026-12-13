import type { EngineInterface } from 'claude-code'

// A host of one Claude Code build for the computer's notes (mirror/notices.ts):
// the notices the mod appends and the lines it logs, kept apart. A test file
// holds one build, since the mod reads its engine's version once per process.

/** What a live terminal drew of a mod's notices: 2.1.335 draws them, 2.1.339 keeps them undrawn. Both draw a logged line. */
const DRAWS_NOTICES = { '2.1.335': true, '2.1.339': false } as const

export function noticeHost(version: keyof typeof DRAWS_NOTICES) {
  const values = new Map<string, unknown>()
  /** Notices appended, as their rows' text and type. */
  const rows: string[] = []
  const types: string[] = []
  /** Lines given to `$.ui.log`, which the engine puts after "afar: ". */
  const logged: string[] = []
  const $ = {
    store: {
      get: async (key: string) => values.get(key),
      set: async (key: string, value: unknown) => { values.set(key, value) },
    },
    session: {
      version: async () => ({ version }),
      append: async (input: { message: { type: string; content: { text: string }[] } }) => {
        types.push(input.message.type)
        rows.push(input.message.content[0]!.text)
        return {}
      },
    },
    ui: { log: (text: string) => { logged.push(text) } },
  } as unknown as EngineInterface
  /** What the person sees in the terminal: the notices where it draws them, and every logged line, named. */
  const drawn = () => [...(DRAWS_NOTICES[version] ? rows : []), ...logged.map(text => 'afar: ' + text)]
  return { $, rows, types, logged, drawn }
}
