import type { CommandInfo, CommandRunResult, EngineInterface } from 'claude-code'
import type { Message } from '../vendor/deps.js'
import { currentMode, hasDesktopModes, isBypassTurnedOff } from '../compat/mode'
import { DESKTOP_EFFORT, desktopEffort, EFFORT_STEPS, effortSet } from './effort'
import { modelChoices } from './models'
import { DESKTOP_MODES, MODE_COMMANDS, modeChoices } from './modes'
import { isComponentCommand } from './own-commands'

type Row = Extract<Message, { type: 'config.state' }>['rows'][number]
type Usage = NonNullable<Extract<Message, { type: 'config.state' }>['usage']>
type Listed = Extract<Message, { type: 'commands.list' }>['commands'][number]

/**
 * Built-in commands a phone may run. Each prints a report, summarizes the
 * context or starts a turn in which every tool still asks as usual. Nothing on
 * it changes settings, permissions, plugins, MCP servers, accounts or the
 * session's lifecycle: those stay with the person at the computer. None opens a
 * screen that waits for keys at the terminal, which a phone could not leave:
 * on 2.1.287 to 2.1.339 an interactive session's /usage (and its aliases /cost
 * and /stats) is the Usage screen, /skill-doctor the plugin manager's Stats tab
 * and /release-notes a viewer. /context and /rename draw a component that is
 * done at once (/rename given its name).
 */
const PHONE_BUILTINS = new Set([
  'compact', 'context', 'recap', 'rename', 'init', 'review', 'code-review',
  'security-review', 'simplify', 'verify', 'list-agents',
])
/** /code-review's `ultra` level asks in a launch dialog at the terminal before it starts. */
const ASKS_AT_TERMINAL = /^ultra\b/i
const STYLE_REPORT = 'List output styles'
const DESCRIPTION_MAX = 160

/**
 * The built-ins on the list above, and the person's own and the project's
 * commands and skills (`user`). An own command may run shell lines as it loads
 * or grant tools for that run; a paired phone can approve any single tool call
 * already, so that adds nothing it could not do (architecture.md, hardening
 * decisions). Plugin and MCP commands stay on the computer: their code is not
 * the person's own.
 */
export function phoneMayRun(command: CommandInfo): boolean {
  if (!/^[A-Za-z0-9][\w:.-]*$/.test(command.name)) return false
  // Both supported engines can list a settings panel under this name instead of the text command.
  if (command.source === 'builtin' && command.name === 'output-style') {
    return command.description === STYLE_REPORT + ' or switch to one'
  }
  return command.source === 'user' || (command.source === 'builtin' && PHONE_BUILTINS.has(command.name))
}

function phoneCommands(listed: CommandInfo[]): CommandInfo[] {
  // The engine folds case when it resolves a command. Every source answering to its name must pass.
  const shadowed = new Set(listed.filter(c => !phoneMayRun(c)).map(c => c.name.toLowerCase()))
  const styles = listed.filter(c => c.name.toLowerCase() === 'output-style')
  if (styles.length > 1 && styles.some(c => c.source === 'builtin')) shadowed.add('output-style')
  return listed.filter(c => !shadowed.has(c.name.toLowerCase()))
}

function oneLine(text: string, max: number) {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > max ? line.slice(0, max - 1).trimEnd() + '…' : line
}

/** What `/effort` takes on every supported build; `auto` gives the level back to the model's default. */
export const EFFORT_LEVELS = [...EFFORT_STEPS, 'auto']
const FAST_CHOICES = ['on', 'off']

/**
 * A setting the phone changed: the built-in as the terminal shows it and the
 * engine's answer, which may be a refusal (none where Desktop's tool switched
 * the mode). `mode` is the permission mode the session is in once it ran;
 * `effort` the level it thinks at, '' for the model's own default.
 */
export type Applied = { command?: string; args?: string; text?: string; mode?: string; effort?: string }

/**
 * A phone's change, checked and not started. The engine queues a built-in
 * until the session is idle, so the caller runs it apart from the phone's
 * messages: a stop or a decision's answer must not wait for the turn.
 * `isApart`: a switch that may wait on the person at the computer, whose answer
 * neither waits for the built-ins' nor holds theirs up.
 */
export type Queued = { run(): Promise<Applied>; isApart?: true }

/** How often, and how many times, the engine's mode is read again after Desktop answered a switch. */
const READ_BACK_MS = 100
const READ_BACK_TRIES = 10

