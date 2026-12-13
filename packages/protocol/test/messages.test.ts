import { describe, expect, it } from 'vitest';
import { AfarError, parseMessage, type Message } from '../src/index.js';

const session = { sessionId: 's', title: 'Build', status: 'running', surface: 'cli', folder: 'project', lastReply: 'All tests pass.',
  changes: { files: 2, added: 42, removed: 7 }, limitStop: { kind: 'five_hour', resetsAt: 1_800_000_000_000 },
  waitsForTurn: true, account: 'personal', email: 'dev@example.com', chrome: { profile: 'Work', isConnected: false }, alsoVisible: true, hasFiles: true, agents: 2,
  background: 1, compacting: true, rev: 1_800_000_000_042, activeAt: 1_800_000_000_000, seenAt: 1_799_999_000_000 };
const scope = { sessionId: session.sessionId };
const decision = { ...scope, decisionId: 'd' };

// The mapped type makes a missing variant or incorrectly typed fixture a typecheck failure.
const messages: { [T in Message['type']]: Extract<Message, { type: T }> } = {
  'session.list': { v: 1, type: 'session.list', sessions: [session], canArchive: true, update: { running: '0.1.0', latest: '0.1.1' },
    voice: { isOn: false, download: 911_000_000 } },
  'session.update': { v: 1, type: 'session.update', session },
  'turn.start': { v: 1, type: 'turn.start', ...scope, turnId: 't', text: '/review src', from: 'phone', isCommand: true, rev: 1_800_000_000_040 },
  'turn.note': { v: 1, type: 'turn.note', ...scope, rowId: 'n', kind: 'agent', text: 'Review the cart', from: 'Release notes',
    detail: '12 tool uses · 3m 0s', status: 'done', agentId: 'a1', rev: 1_800_000_000_041 },
  'turn.delta': { v: 1, type: 'turn.delta', ...scope, rowId: 'r', text: 'abc', kind: 'thinking', rev: 1_800_000_000_042 },
  'step.update': { v: 1, type: 'step.update', ...scope, stepId: 'r', status: 'done', text: 'Built',
    tool: 'Edit', detail: '3 passed', change: { file: 'src/cart.ts', added: 3, removed: 2 },
    edits: [{ stepId: 'sub', file: 'src/a.ts', added: 1, removed: 0 }], agentId: 'a1',
    sent: { caption: 'The mock-up', files: [{ path: '/home/me/scratch/shot.png', name: 'shot.png', size: 2048 }] }, rev: 1_800_000_000_043 },
  'tasks.update': { v: 1, type: 'tasks.update', ...scope, tasks: [{ taskId: 't', text: 'Build', status: 'done' }] },
  'agents.update': { v: 1, type: 'agents.update', ...scope, agents: [
    { agentId: 'a1', stepId: 'toolu_1', description: 'Review the cart', status: 'running', startedAt: 1_800_000_000_000, uses: 4,
      subagentType: 'Explore', line: 'Read src/cart.ts', isBackground: true },
    { agentId: 'a2', stepId: 'toolu_2', description: 'Fix rounding', status: 'done', startedAt: 1_800_000_000_000, uses: 12,
      endedAt: 1_800_000_180_000, totals: '12 tool uses · 3m 0s' }],
    background: [{ taskId: 'b1', label: 'Run the test suite', kind: 'command', status: 'running', startedAt: 1_800_000_000_000 },
      { taskId: 'b2', label: 'Watch the build log', kind: 'monitor', status: 'done', startedAt: 1_800_000_000_000, endedAt: 1_800_000_060_000 }] },
  'agent.get': { v: 1, type: 'agent.get', ...scope, agentId: 'a1', since: 3, isFull: true },
  'background.get': { v: 1, type: 'background.get', ...scope, taskId: 'b1' },
  'background.output': { v: 1, type: 'background.output', ...scope, taskId: 'b1', text: 'PASS cart.test.ts', isCut: true, reason: 'no-file' },
  'background.stop': { v: 1, type: 'background.stop', ...scope, taskId: 'b1' },
  'background.stopped': { v: 1, type: 'background.stopped', ...scope, taskId: 'b1', result: 'refused', reason: 'Denied by a rule' },
  'agent.detail': { v: 1, type: 'agent.detail', ...scope, agentId: 'a1', rev: 7, status: 'done',
    steps: [{ stepId: 's1', status: 'done', text: 'Read src/cart.ts', tool: 'Read', seq: 1 },
      { stepId: 's4', status: 'done', text: 'Run the cart tests', tool: 'Bash', seq: 4, command: 'npm test -- cart' },
      { stepId: 's2', status: 'done', text: 'Edited src/cart.ts', tool: 'Edit', detail: '+1 −1', change: { file: 'src/cart.ts', added: 1, removed: 1 } },
      { stepId: 's3', status: 'running', text: 'Explore: Look', tool: 'Agent', agentId: 'a3' }],
    description: 'Review the cart', subagentType: 'Explore', model: 'claude-sonnet', prompt: 'Review it.', text: 'Looking',
    report: 'All good.', totals: '3 tool uses', startedAt: 1_800_000_000_000, endedAt: 1_800_000_060_000, cut: ['report'],
    blocks: [{ blockId: 't:0:0', kind: 'thinking', text: 'Start with the cart.', seq: 0, isCut: true },
      { blockId: 'm:1', kind: 'message', text: 'Check the coupons too.', seq: 2, at: 1_800_000_030_000, from: 'main' },
      { blockId: 't:1:1', kind: 'text', text: 'The cart rounds twice.', seq: 3 }] },
  'media.chunk': { v: 1, type: 'media.chunk', ...scope, mediaId: 'm', index: 0, total: 1, data: 'AQI' },
  'media.ref': { v: 1, type: 'media.ref', ...scope, rowId: 'toolu_1', mediaId: 'img-1', mediaType: 'image/png', size: 2048,
    width: 640, height: 480 },
  'media.get': { v: 1, type: 'media.get', ...scope, mediaId: 'img-1' },
  'media.refused': { v: 1, type: 'media.refused', ...scope, mediaId: 'img-1', reason: 'too-large' },
  'decision.request': { v: 1, type: 'decision.request', ...decision, kind: 'command', text: 'npm test', askedAt: 1_800_000_000_000,
    choices: [{ choiceId: 'once', label: 'Yes' }, { choiceId: 'no', label: 'No', asksForText: true }],
    tool: 'Bash', detail: 'project',
    diff: { file: 'src/cart.ts', added: 1, removed: 1, isNew: false, truncated: false, lines: [
      { kind: 'ctx', text: 'let total = 0', line: 4 }, { kind: 'del', text: 'total += round(x)', line: 5 },
      { kind: 'add', text: 'total += x', line: 5 }, { kind: 'gap', text: '' }] },
    questions: [{ header: 'Database', question: 'Which database?', multiSelect: false,
      options: [{ label: 'Postgres', description: 'Relational' }, { label: 'SQLite' }] }], isComputerOnly: false },
  'decision.resolved': { v: 1, type: 'decision.resolved', ...decision, answeredBy: 'host' },
  'usage.update': { v: 1, type: 'usage.update', ...scope, inputTokens: 8, outputTokens: 1, resetsAt: 1000 },
  'prompt.send': { v: 1, type: 'prompt.send', ...scope, promptId: 'p', text: 'Build', mediaIds: ['m'],
    files: [{ fileId: 'f', name: 'brief.pdf', size: 1200 }] },
  'files.get': { v: 1, type: 'files.get', ...scope, requestId: 'r', path: 'docs', query: 'brief', showHidden: true },
  'files.list': { v: 1, type: 'files.list', ...scope, requestId: 'r', path: 'docs', query: 'brief', changed: ['docs/a.md'],
    truncated: true, reason: 'denied', isHome: true, entries: [
      { name: 'a.md', path: 'docs/a.md', kind: 'file', size: 12, mtimeMs: 1_800_000_000_000, isChanged: true },
      { name: '.git', path: '.git', kind: 'folder', isHidden: true }] },
  'file.get': { v: 1, type: 'file.get', ...scope, fileId: 'f', path: 'docs/a.md' },
  'file.chunk': { v: 1, type: 'file.chunk', ...scope, fileId: 'f', index: 0, total: 1, data: '' },
  'file.refused': { v: 1, type: 'file.refused', ...scope, fileId: 'f', reason: 'denied' },
  'prompt.queued': { v: 1, type: 'prompt.queued', ...scope, promptId: 'p', position: 0, reason: 'dialog' },
  'prompt.failed': { v: 1, type: 'prompt.failed', ...scope, promptId: 'p', reason: 'session-gone' },
  'history.start': { v: 1, type: 'history.start', ...scope, hasMore: true, rev: 1_800_000_000_040, before: 'u-41', olderFrom: 'u-12' },
  'decision.answer': { v: 1, type: 'decision.answer', ...decision, choiceIds: ['answer'], text: '',
    answers: [{ labels: ['Postgres'] }, { labels: [], text: 'Keep both' }] },
  'turn.stop': { v: 1, type: 'turn.stop', ...scope, turnId: 't' },
  'prompt.now': { v: 1, type: 'prompt.now', ...scope, promptId: 'p' },
  'prompt.cancel': { v: 1, type: 'prompt.cancel', ...scope, promptId: 'p' },
  'history.get': { v: 1, type: 'history.get', ...scope, afterRowId: 'last', last: 150, reason: 'resync', before: 'u-12' },
  'session.seen': { v: 1, type: 'session.seen', ...scope, seenAt: 1_800_000_000_000 },
  'step.get': { v: 1, type: 'step.get', ...scope, stepId: 'toolu_1', agentId: 'a1' },
  'step.detail': { v: 1, type: 'step.detail', ...scope, stepId: 'toolu_1', text: '12 passed', truncated: false,
    diff: { file: 'a.ts', added: 1, removed: 0, lines: [{ kind: 'add', text: 'x', line: 1 }] } },
  'commands.get': { v: 1, type: 'commands.get', ...scope },
  'command.run': { v: 1, type: 'command.run', ...scope, name: 'compact', args: 'keep the plan', promptId: 'p-1' },
  'config.get': { v: 1, type: 'config.get', ...scope },
  'commands.list': { v: 1, type: 'commands.list', ...scope,
    commands: [{ name: 'compact', description: 'Free up context', source: 'builtin' }] },
  'config.state': { v: 1, type: 'config.state', ...scope,
    rows: [{ key: 'model', label: 'Model', kind: 'choice', value: 'opus', options: ['opus', 'sonnet', 'opus[1m]'],
        choices: [{ value: 'opus', model: 'claude-opus-5-5' }, { value: 'sonnet' }, { value: 'opus[1m]', group: 'more' }] },
      { key: 'permissionMode', label: 'Permission mode', kind: 'choice', value: 'default', options: ['default', 'plan'],
        choices: [{ value: 'default' }, { value: 'acceptEdits', disabled: 'computer' }, { value: 'plan' },
          { value: 'auto', confirm: 'computer' }, { value: 'bypassPermissions', disabled: 'start' }], pending: 'auto' }],
    usage: { contextTokens: 84_000, contextWindow: 200_000, contextPercent: 42,
      limits: [{ kind: 'five_hour', percentUsed: 23, resetsAt: 1_800_000_000_000 }, { kind: 'seven_day', percentUsed: 7 }] },
    canHide: true },
  'config.set': { v: 1, type: 'config.set', ...scope, key: 'fast', value: false },
  'device.revoked': { v: 1, type: 'device.revoked', deviceId: 'phone' },
  'devices.get': { v: 1, type: 'devices.get' },
  'devices.list': { v: 1, type: 'devices.list', devices: [
    { deviceId: 'phone', label: 'iPhone · Safari', addedAt: 1_800_000_000_000, lastSeen: 1_800_000_100_000 },
    { deviceId: 'tablet', label: 'Pixel · Chrome', addedAt: 1_700_000_000_000, byLink: true }] },
  'device.revoke': { v: 1, type: 'device.revoke', deviceId: 'tablet' },
  'ping': { v: 1, type: 'ping' },
  'rtc.offer': { v: 1, type: 'rtc.offer', linkId: 'l1', sdp: 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\n' },
  'rtc.answer': { v: 1, type: 'rtc.answer', linkId: 'l1', sdp: 'v=0\r\na=fingerprint:sha-256 AB:CD\r\n' },
  'rtc.ice': { v: 1, type: 'rtc.ice', linkId: 'l1', candidates: ['candidate:1 1 udp 2122260223 192.0.2.4 54321 typ host'] },
  'rtc.bye': { v: 1, type: 'rtc.bye', linkId: 'l1', reason: 'unavailable' },
  'push.key': { v: 1, type: 'push.key', publicKey: 'BAEC' },
  'plan.usage': { v: 1, type: 'plan.usage', limits: [{ kind: 'five_hour', percentUsed: 62, resetsAt: 1_800_000_000_000 }] },
  'push.subscribe': { v: 1, type: 'push.subscribe', endpoint: 'https://push.example/abc', p256dh: 'BAEC', auth: 'AQI',
    kinds: ['decision', 'done'] },
  'push.unsubscribe': { v: 1, type: 'push.unsubscribe' },
  'relay.load': { v: 1, type: 'relay.load', level: 'busy', shared: true },
  'relay.move': { v: 1, type: 'relay.move', relay: 'https://relay.example.dev', deviceToken: 'AQIDBA' },
  'relay.restart': { v: 1, type: 'relay.restart' },
  'afar.update': { v: 1, type: 'afar.update', requestId: 'u1' },
  'afar.updating': { v: 1, type: 'afar.updating', requestId: 'u1', step: 'failed', reason: 'no-claude', version: '0.1.1' },
  'voice.on': { v: 1, type: 'voice.on', requestId: 'v1' },
  'voice.step': { v: 1, type: 'voice.step', requestId: 'v1', step: 'getting', received: 120_000_000, total: 911_000_000, reason: 'offline' },
  'voice.send': { v: 1, type: 'voice.send', requestId: 'v2', files: [{ fileId: 'f1', size: 640_044 }, { fileId: 'f2', size: 320_044 }] },
  'voice.text': { v: 1, type: 'voice.text', requestId: 'v2', text: '', reason: 'busy' },
  'relay.path': { v: 1, type: 'relay.path', relay: 'https://relay.corp.example:8443', deviceToken: 'AQIDBA' },
  'relay.path.drop': { v: 1, type: 'relay.path.drop', relay: 'https://relay.corp.example:8443' },
  'push.note': { v: 1, type: 'push.note', ...scope, kind: 'decision', title: 'Fix cart rounding', text: 'npm test' },
  'projects.get': { v: 1, type: 'projects.get' },
  'projects.list': { v: 1, type: 'projects.list',
    projects: [{ path: '/home/me/code/shop', folder: '~/code/shop', name: 'shop', usedAt: 1_800_000_000_000, isTrusted: true, sessions: 12 }],
    parents: [{ path: '/home/me/code', folder: '~/code', name: 'code', isTrusted: false }],
    home: { path: '/home/me', folder: '~', name: 'me', canOpen: true },
    settings: [{ key: 'permissionMode', label: 'Permission mode', kind: 'choice', value: 'default', options: ['default', 'plan'],
      environment: 'terminal', choices: [{ value: 'default' }, { value: 'plan' }, { value: 'bypassPermissions', disabled: 'consent' }] },
    { key: 'permissionMode', label: 'Permission mode', kind: 'choice', value: 'default', options: ['auto', 'default'], environment: 'desktop',
      choices: [{ value: 'auto', recommended: true }, { value: 'default' }] }] },
  'conversations.get': { v: 1, type: 'conversations.get', paths: ['/home/me/code/shop', '/home/me/code/site'], query: 'cart', before: 1_800_000_000_000,
    beforeId: '5f0c0c8e-0d0a-4f43-9c1e-6a0d9e1b2c3d', limit: 50 },
  'conversations.list': { v: 1, type: 'conversations.list', conversations: [
    { sessionId: '5f0c0c8e-0d0a-4f43-9c1e-6a0d9e1b2c3d', title: 'Fix cart rounding', folder: '~/code/shop', usedAt: 1_800_000_000_000,
      path: '/home/me/code/shop', isTrusted: true, isOpen: true },
    { sessionId: '6f0c0c8e-0d0a-4f43-9c1e-6a0d9e1b2c3d', title: '', folder: '~/code/garden', usedAt: 1_700_000_000_000,
      isActive: true, isDesktop: true }],
    hasMore: true, paths: ['/home/me/code/shop'], query: 'cart', before: 1_800_000_000_001, beforeId: '4f0c0c8e-0d0a-4f43-9c1e-6a0d9e1b2c3d' },
  'folders.get': { v: 1, type: 'folders.get', requestId: 'f', path: '/home/me/code' },
  'folders.list': { v: 1, type: 'folders.list', requestId: 'f', path: '/home/me/code', folder: '~/code',
    folders: [{ name: 'shop', path: '/home/me/code/shop' }], parent: '/home/me', isTrusted: false, canOpen: true,
    places: [{ path: '/home/me', folder: '~', name: 'me', isTrusted: false }], truncated: false, reason: 'unreadable' },
  'session.new': { v: 1, type: 'session.new', requestId: 'r', path: '/home/me/code', name: 'garden', trust: true,
    prompt: 'Add a README', account: 'personal', environment: 'terminal', model: 'opus', effort: 'high', permissionMode: 'plan' },
  'session.resume': { v: 1, type: 'session.resume', requestId: 'r', sessionId: '5f0c0c8e-0d0a-4f43-9c1e-6a0d9e1b2c3d', trust: true,
    prompt: 'Run the tests again', anyway: true },
  'session.opened': { v: 1, type: 'session.opened', requestId: 'r', sessionId: '5f0c0c8e-0d0a-4f43-9c1e-6a0d9e1b2c3d', hasPrompt: true },
  'session.refused': { v: 1, type: 'session.refused', requestId: 'r', reason: 'exists' },
  'accounts.get': { v: 1, type: 'accounts.get' },
  'accounts.list': { v: 1, type: 'accounts.list', accounts: [
    { accountId: 'default', label: 'Default', email: 'dev@example.com', organization: 'Example Studio', isOrganization: true,
      isDefault: true },
    { accountId: 'personal', label: 'Personal', isPreferred: true }], canStart: true,
    environments: [{ id: 'desktop', canStart: true, isDefault: true }, { id: 'terminal', canStart: false, reason: 'no-cli' }] },
  'session.handoff': { v: 1, type: 'session.handoff', requestId: 'h', sessionId: session.sessionId, accountId: 'personal',
    mode: 'move', restart: true, confirmed: true },
  'session.continued': { v: 1, type: 'session.continued', requestId: 'h', sessionId: 's2', accountId: 'personal', isRestarted: true },
  'session.change': { v: 1, type: 'session.change', sessionId: session.sessionId, requestId: 'c', action: 'rename', title: 'Fix login' },
  'session.changed': { v: 1, type: 'session.changed', sessionId: session.sessionId, action: 'delete', result: 'refused',
    requestId: 'c', reason: 'running', title: 'Fix login' },
  'archived.get': { v: 1, type: 'archived.get', requestId: 'a' },
  'archived.list': { v: 1, type: 'archived.list', requestId: 'a', sessions: [
    { sessionId: 'local_22222222-2222-4222-8222-222222222222', title: 'Fix login', path: '/home/me/code', activeAt: 1 },
    { sessionId: 'local_33333333-3333-4333-8333-333333333333', title: '' }], reason: 'failed' },
};

describe('parseMessage', () => {
  it.each(Object.values(messages))('parses $type and ignores extension fields', message => {
    expect(parseMessage({ ...message, addedLater: true })).toEqual({ ok: true, message });
  });
  it('carries the transcript ids restored by a Desktop change', () => {
    const change = { v: 1, type: 'session.changed', sessionId: 'desktop-id', action: 'unarchive', result: 'done', restoredIds: ['transcript-id'] }
    expect(parseMessage(change)).toEqual({ ok: true, message: change })
  })

  it('takes a relay.path that names another address of the same relay instead of a token', () => {
    const alias = { v: 1, type: 'relay.path', relay: 'https://pc-two.tailnet.ts.net', sameAs: 'https://pc.tailnet.ts.net' };
    expect(parseMessage(alias)).toEqual({ ok: true, message: alias });
    expect(parseMessage({ ...alias, sameAs: 'http://8.8.8.8' })).toMatchObject({ ok: false });
  });
  it('takes a relay.move to plain http only on a private network', () => {
    for (const relay of ['http://10.0.0.5:8080', 'http://relay.corp', 'http://[fd00::5]:8080', 'http://127.0.0.1:8787']) {
      expect(parseMessage({ ...messages['relay.move'], relay })).toEqual({ ok: true, message: { ...messages['relay.move'], relay } });
    }
  });
  it('reads a prompt row and a note without their optional fields', () => {
    const start = { v: 1, type: 'turn.start', ...scope, turnId: 't', text: 'Build it', from: 'phone' };
    expect(parseMessage(start)).toEqual({ ok: true, message: start });
    const note = { v: 1, type: 'turn.note', ...scope, rowId: 'n', kind: 'interrupted', text: '' };
    expect(parseMessage(note)).toEqual({ ok: true, message: note });
  });
  it('reads a question the phone only shows, and one from an older computer, which never marks it', () => {
    const question = { v: 1, type: 'decision.request', ...decision, kind: 'question', text: 'Move?', choices: [],
      questions: [{ header: 'Relay', question: 'Move?', multiSelect: false, options: [{ label: 'No' }, { label: 'Yes, move' }] }] };
    expect(parseMessage({ ...question, isComputerOnly: true })).toEqual({ ok: true, message: { ...question, isComputerOnly: true } });
    expect(parseMessage(question)).toEqual({ ok: true, message: question });
  });
  it('preserves question previews and optional answer notes in both directions', () => {
    const request = { v: 1, type: 'decision.request', ...decision, kind: 'question', text: 'Layout?', choices: [],
      questions: [{ header: 'Layout', question: 'Layout?', multiSelect: false, acceptsNotes: true,
        options: [{ label: 'Grid', preview: '[] []\n[] []' }] }] };
    const reply = { v: 1, type: 'decision.answer', ...decision, choiceIds: ['answer'], answers: [{ labels: ['Grid'], notes: 'Two columns' }] };
    for (const message of [request, reply]) expect(parseMessage(message)).toEqual({ ok: true, message });
  });
  it('reads an Agent row, a step ask and an agent ask from an older side, which carry none of the agent fields', () => {
    for (const message of [
      { v: 1, type: 'step.update', ...scope, stepId: 'r', status: 'running', text: 'Explore: Look' },
      { v: 1, type: 'step.get', ...scope, stepId: 'toolu_1' },
      { v: 1, type: 'agent.get', ...scope, agentId: 'a1' },
      { v: 1, type: 'agent.detail', ...scope, agentId: 'a1', rev: 0, status: 'unknown', steps: [] },
    ]) expect(parseMessage(message)).toEqual({ ok: true, message });
  });
  it('reads a stop from an older phone, which names no turn', () => {
    expect(parseMessage({ v: 1, type: 'turn.stop', ...scope })).toEqual({ ok: true, message: { v: 1, type: 'turn.stop', ...scope } });
  });
  it('reads a settings row from an older computer, which sends options alone, and ignores what a later one adds to a choice', () => {
    const row = { key: 'permissionMode', label: 'Permission mode', kind: 'choice', value: 'plan', options: ['plan'] };
    const state = { v: 1, type: 'config.state', ...scope } as const;
    expect(parseMessage({ ...state, rows: [row] })).toEqual({ ok: true, message: { ...state, rows: [row] } });
    expect(parseMessage({ ...state, rows: [{ ...row, choices: [{ value: 'plan', hint: 'later' }] }] }))
      .toEqual({ ok: true, message: { ...state, rows: [{ ...row, choices: [{ value: 'plan' }] }] } });
  });
  it('reads the first v1 conversation and session asks, which carry none of the later fields', () => {
    for (const message of [
      { v: 1, type: 'conversations.get' },
      { v: 1, type: 'conversations.list', conversations: [{ sessionId: 's', title: 'x', folder: '~', usedAt: 1 }] },
      { v: 1, type: 'session.new', requestId: 'r', path: '/home/me/code' },
      { v: 1, type: 'session.resume', requestId: 'r', sessionId: 's' },
      { v: 1, type: 'accounts.list', accounts: [{ accountId: 'default', label: 'Default' }] },
    ]) expect(parseMessage(message)).toEqual({ ok: true, message });
  });
  it('ignores nested extension fields', () => {
    const msg = messages['session.list'];
    expect(parseMessage({ ...msg, sessions: [{ ...session, extra: true }] })).toEqual({ ok: true, message: msg });
  });
  it('keeps photos and files on a new session request and ignores fields added by a newer phone', () => {
    const file = { fileId: 'brief', name: 'brief.pdf', size: 123 };
    const request = { ...messages['session.new'], mediaIds: ['photo'], files: [file] };
    expect(parseMessage({ ...request, files: [{ ...file, contentType: 'application/pdf' }] }))
      .toEqual({ ok: true, message: request });
  });
  it.each([
    [null, 'malformed'], [[], 'malformed'], [{}, 'malformed'], [{ v: 1 }, 'malformed'],
    [{ v: 2, type: 'ping' }, 'version'], [{ v: 2, type: 'future' }, 'version'],
    [{ v: 1, type: 'future' }, 'unknown-type'], [{ v: 1, type: '__proto__' }, 'unknown-type'],
    [{ v: 1, type: 'constructor' }, 'unknown-type'], [{ v: 1, type: 'decision.answer' }, 'malformed'],
    [{ ...messages['session.list'], sessions: [{}] }, 'malformed'],
    [{ ...messages['media.chunk'], index: 1 }, 'malformed'],
    [{ ...messages['media.chunk'], data: '=+' }, 'malformed'],
    [{ ...messages['file.chunk'], index: 1 }, 'malformed'],
    [{ ...messages['file.chunk'], data: '=+' }, 'malformed'],
    [{ ...messages['file.chunk'], fileId: '' }, 'malformed'],
    [{ ...messages['file.get'], path: '' }, 'malformed'],
    [{ ...messages['file.refused'], reason: '' }, 'malformed'],
    [{ ...messages['files.get'], showHidden: 'yes' }, 'malformed'],
    [{ ...messages['files.get'], requestId: '' }, 'malformed'],
    [{ ...messages['files.list'], entries: [{ name: '', path: 'a', kind: 'file' }] }, 'malformed'],
    [{ ...messages['files.list'], entries: [{ name: 'a', path: 'a', kind: 'file', size: -1 }] }, 'malformed'],
    [{ ...messages['files.list'], changed: [''] }, 'malformed'],
    [{ ...messages['files.list'], isHome: 'yes' }, 'malformed'],
    [{ ...messages['prompt.send'], files: [{ fileId: 'f', name: 'a.pdf' }] }, 'malformed'],
    [{ ...messages['prompt.send'], files: [{ fileId: 'f', name: '', size: 1 }] }, 'malformed'],
    [{ ...messages['session.update'], session: { ...session, hasFiles: 1 } }, 'malformed'],
    [{ ...messages['session.update'], session: { ...session, compacting: 'yes' } }, 'malformed'],
    [{ ...messages['usage.update'], inputTokens: -1 }, 'malformed'],
    [{ ...messages['media.ref'], width: 640.5 }, 'malformed'],
    [{ ...messages['media.ref'], size: -1 }, 'malformed'],
    [{ ...messages['media.ref'], rowId: '' }, 'malformed'],
    [{ ...messages['media.get'], mediaId: '' }, 'malformed'],
    [{ ...messages['media.refused'], reason: 3 }, 'malformed'],
    [{ ...messages['turn.stop'], turnId: '' }, 'malformed'],
    [{ ...messages['session.update'], session: { ...session, activeAt: -1 } }, 'malformed'],
    [{ ...messages['session.update'], session: { ...session, seenAt: '1' } }, 'malformed'],
    [{ ...messages['session.seen'], seenAt: 1.5 }, 'malformed'],
    [{ ...messages['turn.start'], isCommand: 'yes' }, 'malformed'],
    [{ ...messages['turn.note'], kind: '' }, 'malformed'],
    [{ ...messages['turn.note'], from: 3 }, 'malformed'],
    [{ ...messages['turn.note'], agentId: '' }, 'malformed'],
    [{ ...messages['step.update'], agentId: '' }, 'malformed'],
    [{ ...messages['step.update'], sent: { files: [{ path: '', name: 'a.png' }] } }, 'malformed'],
    [{ ...messages['step.update'], sent: { files: [{ path: '/a.png', name: 'a.png', size: -1 }] } }, 'malformed'],
    [{ ...messages['step.update'], sent: { caption: 'x' } }, 'malformed'],
    [{ ...messages['session.update'], session: { ...session, agents: -1 } }, 'malformed'],
    [{ ...messages['agents.update'], agents: [{ agentId: 'a', stepId: 's', description: 'x', status: 'running', startedAt: 1 }] }, 'malformed'],
    [{ ...messages['session.update'], session: { ...session, background: 1.5 } }, 'malformed'],
    [{ ...messages['agents.update'], background: [{ taskId: '', label: 'x', kind: 'command', status: 'running', startedAt: 1 }] }, 'malformed'],
    [{ ...messages['agents.update'], background: [{ taskId: 'b', label: 'x', kind: 'command', status: 'running' }] }, 'malformed'],
    [{ ...messages['agent.get'], agentId: '' }, 'malformed'],
    [{ ...messages['agent.detail'], rev: -1 }, 'malformed'],
    [{ ...messages['agent.detail'], steps: [{ stepId: 's', status: 'done' }] }, 'malformed'],
    [{ ...messages['agent.detail'], cut: [''] }, 'malformed'],
    [{ ...messages['agent.detail'], blocks: [{ blockId: 'b', kind: 'text', text: 'x' }] }, 'malformed'],
    [{ ...messages['agent.detail'], blocks: [{ blockId: 'b', kind: 'message', text: 'x', seq: 1, from: '' }] }, 'malformed'],
    [{ ...messages['agent.detail'], steps: [{ stepId: 's', status: 'done', text: 'x', seq: -1 }] }, 'malformed'],
    [{ ...messages['decision.answer'], choiceIds: [null] }, 'malformed'],
    [{ ...messages['config.set'], value: Infinity }, 'malformed'],
    [{ ...messages['config.state'], rows: [{ key: 'm', label: 'M', kind: 'choice', value: 'a', choices: [{ value: '' }] }] }, 'malformed'],
    [{ ...messages['config.state'], rows: [{ key: 'm', label: 'M', kind: 'choice', value: 'a', choices: [{ value: 'b', disabled: true }] }] },
      'malformed'],
    [{ ...messages['config.state'], rows: [{ key: 'm', label: 'M', kind: 'choice', value: 'a', choices: [{ value: 'b', model: '' }] }] },
      'malformed'],
    [{ ...messages['config.state'], rows: [{ key: 'm', label: 'M', kind: 'choice', value: 'a', choices: [{ value: 'b', confirm: 1 }] }] },
      'malformed'],
    [{ ...messages['config.state'], rows: [{ key: 'm', label: 'M', kind: 'choice', value: 'a', pending: '' }] }, 'malformed'],
    [{ ...messages['push.subscribe'], endpoint: 'http://push.example/abc' }, 'malformed'],
    [{ ...messages['push.subscribe'], auth: '=' }, 'malformed'],
    [{ ...messages['decision.request'], choices: [{ choiceId: 'no', label: 'No', asksForText: 'yes' }] }, 'malformed'],
    [{ ...messages['decision.request'], isComputerOnly: 'yes' }, 'malformed'],
    [{ ...messages['folders.list'], folders: [{ name: '', path: '/x' }] }, 'malformed'],
    [{ ...messages['folders.get'], path: '' }, 'malformed'],
    [{ ...messages['rtc.offer'], sdp: 'hello' }, 'malformed'],
    [{ ...messages['rtc.answer'], sdp: 'v=0' + 'a'.repeat(33 * 1024) }, 'malformed'],
    [{ ...messages['rtc.offer'], linkId: '' }, 'malformed'],
    [{ ...messages['rtc.ice'], candidates: [] }, 'malformed'],
    [{ ...messages['rtc.ice'], candidates: ['a=candidate:1'] }, 'malformed'],
    [{ ...messages['rtc.ice'], candidates: ['candidate:1\r\na=evil'] }, 'malformed'],
    [{ ...messages['rtc.bye'], reason: '' }, 'malformed'],
    [{ ...messages['session.list'], sessions: [{ ...session, account: '' }] }, 'malformed'],
    [{ ...messages['session.update'], session: { ...session, chrome: { profile: 'Work' } } }, 'malformed'],
    [{ ...messages['session.update'], session: { ...session, chrome: { profile: '', isConnected: true } } }, 'malformed'],
    [{ ...messages['session.update'], session: { ...session, alsoVisible: 'yes' } }, 'malformed'],
    [{ ...messages['accounts.list'], accounts: [{ accountId: 'x', label: 'X', isOrganization: 'yes' }] }, 'malformed'],
    [{ ...messages['accounts.list'], accounts: [{ label: 'X' }] }, 'malformed'],
    [{ ...messages['session.handoff'], restart: undefined }, 'malformed'],
    [{ ...messages['session.handoff'], accountId: '' }, 'malformed'],
    [{ ...messages['session.continued'], sessionId: 7 }, 'malformed'],
    [{ ...messages['session.change'], action: '' }, 'malformed'],
    [{ ...messages['session.change'], requestId: undefined }, 'malformed'],
    [{ ...messages['session.changed'], result: undefined }, 'malformed'],
    [{ ...messages['archived.list'], sessions: [{ title: 'No id' }] }, 'malformed'],
    [{ ...messages['session.list'], canManage: 'yes' }, 'malformed'],
    [{ ...messages['session.list'], canArchive: 1 }, 'malformed'],
    [{ ...messages['session.list'], update: { running: '0.1.0' } }, 'malformed'],
    [{ ...messages['session.list'], update: { running: '0.1.0', latest: '1.0 beta' } }, 'malformed'],
    [{ ...messages['session.list'], voice: {} }, 'malformed'],
    [{ ...messages['session.list'], voice: { isOn: false, download: -1 } }, 'malformed'],
    [{ ...messages['afar.update'], requestId: '' }, 'malformed'],
    [{ ...messages['voice.on'], requestId: undefined }, 'malformed'],
    [{ ...messages['voice.step'], received: 'half' }, 'malformed'],
    [{ ...messages['voice.send'], files: [{ fileId: 'f1' }] }, 'malformed'],
    [{ ...messages['voice.text'], text: 7 }, 'malformed'],
    [{ ...messages['afar.updating'], step: 1 }, 'malformed'],
    [{ ...messages['projects.list'], home: { path: '', folder: '~', name: 'me' } }, 'malformed'],
    [{ ...messages['conversations.list'], conversations: [{ sessionId: 's', title: 'x', folder: '~', usedAt: 1.5 }] }, 'malformed'],
    [{ ...messages['conversations.list'], conversations: [{ sessionId: '', title: 'x', folder: '~', usedAt: 1 }] }, 'malformed'],
    [{ ...messages['conversations.list'], conversations: [{ sessionId: 's', folder: '~', usedAt: 1 }] }, 'malformed'],
    [{ ...messages['session.resume'], sessionId: '' }, 'malformed'],
    [{ ...messages['session.resume'], trust: 'yes' }, 'malformed'],
    [{ ...messages['relay.load'], shared: 'yes' }, 'malformed'],
    [{ ...messages['relay.move'], relay: 'http://relay.example.dev' }, 'malformed'],
    [{ ...messages['relay.move'], relay: 'http://8.8.8.8:8080' }, 'malformed'],
    [{ ...messages['relay.move'], relay: 'http://0x0a000001' }, 'malformed'],
    [{ ...messages['relay.move'], relay: 'http://010.0.0.1' }, 'malformed'],
    [{ ...messages['relay.move'], relay: 'http://10.0.0.5/?x' }, 'malformed'],
    [{ ...messages['relay.move'], relay: 'http://user@10.0.0.5' }, 'malformed'],
    [{ ...messages['relay.move'], relay: 'ws://10.0.0.5' }, 'malformed'],
    [{ ...messages['relay.path'], relay: 'http://8.8.8.8:8080' }, 'malformed'],
    [{ ...messages['relay.path'], deviceToken: 'not a token' }, 'malformed'],
    [{ ...messages['relay.path.drop'], relay: 'ftp://10.0.0.5' }, 'malformed'],
    [{ ...messages['relay.move'], deviceToken: '=' }, 'malformed'],
    [{ ...messages['session.resume'], prompt: 3 }, 'malformed'],
    [{ ...messages['session.new'], prompt: null }, 'malformed'],
    [{ ...messages['session.new'], account: '' }, 'malformed'],
    [{ ...messages['session.new'], environment: '' }, 'malformed'],
    [{ ...messages['accounts.list'], environments: [{ id: 'desktop' }] }, 'malformed'],
    [{ ...messages['accounts.list'], environments: [{ id: 'desktop', canStart: true, reason: '' }] }, 'malformed'],
    [{ ...messages['session.update'], session: { ...session, email: 7 } }, 'malformed'],
    [{ ...messages['session.new'], model: '' }, 'malformed'],
    [{ ...messages['session.new'], permissionMode: 2 }, 'malformed'],
    [{ ...messages['session.new'], mediaIds: ['photo', ''] }, 'malformed'],
    [{ ...messages['session.new'], files: [{ fileId: 'brief', name: 'brief.pdf', size: -1 }] }, 'malformed'],
    [{ ...messages['projects.list'], settings: [{ key: 'model' }] }, 'malformed'],
    [{ ...messages['devices.list'], devices: [{ deviceId: '', label: 'x', addedAt: 1 }] }, 'malformed'],
    [{ ...messages['devices.list'], devices: [{ deviceId: 'p', label: 'x', addedAt: 1, lastSeen: -1 }] }, 'malformed'],
    [{ ...messages['device.revoke'], deviceId: '' }, 'malformed'],
    [{ ...messages['config.state'], canHide: 'yes' }, 'malformed'],
    [{ ...messages['accounts.list'], canStart: 'yes' }, 'malformed'],
    [{ ...messages['conversations.get'], query: 1 }, 'malformed'],
    [{ ...messages['conversations.get'], before: -1 }, 'malformed'],
    [{ ...messages['conversations.get'], limit: 2.5 }, 'malformed'],
    [{ ...messages['conversations.list'], hasMore: 'yes' }, 'malformed'],
    [{ ...messages['conversations.list'], query: false }, 'malformed'],
    [{ ...messages['conversations.get'], beforeId: '' }, 'malformed'],
    // A narrowed ask names at least one folder, each by a path, and no more than one message is worth.
    [{ ...messages['conversations.get'], paths: [] }, 'malformed'],
    [{ ...messages['conversations.get'], paths: [''] }, 'malformed'],
    [{ ...messages['conversations.get'], paths: '/home/me/code/shop' }, 'malformed'],
    [{ ...messages['conversations.get'], paths: Array.from({ length: 65 }, (_, i) => `/p/${i}`) }, 'malformed'],
    [{ ...messages['conversations.list'], paths: [3] }, 'malformed'],
    [{ ...messages['projects.list'], projects: [{ path: '/p', folder: '/p', name: 'p', sessions: -1 }] }, 'malformed'],
    [{ ...messages['conversations.list'], before: 1.5 }, 'malformed'],
    [{ ...messages['conversations.list'], beforeId: 3 }, 'malformed'],
    [{ ...messages['session.resume'], anyway: 'yes' }, 'malformed'],
    [{ ...messages['session.opened'], hasPrompt: 1 }, 'malformed'],
    [{ ...messages['conversations.list'], conversations: [{ sessionId: 's', title: 'x', folder: '~', usedAt: 1, path: '' }] }, 'malformed'],
    [{ ...messages['conversations.list'], conversations: [{ sessionId: 's', title: 'x', folder: '~', usedAt: 1, isOpen: 1 }] }, 'malformed'],
    [{ ...messages['conversations.list'], conversations: [{ sessionId: 's', title: 'x', folder: '~', usedAt: 1, isActive: 'yes' }] },
      'malformed'],
    [{ ...messages['projects.list'], home: { path: '/home/me', folder: '~', name: 'me', canOpen: 1 } }, 'malformed'],
  ])('rejects invalid input with a typed error', (value, code) => {
    const result = parseMessage(value);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBeInstanceOf(AfarError);
      expect(result.error.code).toBe(code);
    }
  });
});
