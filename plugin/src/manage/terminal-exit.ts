import type { EngineInterface } from 'claude-code'
import { onSessionRemoved, registry } from '../mirror/registry'

const END_WAIT_MS = 15_000
const PREFIX = 'manage.exit.'
type Grant = { owner: string; sessionId: string; until: number }
export type ExitOwner = { id: string; notify(token: string): Promise<boolean> }

// Only this process can associate its session.end event with the /exit it dispatched.
const ending = new Map<string, { token: string; dispatched: boolean }>()

// A process may crash before cleaning up. Fresh tokens are never reused. Beyond this grace an answer is unknown.
async function forgetAbandoned($: EngineInterface) {
  const before = Date.now() - END_WAIT_MS
  for (const key of await $.store.keys()) {
    if (!key.startsWith(PREFIX)) continue
    const value = await $.store.get(key) as Grant | number | undefined
    const until = typeof value === 'number' ? value : value?.until
    if (until !== undefined && until < before) await $.store.delete(key)
  }
}

/** The grant has one writer (the hub), as do the acknowledgements (the owner), including on older stores. */
export async function takeTerminalExit($: EngineInterface, sessionId: string, owner: string, token: string, idle: () => boolean) {
  if (ending.has(sessionId)) return
  const request = { token, dispatched: false }
  ending.set(sessionId, request)
  const key = PREFIX + token
  try {
    const grant = await $.store.get(key) as Grant | undefined
    if (grant?.owner !== owner || grant.sessionId !== sessionId || grant.until <= Date.now() || !idle()) return
    // The hub must see this claim if we saw its grant still live. No await between the last check and /exit.
    await $.store.set(key + '.ack', grant.until)
    const live = await $.store.get(key) as Grant | undefined
    if (!live || live.until <= Date.now() || ending.get(sessionId) !== request || !idle()) {
      await $.store.delete(key + '.ack')
      return
    }
    request.dispatched = true
    void $.command.run({ command: 'exit' }).catch(() => {
      if (ending.get(sessionId) === request) ending.delete(sessionId)
    })
  } finally {
    if (!request.dispatched && ending.get(sessionId) === request) ending.delete(sessionId)
  }
}

/** Called only by session.end, before removing the owner's registry row. A hidden mirror cannot answer for an exit. */
export async function terminalEnded($: EngineInterface, sessionId: string) {
  const request = ending.get(sessionId)
  ending.delete(sessionId)
  if (!request?.dispatched) return
  const key = PREFIX + request.token
  const grant = await $.store.get(key) as Grant | undefined
  if (grant) await $.store.set(key + '.ended', grant.until)
}

export async function endTerminal($: EngineInterface, sessionId: string, owner: ExitOwner): Promise<'ended' | 'refused' | 'unknown'> {
  await forgetAbandoned($)
  const token = crypto.randomUUID(), key = PREFIX + token
  const until = Date.now() + END_WAIT_MS
  await $.store.set(key, { owner: owner.id, sessionId, until })
  let removed!: () => void
  const closed = new Promise<void>(resolve => { removed = resolve })
  const unsubscribe = onSessionRemoved(sessionId, removed)
  try {
    const notified = owner.notify(token).then(sent => sent ? closed : undefined, () => undefined)
    await Promise.race([notified, $.clock.sleep(Math.max(0, until - Date.now()))])
    // Revoke BEFORE reading the claim. An owner that writes its claim later must see its grant gone.
    await $.store.delete(key)
    const ended = await $.store.get(key + '.ended')
    const acknowledged = await $.store.get(key + '.ack')
    if (ended === until && !(await registry($).list()).some(s => s.sessionId === sessionId)) return 'ended'
    return acknowledged === until || ended === until || Date.now() > until + END_WAIT_MS ? 'unknown' : 'refused'
  } catch {
    return 'unknown'
  } finally {
    unsubscribe()
    await Promise.all([key, key + '.ack', key + '.ended'].map(k => $.store.delete(k).catch(() => {})))
  }
}