/**
 * The engine's own words once `/plan` turned plan mode on or found it on, for a
 * build before 2.1.335 that cannot read the mode back: "Enabled plan mode" on
 * 2.1.287, "Turned on plan mode" by 2.1.335, so a build between says one of them.
 * Anything else, such as the cloud session's "couldn't switch to plan mode" or
 * a plan already written, waits for a hook to say the mode.
 */
const PLAN_ON = /^\s*(?:Enabled|Turned on|Already in) plan mode\b/i

/**
 * True when this session lists the built-in and nothing else answers to its
 * name: `/fast`, say, is hidden where the provider has no fast mode, and the
 * engine might run a project's own `/plan` instead of the built-in.
 */
export function isListed(listed: readonly CommandInfo[], name: string) {
  // By name in any case: the engine folds case when it resolves a command.
  const named = listed.filter(c => c.name.toLowerCase() === name)
  return named.length > 0 && named.every(c => c.source === 'builtin')
}

/** The built-ins of MODE_COMMANDS this session lists alone under their names. */
function modeCommands(listed: readonly CommandInfo[]): Set<string> {
  return new Set(Object.values(MODE_COMMANDS).filter(name => isListed(listed, name)))
}

/**
 * What a paired phone may see and change in this session: the built-ins above,
 * the model (any choice the engine's own menu offers), effort and fast mode
 * through their own built-ins (effort through Claude Desktop's session tool
 * where Desktop hosts the session, effort.ts), and the permission mode, to one
 * the computer offers in this session and a built-in or Desktop's session tool
 * can reach (modes.ts).
 */
