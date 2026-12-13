import { expect, test } from 'claude-code/testing'

import { bringHere, bringStart, otherSessions, restartHere } from '../src/accounts/actions'
import { continueOn } from '../src/accounts/continue'
import { listProfiles } from '../src/accounts/profiles'
import { accountRoots } from '../src/accounts/roots'
import { bringOver, conversationInfo, findConversation } from '../src/accounts/transcripts'
import { parseMessage } from '../src/vendor/deps.js'
import { DEFAULT, fakeComputer, HOME, NOW, PROFILES, signedIn, transcript } from './accounts-fakes'

const VERSION = '2.1.335'
const SHOP = HOME + '/code/shop'
const PROJECT = '-home-me-code-shop'
const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const C = '33333333-3333-4333-8333-333333333333'
const HOUR = 3_600_000

const rows = (cwd: string, prompt: string, ...more: object[]) => transcript(
  { type: 'user', isMeta: true, cwd, message: { content: '<local-command-caveat>' } },
  { type: 'user', cwd, message: { content: [{ type: 'text', text: prompt }] } },
  { type: 'assistant', cwd, message: { content: [{ type: 'text', text: 'Done.' }] } },
  ...more,
)

/**
 * A computer with the default account signed in to an organization and a
 * personal one added: the default holds A (and its subagent) and B, the
 * personal one holds C. This session runs under the personal account.
 */
async function twoAccounts(env: Record<string, string> = {}, live: string[] = []) {
  const pc = fakeComputer({
    version: VERSION, live,
    env: { CLAUDE_CONFIG_DIR: PROFILES + '/personal', CLAUDE_CODE_PLUGIN_CACHE_DIR: DEFAULT + '/plugins', TMUX: '/tmp/t,1,0', ...env },
    files: {
      [HOME + '/.claude.json']: JSON.stringify({ ...JSON.parse(signedIn('dev@northwind.example', 'Northwind Studio')),
        projects: { [SHOP]: { hasTrustDialogAccepted: true } } }),
      [PROFILES + '/personal/.claude.json']: signedIn('me@example.com', "me@example.com's Organization"),
      [`${DEFAULT}/projects/${PROJECT}/${A}.jsonl`]: rows(SHOP, 'Fix the cart', { type: 'custom-title', customTitle: 'Cart rounding' }),
      [`${DEFAULT}/projects/${PROJECT}/${A}/subagents/agent-1.jsonl`]: rows(SHOP, 'Look for callers'),
      [`${DEFAULT}/projects/${PROJECT}/${B}.jsonl`]: rows(SHOP, 'Write the release notes for 0.4'),
      [`${DEFAULT}/projects/${PROJECT}/empty.jsonl`]: '',
      [`${PROFILES}/personal/projects/${PROJECT}/${C}.jsonl`]: rows(SHOP, 'Personal work'),
    },
    times: { [`${DEFAULT}/projects/${PROJECT}/${A}.jsonl`]: NOW - HOUR, [`${DEFAULT}/projects/${PROJECT}/${B}.jsonl`]: NOW - 2 * HOUR },
  })
  await pc.$.store.set('accounts.profiles', [{ id: 'personal', label: 'Personal', folder: PROFILES + '/personal', addedAt: 1 }])
  const roots = (await accountRoots(pc.$))!
  return { pc, roots, profiles: await listProfiles(pc.$, roots) }
}

test('a conversation is called by the name the person gave it, else Claude Code title, a summary, or its first prompt', () => {
  const cwd = '/srv/app'
  expect(conversationInfo(rows(cwd, 'Fix it', { type: 'ai-title', aiTitle: 'Fixing' }, { type: 'custom-title', customTitle: 'Mine' })))
    .toEqual({ title: 'Mine', cwd })
  expect(conversationInfo(rows(cwd, 'Fix it', { type: 'summary', summary: 'Cart fix' })).title).toBe('Cart fix')
  // A slash command, its output and Claude Code's own notes are not what was asked.
  expect(conversationInfo(transcript(
    { type: 'user', cwd, message: { content: '<command-name>/model</command-name>' } },
    { type: 'user', cwd, message: { content: 'Build the   garden\npage' } },
  ))).toEqual({ title: 'Build the garden page', cwd })
  // A line cut at a range's edge is skipped; a long prompt is shortened.
  expect(conversationInfo('{"type":"us\n' + transcript({ type: 'user', message: { content: 'x'.repeat(100) } })).title.length).toBe(80)
  expect(conversationInfo('')).toEqual({ title: '' })
})

