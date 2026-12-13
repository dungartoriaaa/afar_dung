// The slash commands phones run, from the call until its answer. A command whose screen is a
// component (`/rename`, `/context`) leaves its run no text on 2.1.335 on, and writes its line and
// output to the transcript under the engine's name rather than this plugin's: the stream
// (mirror/stream.ts) takes those rows as the phone's, so they are not shown again as the
// computer's, and keeps their output for the command's answer (mirror/commands.ts).

export type OwnCommand = {
  sessionId: string
  /** The row ID sent to the phone, independent of when the engine writes its own UUID. */
  rowId?: string
  /** As the transcript writes it: `/name args`. */
  line: string
  /** What the transcript's rows printed for it, in order. */
  outputs: string[]
  /**
   * Its line came as a command's row, not as a prompt's: it starts no turn, so its answer is the row that
   * shows it on the phones. A command that expands into a prompt is shown by its turn's start instead.
   */
  isSeen?: true
  /** The transcript's output row has arrived, even if it had no words. */
  outputWritten?: true
  /** The engine's command.run event identified this submission. */
  started?: true
  /** The engine already answered. Let that answer send the output once it arrives. */
  onOutput?: (text: string) => void
}

const running = new Set<OwnCommand>()
// Some builds return text without appending any command rows. Keep only a bounded number of such receipts per session.
const LATE_COMMANDS_MAX = 16

/** `/Name  args ` as `/name args`: the engine folds a command's case and trims what follows it. */
export function commandLineKey(line: string): string {
  const [, name = '', args = ''] = /^\/?(\S*)\s*([\s\S]*)$/.exec(line.trim()) ?? []
  return '/' + name.toLowerCase() + (args.trim() ? ' ' + args.trim() : '')
}

export function isComponentCommand(name: string): boolean {
  return name === 'context' || name === 'rename'
}

/** A phone's command about to run; `done()` once its answer is in. */
export function ownCommandRuns(sessionId: string, name: string, args: string | undefined, rowId?: string) {
  const command: OwnCommand = { sessionId, rowId, line: commandLineKey('/' + name + ' ' + (args ?? '')), outputs: [] }
  running.add(command)
  return {
    command,
    done: () => { running.delete(command) },
    afterResult(sendOutput: (text: string) => void) {
      command.onOutput = text => {
        running.delete(command)
        sendOutput(text)
      }
      const late = [...running].filter(item => item.sessionId === sessionId && item.onOutput)
      if (late.length > LATE_COMMANDS_MAX) running.delete(late[0]!)
    },
  }
}

/** The phone's command running in this session that the transcript's line names, the oldest first. */
export function ownCommandOf(sessionId: string, line: string, start = false): OwnCommand | undefined {
  const key = commandLineKey(line)
  for (const command of running) {
    if (command.sessionId !== sessionId || command.line !== key || command.outputWritten) continue
    if (!start) return command
    if (command.started || command.onOutput) continue
    command.started = true
    return command
  }
  return undefined
}

export function ownCommandOutput(command: OwnCommand, outputs: string[]) {
  command.isSeen = true
  command.outputWritten = true
  command.outputs.push(...outputs)
  command.onOutput?.(command.outputs.join('\n\n'))
}