export function phoneControls($: EngineInterface, publishedMode?: () => string | undefined) {
  /** The mode a switch waits on the computer's confirmation for: one at a time, shown on the phones. */
  let waiting: string | undefined
  /** The same for an effort level on Desktop, which asks the computer too but in bypass permissions. */
  let effortWaiting: string | undefined

  async function setModel(value: string) {
    const model = (await $.config.list()).find(row => row.key === 'model')
    if (!model || model.kind !== 'choice' || model.isLocked || !model.options?.includes(value)) return false
    const result = await $.config.set({ key: 'model', value })
    return result.deny === undefined
  }

  async function apply(command: string, args: string): Promise<Queued | false> {
    if (!isListed(await $.command.list(), command)) return false
    return {
      async run() {
        const { text } = await $.command.run({ command, args })
        return { command, args, ...(text !== undefined && { text }) }
      },
    }
  }

  /**
   * The phone's choice judged against the session as it stands now, never the
   * phone's idea of it: the mode is read again (from the engine on 2.1.335) and
   * the choices worked out afresh, so a stale phone moves nothing the computer
   * would not offer. True when the session is in that mode already.
   */
  async function setMode(value: string, heard: string | undefined): Promise<Queued | boolean> {
    const current = await currentMode($, heard)
    if (!current) return false
    if (value === current) return true
    if (waiting) return false
    const [listed, isBypassOff, isDesktop] = await Promise.all([
      $.command.list(), isBypassTurnedOff($), hasDesktopModes($, DESKTOP_MODES.server),
    ])
    const choice = modeChoices(current, modeCommands(listed), isBypassOff, isDesktop).find(c => c.value === value)
    if (!choice || choice.disabled) return false
    if (isDesktop) return switchOnDesktop(value, choice.confirm === 'computer')
    const command = MODE_COMMANDS[value]
    if (!command) return false
    return {
      async run() {
        const { text } = await $.command.run({ command })
        // The engine's mode once it ran, where it can say; else its own words for plan mode on.
        const after = await currentMode($, undefined)
        const isOn = after !== undefined ? after === value : value === 'plan' && PLAN_ON.test(text ?? '')
        return { command, args: '', ...(text !== undefined && { text }), ...(isOn && { mode: value }) }
      },
    }
  }

  /**
   * Claude Desktop's own tool switches the session, as the person's choice in
   * its mode menu does: at once, or once the person at the computer approves a
   * mode that does more (`isAsked`). The mode is then read from the engine,
   * never taken from the tool's answer, and a refusal leaves it as it was.
   */
  function switchOnDesktop(value: string, isAsked: boolean): Queued {
    if (isAsked) waiting = value
    return {
      isApart: true,
      async run() {
        let isDone = false
        try {
          const result = await $.mcp.call(DESKTOP_MODES.server, DESKTOP_MODES.tool, { session_id: 'self', mode: value })
          isDone = !result.isError
        } catch { /* Not switched: the mode read below says so. */ } finally {
          if (waiting === value) waiting = undefined
        }
        let after = await currentMode($, undefined)
        // The engine hears Desktop's switch a moment after the tool answers.
        for (let i = 0; isDone && after !== value && i < READ_BACK_TRIES; i++) {
          await $.clock.sleep(READ_BACK_MS)
          after = await currentMode($, undefined)
        }
        return after === value ? { mode: value } : {}
      },
    }
  }

  /**
   * In a terminal, `/effort` where the session lists it, the level its answer
   * confirms kept as the session's. Where Desktop hosts the session, its own
   * tool (effortOnDesktop); true when Desktop already holds that level.
   */
  async function setEffort(value: string, mode: string | undefined): Promise<Queued | boolean> {
    if (!(await hasDesktopModes($, DESKTOP_EFFORT.server))) {
      const queued = EFFORT_LEVELS.includes(value) && await apply('effort', value)
      if (!queued) return false
      return {
        async run() {
          const done = await queued.run()
          const level = effortSet(done.text)
          return level === undefined ? done : { ...done, effort: level }
        },
      }
    }
    if (!EFFORT_STEPS.includes(value) || effortWaiting) return false
    if ((await desktopEffort($)) === value) return true
    // Desktop asks the person at the computer before it changes this session's effort, but in bypass permissions.
    return effortOnDesktop(value, (await currentMode($, mode)) !== 'bypassPermissions')
  }

  /**
   * Claude Desktop's own tool sets the effort, as its effort menu does, once
   * the person at the computer approves where it asks (`isAsked`). It refuses
   * or lowers a level the menu does not offer for the model: the level is then
   * read back from Desktop, never taken from the tool's answer.
   */
  function effortOnDesktop(value: string, isAsked: boolean): Queued {
    if (isAsked) effortWaiting = value
    return {
      isApart: true,
      async run() {
        let isDone = false
        try {
          const result = await $.mcp.call(DESKTOP_EFFORT.server, DESKTOP_EFFORT.tool, { session_id: 'self', effort: value })
          isDone = !result.isError
        } catch { /* Not set: the level read below says so. */ } finally {
          if (effortWaiting === value) effortWaiting = undefined
        }
        let after = await desktopEffort($)
        for (let i = 0; isDone && after !== value && i < READ_BACK_TRIES; i++) {
          await $.clock.sleep(READ_BACK_MS)
          after = await desktopEffort($)
        }
        return after !== undefined ? { effort: after } : {}
      },
    }
  }

  return {
    async commands(): Promise<Listed[]> {
      return phoneCommands(await $.command.list()).map(c => ({
        name: c.name,
        description: c.source === 'builtin' && c.name === 'output-style' ? STYLE_REPORT : oneLine(c.description, DESCRIPTION_MAX),
        source: c.source,
      }))
    },

    /** Undefined when the phone may not run it; else the engine's answer once it ran. */
    async run(name: string, args: string | undefined): Promise<(CommandRunResult & { isComponent?: true }) | undefined> {
      const command = phoneCommands(await $.command.list()).find(c => c.name.toLowerCase() === name.toLowerCase())
      if (!command) return undefined
      const trimmed = args?.trim()
      if (command.source === 'builtin' && command.name === 'output-style' && trimmed) return undefined
      if (command.source === 'builtin' && command.name === 'code-review' && ASKS_AT_TERMINAL.test(trimmed ?? '')) return undefined
      const result = await $.command.run({ command: name, ...(trimmed && { args: trimmed }) })
      return command.source === 'builtin' && isComponentCommand(command.name) ? { ...result, isComponent: true } : result
    },

    /**
     * `heard`: the permission mode hooks carried last, which the engine's own read replaces where the build has one.
     * `heardEffort`: the level the main loop's last step asked for or a phone's `/effort` set, which Desktop's own
     * read replaces where it hosts the session.
     */
    async rows(heard: string | undefined, heardEffort?: string): Promise<Row[]> {
      const [config, listed, readMode, isDesktop, runs] = await Promise.all([
        $.config.list(), $.command.list(), currentMode($, heard), hasDesktopModes($, DESKTOP_MODES.server),
        Promise.resolve().then(() => $.session.model()).catch(() => undefined),
      ])
      const model = config.find(row => row.key === 'model')
      // A long-lived hook can read its dispatch's snapshot. The engine publishes subsequent changes in order.
      const mode = publishedMode?.() ?? readMode
      const rows: Row[] = []
      if (model?.kind === 'choice' && typeof model.value === 'string') {
        const options = model.isLocked ? [model.value] : [...(model.options ?? [])]
        // `choices` add the model id each runs on where known, and Claude Code's grouping; an older phone reads `options`.
        rows.push({ key: 'model', label: model.label, kind: 'choice', value: model.value, options,
          choices: modelChoices(options, model.value, runs) })
      }
      // The /config row named permissionMode is the default for new sessions, not this one's mode.
      // `options` holds the modes a phone may pick, all an older phone reads; `choices` lists
      // every mode in order, each greyed one with its reason.
      if (mode) {
        const choices = modeChoices(mode, modeCommands(listed), await isBypassTurnedOff($), isDesktop)
        const options = choices.filter(c => !c.disabled).map(c => c.value)
        rows.push({
          key: 'permissionMode', label: 'Permission mode', kind: 'choice', value: mode, options, choices,
          ...(waiting && { pending: waiting }),
        })
      }
      // An empty value marks no level as current: none heard yet, or a model without effort.
      if (isDesktop) {
        const value = (await desktopEffort($)) ?? heardEffort ?? ''
        rows.push({
          key: 'effort', label: 'Effort', kind: 'choice', value, options: EFFORT_STEPS, ...(effortWaiting && { pending: effortWaiting }),
        })
      } else if (isListed(listed, 'effort')) {
        rows.push({ key: 'effort', label: 'Effort', kind: 'choice', value: heardEffort ?? '', options: EFFORT_LEVELS })
      }
      // No engine read says fast mode.
      if (isListed(listed, 'fast')) rows.push({ key: 'fast', label: 'Fast mode', kind: 'choice', value: '', options: FAST_CHOICES })
      return rows
    },

    /**
     * The context window and plan limits as the status line counts them, in
     * whole numbers. Free: no breakdown is asked for. Undefined when the
     * engine cannot say.
     */
    async usage(): Promise<Usage | undefined> {
      let read: Awaited<ReturnType<typeof $.session.usage>>
      try { read = await $.session.usage() } catch { return undefined }
      const whole = (n: number | undefined) => (n !== undefined && Number.isFinite(n) && n >= 0 ? Math.round(n) : undefined)
      const { tokens, window: modelWindow, percent: modelPercent } = read.context
      // Compaction comes at the person's autoCompactWindow when it is below the model's window: Claude Desktop counts
      // the context against it ("538.8K / 600K, 90%"), so the phones do too.
      const cap = await compactWindow($)
      const isCapped = cap !== undefined && (modelWindow === undefined || cap < modelWindow)
      const window = isCapped ? cap : modelWindow
      const percent = isCapped && tokens !== undefined ? (tokens / cap!) * 100 : modelPercent
      const limits = read.rateLimits.flatMap(l => {
        const used = whole(l.percentUsed)
        const resets = l.resetsAt ? Date.parse(l.resetsAt) : NaN
        return used === undefined || !/^[a-z_]+$/.test(l.kind) ? [] : [{
          kind: l.kind, percentUsed: used, ...(Number.isFinite(resets) && resets > 0 && { resetsAt: resets }),
        }]
      })
      return {
        ...(whole(tokens) !== undefined && { contextTokens: whole(tokens)! }),
        ...(whole(window) !== undefined && { contextWindow: whole(window)! }),
        ...(whole(percent) !== undefined && { contextPercent: whole(percent)! }),
        limits,
      }
    },

    /**
     * True once the model is written or the mode already stands, or the built-in
     * that applies the change, not run yet; false when refused. The model
     * changes only to a choice the menu offers, the mode only to one the session
     * offers now (setMode), effort and fast mode only to a value their built-in
     * or Desktop's tool takes (setEffort). While a mode or a level waits on the
     * computer's confirmation, another of the same is refused.
     */
    async set(key: string, value: string | number | boolean, mode: string | undefined): Promise<boolean | Queued> {
      if (typeof value !== 'string') return false
      if (key === 'model') return setModel(value)
      if (key === 'permissionMode') return setMode(value, mode)
      if (key === 'effort') return setEffort(value, mode)
      if (key === 'fast' && FAST_CHOICES.includes(value)) return apply('fast', value)
      return false
    },
  }
}

export type PhoneControls = ReturnType<typeof phoneControls>

/** The smallest window a setting may name: the engine takes no autoCompactWindow below it. */
const LEAST_COMPACT_WINDOW = 100_000

/** The person's `autoCompactWindow` from the merged settings, when it names a usable window; none when unread. */
async function compactWindow($: EngineInterface): Promise<number | undefined> {
  try {
    const value = (await $.settings.read() as Record<string, unknown>).autoCompactWindow
    return typeof value === 'number' && Number.isFinite(value) && value >= LEAST_COMPACT_WINDOW ? value : undefined
  } catch {
    return undefined
  }
}