test('the sessions of the other accounts, newest first, with their account and folder', async () => {
  const { pc } = await twoAccounts()
  const listed = await otherSessions(pc.$)
  expect(listed.map(s => [s.sessionId, s.accountId, s.account, s.title, s.folder, s.isOrganization, s.organization])).toEqual([
    [A, 'default', 'Default', 'Cart rounding', '~/code/shop', true, 'Northwind Studio'],
    [B, 'default', 'Default', 'Write the release notes for 0.4', '~/code/shop', true, 'Northwind Studio'],
  ])
  expect(listed[0]!.usedAt).toBe(NOW - HOUR)
})

test('Copy brings every file over checked byte for byte, keeps the original, and never copies twice', async () => {
  const { pc, roots, profiles } = await twoAccounts()
  const found = (await findConversation(pc.$, roots, profiles, A, 'personal'))!
  expect([found.profile.id, found.title, found.cwd]).toEqual(['default', 'Cart rounding', SHOP])
  const here = profiles.find(p => p.isCurrent)!
  expect(await bringOver(pc.$, roots, found, here, 'copy')).toEqual({ outcome: 'copied' })
  const into = `${PROFILES}/personal/projects/${PROJECT}/`
  expect(pc.text(into + A + '.jsonl')).toBe(pc.text(`${DEFAULT}/projects/${PROJECT}/${A}.jsonl`))
  expect(pc.text(into + A + '/subagents/agent-1.jsonl')).toBe(rows(SHOP, 'Look for callers'))
  expect(pc.text(`${DEFAULT}/projects/${PROJECT}/${A}.jsonl`)).toBeDefined()
  expect(await bringOver(pc.$, roots, found, here, 'copy')).toEqual({ reason: 'exists' })
})

test('a copy that does not match is taken back, and nothing else changes', async () => {
  const { pc, roots, profiles } = await twoAccounts()
  pc.garbled.add(`${DEFAULT}/projects/${PROJECT}/${A}.jsonl`)
  const found = (await findConversation(pc.$, roots, profiles, A, 'personal'))!
  expect(await bringOver(pc.$, roots, found, profiles.find(p => p.isCurrent)!, 'move')).toEqual({ reason: 'failed' })
  const into = `${PROFILES}/personal/projects/${PROJECT}/`
  expect([pc.text(into + A + '.jsonl'), pc.text(into + A + '/subagents/agent-1.jsonl')]).toEqual([undefined, undefined])
  expect(pc.text(`${DEFAULT}/projects/${PROJECT}/${A}.jsonl`)).toBeDefined()
})

test('Move keeps a checked backup in Afar data folder and then removes the original, its own folder too', async () => {
  const { pc, roots, profiles } = await twoAccounts()
  const found = (await findConversation(pc.$, roots, profiles, A, 'personal'))!
  const moved = await bringOver(pc.$, roots, found, profiles.find(p => p.isCurrent)!, 'move', NOW)
  const backup = `${PROFILES}/backups/2026-12-08T10-00-00-000Z-${A}`
  expect(moved).toEqual({ outcome: 'moved', backup })
  expect(pc.text(backup + '/' + A + '.jsonl')).toBe(pc.text(`${PROFILES}/personal/projects/${PROJECT}/${A}.jsonl`))
  expect(pc.text(backup + '/' + A + '/subagents/agent-1.jsonl')).toBe(rows(SHOP, 'Look for callers'))
  expect(pc.text(`${DEFAULT}/projects/${PROJECT}/${A}.jsonl`)).toBeUndefined()
  expect(pc.folders.has(`${DEFAULT}/projects/${PROJECT}/${A}`)).toBe(false)
  // The rest of the project stays.
  expect(pc.text(`${DEFAULT}/projects/${PROJECT}/${B}.jsonl`)).toBeDefined()
})

test('a Move whose original cannot be removed says it stayed, and the conversation is whole in both places', async () => {
  const { pc, roots, profiles } = await twoAccounts()
  pc.stuck.add(`${DEFAULT}/projects/${PROJECT}/${B}.jsonl`)
  const found = (await findConversation(pc.$, roots, profiles, B, 'personal'))!
  const kept = await bringOver(pc.$, roots, found, profiles.find(p => p.isCurrent)!, 'move', NOW)
  expect('outcome' in kept && kept.outcome).toBe('kept')
  expect(pc.text(`${DEFAULT}/projects/${PROJECT}/${B}.jsonl`)).toBe(pc.text(`${PROFILES}/personal/projects/${PROJECT}/${B}.jsonl`))
})

