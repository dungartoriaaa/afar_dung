/**
 * The permission modes a paired phone lists for a session, and which of them it
 * may switch to. The owner's rules: the phone chooses like the computer, never a
 * mode the computer would not offer in that session, and only for this session
 * (2026-12-08); whatever mode the computer can switch to, the phone can too
 * (2026-12-09); a new session may start in every mode the computer itself can
 * start it in, listed and worded as the computer's own menu, the rest greyed
 * with the computer's reason (2026-12-11).
 *
 * What a mod can reach, read from the declarations of 2.1.287 to 2.1.339:
 * - No `$` call sets the running session's mode. `$.state`'s engine values are
 *   read-only (no hook changes `{ plugin: 'engine', key: 'mode' }`), the `/config`
 *   row writes the default for new sessions into the settings, and `setMode`
 *   exists only inside an allow answer to a permission request.
 * - In a terminal the one way in is the `/plan` built-in, which turns plan mode
 *   on as Shift+Tab does. No built-in sets any other mode.
 * - Claude Desktop serves its own session tool to every session it hosts, and a
 *   mod calls an MCP server's tool with `$.mcp.call` (every supported build). Its
 *   description says: a switch applies at once; one to a mode that does more
 *   without asking (plan < default < acceptEdits < auto < bypassPermissions)
 *   shows an approval card on the computer in every mode and waits for it; a
 *   mode the session cannot use is refused. So in Desktop every mode it offers is
 *   listed, and one that does more is marked as confirmed on the computer.
 * - `setMode` in a permission answer is not used: it rides only on an allow,
 *   so it never comes in Bypass or on a denial, and lands at a prompt nobody
 *   can time. A phone saying "switches at the next prompt" would mislead.
 * Every other mode is listed and greyed with its reason.
 */

/** Why a listed mode cannot be chosen from the phone; the phone words each one. */
export type ModeRefusal =
  /** Claude Code lets only the person at the computer switch to it. */
  | 'computer'
  /** Bypass permissions, turned off by `permissions.disableBypassPermissionsMode` in the settings or a policy. */
  | 'settings'
  /** Bypass permissions, which Claude Code offers only in a session started with it allowed, and only at the computer. */
  | 'start'
  /**
   * Bypass permissions or Auto, not accepted on this computer yet: Claude Code asks the person there the first
   * time (its warning, its opt-in), so a start from the phone would wait on them or begin in Manual.
   */
  | 'consent'
  /** Claude Desktop's start tool does not take it (Don't ask). */
  | 'desktop'
  /** Claude Desktop starts a session only in the mode of the session Afar runs in, or one that does less. */
  | 'host'

/**
 * `confirm: 'computer'`: once picked, the person at the computer approves it before it applies.
 * `recommended`: the computer's own menu marks it so (Claude Desktop's "Auto (Recommended)").
 */
export type ModeChoice = { value: string; disabled?: ModeRefusal; confirm?: 'computer'; recommended?: true }

/** The built-in that moves the running session to a mode, by mode. */
export const MODE_COMMANDS: Readonly<Record<string, string>> = { plan: 'plan' }

/** Claude Desktop's session tool that switches a session's mode, as `$.mcp.call` names it. */
export const DESKTOP_MODES = { server: 'ccd_session_mgmt', tool: 'set_session_permission_mode' } as const

/**
 * The modes Desktop's tools take, in the order Claude Desktop's own mode menu
 * lists them (2026-12): Auto (Recommended), Manual, Accept edits, Plan, Bypass
 * permissions.
 */
const DESKTOP_LIST = ['auto', 'default', 'acceptEdits', 'plan', 'bypassPermissions']

/** The mode Claude Desktop's menu marks "(Recommended)". */
const DESKTOP_RECOMMENDED = 'auto'

/** A Desktop choice with Desktop's mark. */
const desktopChoice = (choice: ModeChoice): ModeChoice => (choice.value === DESKTOP_RECOMMENDED ? { ...choice, recommended: true } : choice)

/**
 * How much each mode does without asking, as Desktop ranks them. `dontAsk`
 * allows nothing a rule does not, as default; a mode not ranked here counts as
 * doing the most.
 */
const REACH: Readonly<Record<string, number>> = {
  plan: 0, default: 1, dontAsk: 1, acceptEdits: 2, auto: 3, bypassPermissions: 4,
}

/** True when `to` does more without asking than `from`: the phone confirms it, Desktop asks the computer too. */
export function widens(from: string, to: string): boolean {
  return (REACH[to] ?? Infinity) > (REACH[from] ?? -1)
}

/** How the computer's notice names each mode, as Claude Code's mode menu does. */
const MODE_NAMES: Readonly<Record<string, string>> = {
  default: 'Default', acceptEdits: 'Accept edits', plan: 'Plan', auto: 'Auto', bypassPermissions: 'Bypass permissions',
}

