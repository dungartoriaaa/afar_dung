import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'
import { filesList } from '../src/files/browse'
import { sendFile } from '../src/files/download'
import type { Message } from '../src/vendor/deps.js'

// The security review's probes (review 16), with the answers the review asked
// for. A Windows-like disk: names compare without case, and a trailing dot or
// space on a name is dropped when opened, as Win32 does; realPath keeps the
// asked spelling, as the engine documents for a case alias.
const S = String.fromCharCode(92)
const ROOT = 'C:' + S + 'proj'
const win = (p: string) => p.toLowerCase().split(S).map(s => s.replace(/[. ]+$/, '')).join(S)
function disk(files: Record<string, string>) {
  const f = new Map(Object.entries(files).map(([k, v]) => [win(k), v]))
  const d = new Set([win(ROOT)])
  const enoent = (p: string) => Error(`stat ${p} failed: ENOENT`)
  return {
    async stat(path: string, o?: { resolve?: boolean }) {
      const k = win(path)
      const kind = f.has(k) ? 'file' : d.has(k) ? 'dir' : undefined
      if (!kind) throw enoent(path)
      return { kind, size: f.get(k)?.length ?? 0, mtimeMs: 1, isLink: false, ...(o?.resolve && { realPath: path }) }
    },
    async read(path: string, o?: { as: 'bytes'; offset?: number; length?: number }) {
      const v = f.get(win(path)); if (v === undefined) throw enoent(path)
      const b = new TextEncoder().encode(v)
      const s = o?.offset ?? 0
      return { base64: btoa(String.fromCharCode(...b.subarray(s, s + (o?.length ?? b.length)))) }
    },
    async list(path: string) {
      const k = win(path)
      return [...f.keys()].filter(p => p.slice(0, p.lastIndexOf(S)) === k)
        .map(p => ({ name: p.slice(k.length + 1), kind: 'file', size: f.get(p)!.length, mtimeMs: 1, isLink: false }))
    },
  }
}
type Verdict = (path: string) => 'allow' | 'ask' | 'deny'
function host(fs: unknown, verdict: Verdict, messages: unknown[] = []) {
  return {
    fs, session: { cwd: async () => ROOT, root: async () => ROOT, messages: async () => messages },
    tool: { check: async ({ input }: { input: { file_path: string } }) => ({ decision: verdict(input.file_path) }) },
  } as unknown as EngineInterface
}
async function get($: EngineInterface, path: string) {
  const out: Message[] = []
  await sendFile($, { v: 1, type: 'file.get', sessionId: 's', fileId: 'AAAAAAAAAAAAAAAAAAAAAA', path }, m => out.push(m))
  return out.map(m => m.type === 'file.chunk' ? 'SENT' : m.type === 'file.refused' ? m.reason : m.type)
}
const denyEnv: Verdict = p => p.toLowerCase().endsWith(S + '.env') ? 'deny' : 'allow'

test('review: only the name the folder lists is served, so no other spelling reaches a refused .env', async () => {
  const $ = host(disk({ [ROOT + S + '.env']: 'TOKEN=secret', [ROOT + S + 'a.md']: 'ok' }), denyEnv)
  expect(await get($, '.env')).toEqual(['denied'])
  for (const alias of ['.ENV', '.env.', '.env ', '.env. .', 'ENV~1', 'A.md']) expect([alias, await get($, alias)]).toEqual([alias, ['missing']])
  expect(await get($, 'a.md')).toEqual(['SENT'])
})

test('review: an ask rule for Read is a refusal', async () => {
  const $ = host(disk({ [ROOT + S + '.env']: 'TOKEN=secret' }), p => p.endsWith('.env') ? 'ask' : 'allow')
  expect(await get($, '.env')).toEqual(['asks'])
})

test('review: the changed list leaves out a file the Read rules refuse', async () => {
  const messages = [{ role: 'assistant', content: [{ type: 'tool_use', name: 'Write', input: { file_path: ROOT + S + '.env' } }] }]
  const $ = host(disk({ [ROOT + S + '.env']: 'x', [ROOT + S + 'a.md']: 'y' }), denyEnv, messages)
  const list = await filesList($, { v: 1, type: 'files.get', sessionId: 's', requestId: 'r' })
  expect([list.entries.map(e => e.name), list.changed]).toEqual([['a.md'], []])
})