test('the Accounts tab asks before taking a conversation out of an organization, then offers to restart it here', async () => {
  const { pc } = await twoAccounts()
  const [session] = await otherSessions(pc.$)
  expect(await bringHere(pc.$, session!, 'move', false)).toEqual({ step: 'confirm', session, mode: 'move' })
  expect(pc.touched.some(t => t.op === 'copy')).toBe(false)
  const offer = await bringHere(pc.$, session!, 'move', true)
  if (offer.step !== 'restart') throw Error('no restart offer: ' + JSON.stringify(offer))
  expect([offer.note.startsWith('Moved to Personal. A backup is in ~/.claude-profiles/backups/'), offer.fork, offer.isError]).toEqual([true, false, false])
  // Moved, and not running anywhere: it resumes under its own id, in its own folder.
  expect(await restartHere(pc.$, offer)).toEqual({ ...offer, note: 'Resumed on Personal in a new terminal.', isOpened: true, isError: false })
  expect(pc.launched()).toMatch(new RegExp(`^cd -- '${SHOP}' .* 'CLAUDE_CONFIG_DIR=${PROFILES}/personal' .* --resume ${A}$`))
  // The folder was trusted in the account it came from, so the resumed session does not stop to ask.
  expect(JSON.parse(pc.text(PROFILES + '/personal/.claude.json')!).projects[SHOP]).toEqual({ hasTrustDialogAccepted: true })
})

test('a phone continues a session on another account: copied, then forked to a new id it can jump to', async () => {
  const { pc } = await twoAccounts({ CLAUDE_CONFIG_DIR: '' }, [B])
  const ask = (more: object) => continueOn(pc.$, { v: 1, type: 'session.handoff', requestId: 'h', sessionId: B, accountId: 'personal',
    mode: 'copy', restart: true, ...more })
  expect(await ask({})).toEqual({ v: 1, type: 'session.refused', requestId: 'h', reason: 'org-unconfirmed' })
  const answer = await ask({ confirmed: true })
  expect(parseMessage(answer)).toEqual({ ok: true, message: answer })
  if (answer.type !== 'session.continued') throw Error(JSON.stringify(answer))
  expect([answer.accountId, answer.isRestarted, answer.sessionId !== B, /^[0-9a-f-]{36}$/.test(answer.sessionId)]).toEqual(['personal', true, true, true])
  expect(pc.launched()).toMatch(new RegExp(`--resume ${B} --fork-session --session-id ${answer.sessionId}$`))
  expect(pc.text(`${DEFAULT}/projects/${PROJECT}/${B}.jsonl`)).toBeDefined()
})

test('a phone hand-off is refused plainly when it cannot be done', async () => {
  const { pc } = await twoAccounts()
  const ask = (more: object) => continueOn(pc.$, { v: 1, type: 'session.handoff', requestId: 'h', sessionId: A, accountId: 'personal',
    mode: 'copy', restart: false, confirmed: true, ...more })
  const reason = async (more: object) => {
    const answer = await ask(more)
    return answer.type === 'session.refused' ? answer.reason : answer.type
  }
  expect(await reason({ mode: 'steal' })).toBe('bad-request')
  expect(await reason({ sessionId: '../../x' })).toBe('bad-request')
  expect(await reason({ accountId: 'nobody' })).toBe('unknown-account')
  expect(await reason({ sessionId: '44444444-4444-4444-8444-444444444444' })).toBe('missing')
  // Without a restart it is only brought over.
  expect(await ask({})).toEqual({ v: 1, type: 'session.continued', requestId: 'h', sessionId: A, accountId: 'personal' })
  expect(await reason({})).toBe('exists')
})

test('a running session is never moved: refused before any file is touched, at the computer and from a phone', async () => {
  const { pc, roots, profiles } = await twoAccounts({}, [A])
  const found = (await findConversation(pc.$, roots, profiles, A, 'personal'))!
  const here = profiles.find(p => p.isCurrent)!
  expect(await bringOver(pc.$, roots, found, here, 'move', NOW)).toEqual({ reason: 'running' })
  const [session] = await otherSessions(pc.$)
  expect(await bringHere(pc.$, session!, 'move', true)).toEqual({ step: 'sessions', isLoading: false,
    note: 'That session is still running. End it first, or copy it instead.', isError: true })
  expect(await continueOn(pc.$, { v: 1, type: 'session.handoff', requestId: 'h', sessionId: A, accountId: 'personal', mode: 'move',
    restart: true, confirmed: true })).toEqual({ v: 1, type: 'session.refused', requestId: 'h', reason: 'running' })
  expect(pc.touched.filter(t => t.op !== 'read')).toEqual([])
  expect(pc.runs).toEqual([])
  // A registry that cannot be read may hide a running session: no Move then either.
  const unread = await twoAccounts()
  Object.assign(unread.pc.$.store, { get: async () => { throw Error('store gone') } })
  expect(await bringOver(unread.pc.$, unread.roots, found, here, 'move', NOW)).toEqual({ reason: 'running' })
  // A copy leaves the running one where it was.
  expect(await bringOver(pc.$, roots, found, here, 'copy')).toEqual({ outcome: 'copied' })
})

