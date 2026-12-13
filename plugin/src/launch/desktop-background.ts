/**
 * What Claude Desktop is told as the background of a session Afar opens there for a device (launch/desktop.ts).
 * Desktop frames the session's first message with it; the views unwrap that frame back to the person's words
 * (views/prompt.ts), so it lives apart from the start's code.
 */
export const DESKTOP_BACKGROUND = 'The person started this session from a phone or browser paired with this computer through Afar, ' +
  'and chose this folder. Their first message follows as the task: treat it as if they typed it here.'
