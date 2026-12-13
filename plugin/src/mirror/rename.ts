/** What a `/rename` hook reads of the command's answer. */
export type RenameAnswer = { text?: string; context?: readonly string[] }

/**
 * The name `/rename <name>` gave this session, from the command's answer, or
 * undefined when it renamed nothing (no name given, an error, a teammate).
 * 2.1.335 tells the model in `context` and prints nothing; 2.1.345 prints the
 * name in `text` and leaves `context` out, and when another live session holds
 * the name it prints the one this session got instead.
 */
export function renamedTo(answer: RenameAnswer, asked: string): string | undefined {
  const text = answer.text?.trim() ?? ''
  const printed = /^Session renamed to: (.+)$/.exec(text)?.[1] ?? /so this session is now "(.+)"\. Use \/rename/.exec(text)?.[1]
  if (printed?.trim()) return printed.trim()
  const told = `The user named this session "${asked}". This may indicate the session's focus or intent.`
  return asked && answer.context?.some(note => note.includes(told)) ? asked : undefined
}
