import type { EngineInterface } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import {
  claudeArguments, claudeCommand, openTerminal, POSIX_UNSET, quote, SESSION_VARIABLES, SIGN_IN_VARIABLES,
} from '../src/launch/terminal'

const ID = '0f0e0d0c-0000-4000-8000-000000000001'
const OLD = '0f0e0d0c-0000-4000-8000-000000000002'
type Run = { argv: readonly string[]; env?: Record<string, string> }
/** What a session under another profile drops when this profile's settings set no variables. */
const OTHER_PROFILE = SESSION_VARIABLES.slice(0, -2) + '|' + SIGN_IN_VARIABLES + ')$'

function windows(runs: Run[], files: Record<string, string> = {}) {
  return {
    env: { get: async (name: string) => ({ TEMP: 'C:\\Users\\me\\AppData\\Local\\Temp', USERPROFILE: 'C:\\Users\\me', SystemRoot: 'C:\\Windows' } as Record<string, string>)[name] },
    session: { cwd: async () => 'C:\\Users\\me' },
    fs: { read: async (path: string) => { if (path in files) return files[path]!; throw Error('ENOENT') } },
    process: {
      run: async (argv: readonly string[], init?: { env?: Record<string, string> }) => {
        runs.push({ argv, ...(init?.env && { env: init.env }) })
        if (argv[0]!.endsWith('where.exe')) return { exitCode: 0, stdout: 'C:\\Users\\me\\.local\\bin\\claude.exe\r\n', stderr: '' }
        return { exitCode: 0, stdout: '', stderr: '' }
      },
    },
  } as unknown as EngineInterface
}

test('a conversation resumes under its own id, or forked to the new one where the original may still run', () => {
  expect(claudeArguments(ID)).toEqual(['--session-id', ID])
  expect(claudeArguments(ID, ID)).toEqual(['--resume', ID])
  expect(claudeArguments(ID, OLD)).toEqual(['--resume', OLD, '--fork-session', '--session-id', ID])
})

test('on Windows the profile, the shared plugins folder and the conversation travel as variables', async () => {
  const runs: Run[] = []
  const $ = windows(runs)
  const launch = (options: Parameters<typeof openTerminal>[4]) => openTerminal($, 'D:\\Work\\shop', ID, undefined, options)
  expect(await launch({ resume: OLD, profile: { configDir: 'C:\\Users\\me\\.claude-profiles\\work', pluginDir: 'C:\\Users\\me\\.claude\\plugins' } }))
    .toBe('opened')
  const base = { AFAR_LAUNCH_CLAUDE: 'C:\\Users\\me\\.local\\bin\\claude.exe', AFAR_LAUNCH_FOLDER: 'D:\\Work\\shop', AFAR_LAUNCH_SESSION: ID,
    AFAR_LAUNCH_DROP: OTHER_PROFILE }
  expect(runs.at(-1)!.env).toEqual({ ...base, AFAR_LAUNCH_RESUME: OLD, AFAR_LAUNCH_CONFIG: 'C:\\Users\\me\\.claude-profiles\\work',
    AFAR_LAUNCH_PLUGINS: 'C:\\Users\\me\\.claude\\plugins' })
  const script = runs.at(-1)!.argv[4]!
  expect(script).toContain("'--fork-session'")
  expect(script.includes('claude-profiles')).toBe(false)
  // The default profile is reached by dropping CLAUDE_CONFIG_DIR, never by naming ~/.claude.
  expect(await launch({ profile: { pluginDir: 'C:\\Users\\me\\.claude\\plugins' } })).toBe('opened')
  expect(runs.at(-1)!.env).toEqual({ ...base, AFAR_LAUNCH_DEFAULT: '1', AFAR_LAUNCH_PLUGINS: 'C:\\Users\\me\\.claude\\plugins' })
  // A session id that is not one never reaches a terminal.
  expect(await openTerminal($, 'D:\\Work\\shop', ID, undefined, { resume: "x'; rm -rf ~" })).toBe('failed')
})

test('on macOS the one-use script exports the profile, or unsets it for the default, before it resumes', async () => {
  const written: Record<string, string> = {}
  const $ = {
    env: { get: async (name: string) => ({ TMPDIR: '/tmp/me', HOME: '/Users/me' } as Record<string, string>)[name] },
    session: { cwd: async () => '/Users/me' },
    fs: { read: async () => { throw Error('ENOENT') }, write: async (path: string, text: string) => { written[path] = text } },
    process: {
      run: async (argv: readonly string[]) => {
        if (argv[0] === 'uname') return { exitCode: 0, stdout: 'Darwin\n', stderr: '' }
        if (argv[2] === 'command -v claude') return { exitCode: 0, stdout: '/opt/homebrew/bin/claude\n', stderr: '' }
        return { exitCode: 0, stdout: '', stderr: '' }
      },
    },
  } as unknown as EngineInterface
  expect(await openTerminal($, '/Users/me/code/shop', ID, '/Users/me/.claude-profiles/work',
    { resume: ID, profile: { pluginDir: '/Users/me/.claude/plugins' } })).toBe('opened')
  // Found once per process: the Windows test above may have found it first.
  const claude = (await claudeCommand($))!
  const lines = written['/tmp/me/afar-' + ID + '.command']!.split('\n')
  expect(lines.slice(2)).toEqual([
    "cd -- '/Users/me/code/shop' || exit 1",
    // A new Terminal window starts from the person's shell, which may hold a key of its own: dropped there too.
    'drop=' + quote(OTHER_PROFILE) + '; ' + POSIX_UNSET,
    'unset CLAUDE_CONFIG_DIR',
    "export CLAUDE_CODE_PLUGIN_CACHE_DIR='/Users/me/.claude/plugins'",
    'exec ' + quote(claude) + ' --resume ' + ID,
    '',
  ])
  // Under this session's own profile the person's shell stays as it is.
  expect(await openTerminal($, '/Users/me/code/shop', ID, '/Users/me/.claude-profiles/work',
    { resume: ID, profile: { configDir: '/Users/me/.claude-profiles/work', pluginDir: '/Users/me/.claude/plugins', isCurrent: true } })).toBe('opened')
  expect(written['/tmp/me/afar-' + ID + '.command']!.includes('drop=')).toBe(false)
})

