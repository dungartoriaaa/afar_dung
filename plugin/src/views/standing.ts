import type { PermissionRequestDecision } from 'claude-code'

/** One permission update an allow may apply: the shape of a request's `permission_suggestions` (the SDK's PermissionUpdate). */
export type Update = NonNullable<Extract<PermissionRequestDecision, { behavior: 'allow' }>['updatedPermissions']>[number]
type Rule = { toolName: string; ruleContent?: string }

/**
 * The "don't ask again" row of Claude Code's prompt for one request: its words, the updates it applies, and whether
 * one of them outlives the session (written into a settings file).
 */
export type Standing = { label: string; updates: Update[]; isLasting: boolean }

const SHELLS = new Set(['Bash', 'PowerShell'])
/** Tools whose prompt is Claude Code's file dialog, which applies a mode or folder for the session only. */
const FILE_TOOLS = new Set(['Edit', 'Write', 'NotebookEdit', 'MultiEdit', 'Read'])
/** As many updates and rules as Claude Code's prompt draws; past it the phone offers none. */
const MAX_PARTS = 16
/** Destinations written into a settings file, which outlive the session. */
const SETTINGS = new Set(['userSettings', 'projectSettings', 'localSettings'])
const DESTINATIONS = new Set([...SETTINGS, 'session', 'cliArg'])
const ACCEPT_EDITS = 'accept edits (auto-approve file edits and common file commands)'

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '' && value.length <= 500
const isRule = (r: unknown): r is Rule => !!r && typeof r === 'object' && isText((r as Rule).toolName) &&
  ((r as Rule).ruleContent === undefined || isText((r as Rule).ruleContent))

/** Where the rule applies, as Claude Code's row says it. */
function where(destination: string, cwd: string) {
  return destination === 'session' ? 'for this session'
    : destination === 'userSettings' ? 'in any project (user settings)' : `in ${cwd}`
}

const ruleName = (r: Rule) => (r.ruleContent === undefined ? r.toolName : `${r.toolName}(${r.ruleContent})`)
/** "npm test:*" reads "npm test"; "//repo/docs/**" reads "/repo/docs/". */
const prefix = (content: string) => content.replace(/:\*$/, '')
const folder = (content: string) => content.replace(/^\/\//, '/').replace(/\*\*$/, '')

/**
 * One sentence for one update, in Claude Code's words; undefined for one its prompt does not draw for this tool
 * (a shell's or a file's dialog words only its own rules, Read folders and folders; a mode only on a file's).
 */
function sentence(tool: string, u: Update, cwd: string): string | undefined {
  const at = where(u.destination, cwd)
  const isFile = FILE_TOOLS.has(tool)
  if (u.type === 'setMode') return isFile ? `Yes, and switch to ${ACCEPT_EDITS} for this session` : undefined
  if (u.type === 'addDirectories') {
    const workingDirectory = tool === 'Bash' && u.destination === 'session' && u.directories.length === 1 && u.directories[0] === cwd
    return `Yes, and always allow access to ${u.directories.join(', ')} ${workingDirectory ? 'from this project' : at}`
  }
  if (u.type !== 'addRules') return undefined
  const rules = u.rules
  if (rules.every(r => r.toolName === 'Read' && r.ruleContent)) {
    return `Yes, allow reading from ${rules.map(r => folder(r.ruleContent!)).join(' and ')} ${at}`
  }
  if (SHELLS.has(tool)) {
    return rules.every(r => r.toolName === tool && r.ruleContent)
      ? `Yes, and don't ask again for ${rules.map(r => prefix(r.ruleContent!)).join(' and ')} commands ${at}` : undefined
  }
  if (isFile) return undefined
  if (tool === 'WebFetch') {
    if (!rules.every(r => r.toolName === tool && r.ruleContent?.startsWith('domain:'))) return undefined
    const domains = rules.map(r => r.ruleContent!.slice('domain:'.length)).join(' and ')
    return `Yes, and don't ask again for ${domains}${u.destination === 'userSettings' ? ` ${at}` : ''}`
  }
  return `Yes, and don't ask again for ${rules.map(ruleName).join(' and ')} ${at}`
}

/** The update as Claude Code's prompt applies it: its file dialog keeps a mode or a folder to the session. */
function applied(tool: string, u: Update): Update {
  return FILE_TOOLS.has(tool) && (u.type === 'setMode' || u.type === 'addDirectories') ? { ...u, destination: 'session' } : u
}

/** Only well-formed updates of the kinds Claude Code's prompt draws, each with its own copy of its lists. */
function wellFormed(value: unknown): Update | undefined {
  if (!value || typeof value !== 'object') return undefined
  const u = value as Record<string, unknown>
  if (typeof u.destination !== 'string' || !DESTINATIONS.has(u.destination)) return undefined
  const destination = u.destination as Update['destination']
  if (u.type === 'setMode' && u.mode === 'acceptEdits') return { type: 'setMode', mode: 'acceptEdits', destination }
  if (u.type === 'addDirectories' && Array.isArray(u.directories) && u.directories.length &&
    u.directories.length <= MAX_PARTS && u.directories.every(isText)) {
    return { type: 'addDirectories', directories: [...u.directories], destination }
  }
  if (u.type === 'addRules' && u.behavior === 'allow' && Array.isArray(u.rules) && u.rules.length &&
    u.rules.length <= MAX_PARTS && u.rules.every(isRule)) {
    const rules = u.rules.map(r => (r.ruleContent === undefined ? { toolName: r.toolName }
      : { toolName: r.toolName, ruleContent: r.ruleContent }))
    return { type: 'addRules', rules, behavior: 'allow', destination }
  }
  return undefined
}

/**
 * The row Claude Code's own prompt adds for a request's `permission_suggestions`, or undefined when it suggests
 * nothing the phone can word (an engine that sends none keeps Yes and No). It applies those suggestions and nothing
 * else: a phone's answer names the row, never a rule.
 */
export function standingChoice(tool: string, suggestions: unknown, cwd: string): Standing | undefined {
  if (!Array.isArray(suggestions) || !suggestions.length || suggestions.length > MAX_PARTS) return undefined
  const updates: Update[] = []
  const sentences: string[] = []
  for (const raw of suggestions) {
    const u = wellFormed(raw)
    const said = u && sentence(tool, applied(tool, u), cwd)
    if (!u || !said) continue
    updates.push(applied(tool, u))
    sentences.push(said)
  }
  if (!updates.length) return undefined
  return { label: sentences.join('; '), updates, isLasting: updates.some(u => SETTINGS.has(u.destination)) }
}
