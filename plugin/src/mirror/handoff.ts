import type { EngineInterface } from 'claude-code'
import type { Identity } from '../contracts/identity'
import { registry } from './registry'
import type { Message } from '../vendor/deps.js'
import { versionedStore } from '../compat/store'

const ACTIONS = ['prompt.send', 'prompt.now', 'prompt.cancel', 'turn.stop', 'history.get', 'decision.answer',
  'commands.get', 'command.run', 'config.get', 'config.set', 'step.get', 'media.get', 'files.get', 'file.get', 'agent.get',
  'session.seen', 'session.change', 'background.get', 'background.stop'] as const
/** What a phone asks of one session; the session's own process answers it. */
export type Action = Extract<Message, { type: (typeof ACTIONS)[number] }>
export function isAction(message: Message): message is Action {
  return (ACTIONS as readonly string[]).includes(message.type)
}

/**
 * How often a session looks at its own mailbox while a phone has Afar open:
 * what the session reading the phones handed it waits at most this long, not
 * for the next tick and the tick's other reads. One store read when empty.
 */
export const MAIL_WATCH_MS = 250

type Entry = { owner: string; deviceId: string; pairing: string; until: number; message: Action; exitToken?: string }
const prefix = 'mirror.mail.'
const encoder = new TextEncoder()

/** Retire T10's frame keys on upgrade without reading their contents. */
export async function retirePeerFrames($: EngineInterface) {
  for (const key of await versionedStore($).keys()) {
    if (key === 'mirror.local.secret' || /^mirror\.local\.ticket\.[A-Za-z0-9_-]{22}$/.test(key)) {
      await versionedStore($).delete(key)
    }
  }
}

export function mailbox($: EngineInterface, identity: Identity) {
  const book = registry($)
  const paired = async (entry: Entry) => (await identity.devices()).some(d =>
    d.deviceId === entry.deviceId && d.ticketId === entry.pairing)
  const read = (key: string) => versionedStore($).get(key, { isVersioned: true })

  // Read authorization before the destructive edit. A failed lookup leaves
  // the entry intact. A conflicting append/claim repeats all checks.
  async function take(key: string, matches: (entry: Entry) => boolean, checkOwner: boolean) {
    for (;;) {
      const held = await read(key)
      const entries = (held.value ?? []) as Entry[]
      const index = entries.findIndex(matches)
      const entry = entries[index]
      if (!entry) return
      // Both lookups at once: on a busy session each engine call waits for its main thread.
      const [trusted, members] = await Promise.all([paired(entry), checkOwner ? book.read() : undefined])
      const ours = !members || members.some(m => m.summary.sessionId === entry.message.sessionId && m.owner === entry.owner)
      const rest = entries.filter((_, i) => i !== index)
      const changed = rest.length
        ? (await versionedStore($).set(key, rest, { ifVersion: held.version })).isSet
        : (await versionedStore($).delete(key, { ifVersion: held.version })).isDeleted
      if (changed) return { entry, trusted, ours }
    }
  }

  return {
    async append(owner: string, deviceId: string, pairing: string, message: Action, exitToken?: string) {
      const key = prefix + message.sessionId
      for (;;) {
        const held = await read(key)
        const entries = (held.value ?? []) as Entry[]
        const entry = { owner, deviceId, pairing, until: Date.now() + 60_000, message, ...(exitToken && { exitToken }) }
        if (entries.length >= 32 || encoder.encode(JSON.stringify(entry)).length > 65536) return false
        if ((await versionedStore($).set(key, [...entries, entry], { ifVersion: held.version })).isSet) return true
      }
    },
    /**
     * Whether mail for `owner` waits in the session's mailbox: one store read,
     * no claim, so a session can look often and claim only when there is some.
     */
    async waiting(sessionId: string, owner: string) {
      const entries = (await read(prefix + sessionId)).value as Entry[] | undefined
      return !!entries?.some(e => e.owner === owner && e.until > Date.now())
    },
    claim(sessionId: string, owner: string, decisionsOnly = false) {
      return take(prefix + sessionId, e => e.owner === owner && e.until > Date.now() &&
        (!decisionsOnly || e.message.type === 'decision.answer'), true)
    },
    async expire(report: (entry: Entry) => Promise<void>) {
      for (const key of await versionedStore($).keys()) {
        if (!key.startsWith(prefix)) continue
        for (;;) {
          const claimed = await take(key, e => e.until <= Date.now(), false)
          if (!claimed) break
          if (claimed.trusted) await report(claimed.entry)
        }
      }
    },
  }
}
