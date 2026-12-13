import { DESKTOP_BACKGROUND } from '../launch/desktop-background'

const TAGS = /^\s*(?:<command-(message|name|args)>[\s\S]*?<\/command-\1>\s*)+$/
const NAME = /<command-name>\s*(\/?[^<\s]+)\s*<\/command-name>/
const ARGS = /<command-args>([\s\S]*?)<\/command-args>/
// A prompt this plugin submits starts its turn framed, on every build checked
// (2.1.287 to 2.1.335): "The afar plugin sent a message:", the text, then a
// line telling Claude to answer it.
const OWN_FRAME = /^The afar plugin sent a message:\n([\s\S]*)\n\nThis is how Claude Code surfaces a prompt a plugin submits between turns[^\n]*$/

// A session Afar asked Claude Desktop to open for a device starts with Desktop's frame around the person's words
// (2.1.341): any status reminders, the background Afar gave, "Task:", the words, then the group's notes folder. Only
// Afar's own background is unwrapped, so a session another one started keeps its whole first message.
const DESKTOP_FRAME = new RegExp('^(?:\\s*<system-reminder>[\\s\\S]*?</system-reminder>)*\\s*' +
  'Background \\(from the session that started this one\\):\\n' + DESKTOP_BACKGROUND.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') +
  '\\n\\nTask:\\n([\\s\\S]*?)(?:\\n\\nShared notes folder for this group of sessions[^\\n]*)?\\s*$')

/** The person's own words in a prompt this plugin submitted or a session it opened in Desktop; any other text as it is. */
export function unframed(text: string): string {
  return OWN_FRAME.exec(text)?.[1] ?? DESKTOP_FRAME.exec(text)?.[1] ?? text
}

/**
 * A slash command's prompt as the person typed it. The engine records one as
 * `<command-message>` and `<command-name>` tags; anything else stays as it is.
 */
export function promptText(framed: string): string {
  const text = unframed(framed)
  if (!TAGS.test(text)) return text
  const name = NAME.exec(text)?.[1]
  if (!name) return text
  const args = ARGS.exec(text)?.[1]?.trim()
  const command = name.startsWith('/') ? name : '/' + name
  return args ? command + ' ' + args : command
}