export function modeName(mode: string): string {
  return MODE_NAMES[mode] ?? mode
}

/**
 * The modes in the computer's order, the current one first among equals: always
 * enabled, so choosing it changes nothing. In a terminal, Auto shows only while
 * the session is in it, the one time a mod can tell the computer offers it; a
 * mode outside the cycle (dontAsk, set at launch) shows while it is current.
 *
 * @param commands the built-ins of MODE_COMMANDS this session lists
 * @param isDesktop Claude Desktop hosts the session and serves its session tool
 */
export function modeChoices(current: string, commands: ReadonlySet<string>, isBypassOff: boolean, isDesktop = false): ModeChoice[] {
  if (isDesktop) return desktopChoices(current, isBypassOff)
  const listed = ['default', 'acceptEdits', 'plan', ...(current === 'auto' ? ['auto'] : []), 'bypassPermissions']
  if (!listed.includes(current)) listed.push(current)
  return listed.map(value => {
    if (value === current) return { value }
    if (value === 'bypassPermissions' && isBypassOff) return { value, disabled: 'settings' }
    const command = MODE_COMMANDS[value]
    if (command && commands.has(command)) return { value }
    if (value === 'bypassPermissions') return { value, disabled: 'start' }
    return { value, disabled: 'computer' }
  })
}

/** Every mode Desktop's tool takes; Desktop itself refuses one this session cannot use. */
function desktopChoices(current: string, isBypassOff: boolean): ModeChoice[] {
  const listed = DESKTOP_LIST.includes(current) ? DESKTOP_LIST : [...DESKTOP_LIST, current]
  return listed.map(value => {
    if (value === current) return desktopChoice({ value })
    if (value === 'bypassPermissions' && isBypassOff) return desktopChoice({ value, disabled: 'settings' })
    return desktopChoice(widens(current, value) ? { value, confirm: 'computer' } : { value })
  })
}

/** What this computer allows a new session to start in, as its settings say (launch/settings.ts reads them). */
export type LaunchState = {
  /** `permissions.disableBypassPermissionsMode` turns it off. */
  isBypassOff: boolean
  /** The effective settings (including policy) disable Auto or could not be read. */
  isAutoOff?: boolean
  /** The person accepted Claude Code's Bypass permissions warning here (`skipDangerousModePermissionPrompt`). */
  isBypassAccepted: boolean
  /** The person accepted Claude Code's Auto mode opt-in here (`skipAutoPermissionPrompt`). */
  isAutoAccepted: boolean
}

/**
 * The modes a new terminal session may start in from the phone
 * (`--permission-mode`), in the order Claude Code cycles them: every one it
 * takes there. Bypass permissions and Auto only once the person accepted them
 * on this computer, as Claude Code asks there the first time; Bypass never
 * where the settings turn it off. A default mode still needs that consent
 * when the phone explicitly asks to start in it.
 */
export function launchModeChoices(defaultMode: string, state: LaunchState): ModeChoice[] {
  const listed = ['default', 'acceptEdits', 'plan', 'auto', 'bypassPermissions']
  if (!listed.includes(defaultMode)) listed.push(defaultMode)
  return listed.map(value => {
    if (value === 'bypassPermissions' && state.isBypassOff) return { value, disabled: 'settings' }
    if (value === 'auto' && state.isAutoOff) return { value, disabled: 'settings' }
    if (value === 'bypassPermissions' && !state.isBypassAccepted) return { value, disabled: 'consent' }
    if (value === 'auto' && !state.isAutoAccepted) return { value, disabled: 'consent' }
    return { value }
  })
}

/**
 * The modes a new Claude Desktop session may start in from the phone, as
 * Desktop's menu lists them. Desktop's start tool takes the mode of the session
 * it is called from or one that does less, and refuses a higher one or one it
 * does not offer (Don't ask), so `hostMode`, the mode of the Desktop session
 * Afar runs in where known, caps them; a computer default Desktop does not take
 * is listed greyed.
 */
export function desktopLaunchChoices(defaultMode: string, hostMode: string | undefined, isBypassOff: boolean): ModeChoice[] {
  const listed = DESKTOP_LIST.includes(defaultMode) ? DESKTOP_LIST : [...DESKTOP_LIST, defaultMode]
  return listed.map(value => {
    if (!DESKTOP_LIST.includes(value)) return { value, disabled: 'desktop' }
    if (value === 'bypassPermissions' && isBypassOff) return desktopChoice({ value, disabled: 'settings' })
    if (hostMode !== undefined && widens(hostMode, value)) return desktopChoice({ value, disabled: 'host' })
    return desktopChoice({ value })
  })
}
