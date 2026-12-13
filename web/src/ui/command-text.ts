/**
 * A sentence split around the command it names ("type /afar"), so the command
 * can be set the way the terminal shows it. Undefined when the sentence has none.
 */
export function splitCommand(text: string, command: string): [before: string, command: string, after: string] | undefined {
  const at = text.indexOf(command);
  if (at < 0) return undefined;
  return [text.slice(0, at), command, text.slice(at + command.length)];
}