test('two Moves at once: one takes the transcript name first and moves it, the other finds it taken and changes nothing', async () => {
  const { pc, roots, profiles } = await twoAccounts()
  const found = (await findConversation(pc.$, roots, profiles, A, 'personal'))!
  const here = profiles.find(p => p.isCurrent)!
  const both = await Promise.all([bringOver(pc.$, roots, found, here, 'move', NOW), bringOver(pc.$, roots, found, here, 'move', NOW)])
  expect(both.map(r => ('outcome' in r ? r.outcome : r.reason)).sort()).toEqual(['exists', 'moved'])
  // The checked copy stands whole beside its backup; the original is gone.
  const into = `${PROFILES}/personal/projects/${PROJECT}/`
  expect(pc.text(into + A + '.jsonl')).toBe(rows(SHOP, 'Fix the cart', { type: 'custom-title', customTitle: 'Cart rounding' }))
  expect(pc.text(into + A + '/subagents/agent-1.jsonl')).toBe(rows(SHOP, 'Look for callers'))
  expect(pc.text(`${DEFAULT}/projects/${PROJECT}/${A}.jsonl`)).toBeUndefined()
  // A later one finds it taken as well, and takes nothing back.
  expect(await bringOver(pc.$, roots, found, here, 'move', NOW)).toEqual({ reason: 'exists' })
  expect(pc.text(into + A + '.jsonl')).toBeDefined()
})

test('a target that already holds part of the conversation keeps it: the run takes back only what it made', async () => {
  const { pc, roots, profiles } = await twoAccounts()
  const into = `${PROFILES}/personal/projects/${PROJECT}/`
  pc.put(into + A + '/subagents/agent-1.jsonl', 'already here')
  const found = (await findConversation(pc.$, roots, profiles, A, 'personal'))!
  expect(await bringOver(pc.$, roots, found, profiles.find(p => p.isCurrent)!, 'move', NOW)).toEqual({ reason: 'exists' })
  expect([pc.text(into + A + '/subagents/agent-1.jsonl'), pc.text(into + A + '.jsonl')]).toEqual(['already here', undefined])
  expect(pc.text(`${DEFAULT}/projects/${PROJECT}/${A}.jsonl`)).toBeDefined()
})

test('a phone hears the conversation moved when the restart after it throws, never that nothing changed', async () => {
  const { pc } = await twoAccounts()
  // The restart looks the folder up (resolving it) only after the move: there it throws.
  const stat = pc.$.fs.stat
  Object.assign(pc.$.fs, {
    stat: (path: string, how?: { resolve?: boolean }) => {
      if (how?.resolve) throw Error('stat failed')
      return (stat as (p: string, h?: object) => Promise<unknown>)(path, how)
    },
  })
  const answer = await continueOn(pc.$, { v: 1, type: 'session.handoff', requestId: 'h', sessionId: A, accountId: 'personal', mode: 'move',
    restart: true, confirmed: true })
  expect(answer).toEqual({ v: 1, type: 'session.continued', requestId: 'h', sessionId: A, accountId: 'personal' })
  expect(pc.text(`${PROFILES}/personal/projects/${PROJECT}/${A}.jsonl`)).toBeDefined()
  expect(pc.text(`${DEFAULT}/projects/${PROJECT}/${A}.jsonl`)).toBeUndefined()
})

test('the Accounts tab takes the work in the press that shows it under way, so a second press starts nothing', () => {
  const session = { sessionId: A, accountId: 'default', account: 'Default', isOrganization: false, title: 'Cart rounding', folder: '~/code/shop',
    usedAt: NOW }
  const picked = { step: 'picked' as const, session }
  const first = bringStart(picked, 'move', false)
  expect(first).toEqual({ view: { step: 'working', text: 'Moving the conversation…' }, work: { session, mode: 'move' } })
  // The second press reads the view the first one wrote.
  expect(bringStart(first!.view, 'move', false)).toBeUndefined()
  // Out of an organization it only asks first; the yes then takes the mode asked.
  const org = { ...session, isOrganization: true, organization: 'Northwind Studio' }
  expect(bringStart({ step: 'picked', session: org }, 'copy', false)).toEqual({ view: { step: 'confirm', session: org, mode: 'copy' } })
  expect(bringStart({ step: 'confirm', session: org, mode: 'copy' }, undefined, true)?.work).toEqual({ session: org, mode: 'copy' })
})