/** Names a session under another profile must not inherit, and names it keeps. */
const SIGN_INS = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'ANTHROPIC_CUSTOM_HEADERS',
  'GITHUB_TOKEN', 'github_token', 'AWS_SECRET_ACCESS_KEY', 'OPENAI_APIKEY', 'DB_PASSWORD']
const KEPT = ['PATH', 'CLAUDE_CONFIG_DIR', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_MAX_OUTPUT_TOKENS', 'KEYCHAIN', 'DISABLE_AUTOUPDATER']

/** Which of `names` the launcher's pattern drops: PowerShell's -match and grep -iE both ignore case. */
const dropped = (pattern: string, names: readonly string[]) => names.filter(name => new RegExp(pattern, 'i').test(name))

test('on Windows a session under another profile leaves this one sign-in and settings variables behind, and its own keeps them', async () => {
  const runs: Run[] = []
  // This profile's settings put a gateway and a proxy in this process.
  const $ = windows(runs, { 'C:\\Users\\me\\.claude\\settings.json': JSON.stringify({ env: { MY_GATEWAY: 'https://gw.example', HTTPS_PROXY: 'x' } }) })
  const work = { configDir: 'C:\\Users\\me\\.claude-profiles\\work', pluginDir: 'C:\\Users\\me\\.claude\\plugins' }
  expect(await openTerminal($, 'D:\\Work\\shop', ID, undefined, { profile: work })).toBe('opened')
  const drop = runs.at(-1)!.env!.AFAR_LAUNCH_DROP!
  expect(drop).toBe(SESSION_VARIABLES.slice(0, -2) + '|MY_GATEWAY|HTTPS_PROXY|' + SIGN_IN_VARIABLES + ')$')
  expect(dropped(drop, [...SIGN_INS, 'MY_GATEWAY', 'HTTPS_PROXY', ...KEPT])).toEqual([...SIGN_INS, 'MY_GATEWAY', 'HTTPS_PROXY'])
  // Restart here: the same profile goes on with this process's sign-in.
  expect(await openTerminal($, 'D:\\Work\\shop', ID, undefined, { profile: { ...work, isCurrent: true } })).toBe('opened')
  expect(runs.at(-1)!.env!.AFAR_LAUNCH_DROP).toBe(SESSION_VARIABLES)
})

/** A Linux computer, inside tmux or on a desktop without it. */
function linux(runs: Run[], env: Record<string, string>) {
  return {
    env: { get: async (name: string) => ({ TMPDIR: '/tmp/me', HOME: '/home/me', ...env } as Record<string, string>)[name] },
    session: { cwd: async () => '/home/me/code/shop' },
    fs: { read: async () => { throw Error('ENOENT') } },
    process: {
      run: async (argv: readonly string[]) => {
        runs.push({ argv })
        if (argv[0] === 'uname') return { exitCode: 0, stdout: 'Linux\n', stderr: '' }
        if (argv[2] === 'command -v claude') return { exitCode: 0, stdout: '/usr/local/bin/claude\n', stderr: '' }
        // No tmux on the desktop computer.
        if (argv[2] === 'command -v tmux >/dev/null' && !env.TMUX) return { exitCode: 1, stdout: '', stderr: '' }
        return { exitCode: 0, stdout: '', stderr: '' }
      },
    },
  } as unknown as EngineInterface
}

test('on Linux a session under another profile drops this one sign-in, in tmux from the server environment too', async () => {
  const profile = { configDir: '/home/me/.claude-profiles/work', pluginDir: '/home/me/.claude/plugins' }
  const tmux: Run[] = []
  expect(await openTerminal(linux(tmux, { TMUX: '/tmp/tmux-1000/default,1,0' }), '/home/me/code/shop', ID, undefined, { profile })).toBe('opened')
  const inTmux = tmux.at(-1)!.argv
  // This process's environment is cleaned before it is written for tmux...
  expect(inTmux.slice(3, 5)).toEqual(['sh', OTHER_PROFILE])
  expect(dropped(OTHER_PROFILE, [...SIGN_INS, ...KEPT])).toEqual(SIGN_INS)
  // ...and tmux starts the window from its server's, where the same names are dropped before Claude Code starts.
  expect(inTmux.at(-1)).toContain('; drop=' + quote(OTHER_PROFILE) + '; ' + POSIX_UNSET + "; exec 'env' 'CLAUDE_CONFIG_DIR=")
  const desktop: Run[] = []
  expect(await openTerminal(linux(desktop, { DISPLAY: ':0' }), '/home/me/code/shop', ID, undefined, { profile })).toBe('opened')
  const window = desktop.at(-1)!.argv
  expect([window.slice(3, 5), window.slice(9, 12)]).toEqual([['sh', OTHER_PROFILE], ['/home/me/code/shop', 'x-terminal-emulator', 'env']])
})
