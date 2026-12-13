/** An output longer than this many lines (the clamp in thread.css), or this many characters, opens on a tap. */
const OUTPUT_LINES = 4;
const OUTPUT_CHARS = 280;

/** Whether a command's output shows its first lines until tapped, rather than whole. */
export function isLongOutput(text: string): boolean {
  return text.split("\n").length > OUTPUT_LINES || text.length > OUTPUT_CHARS;
}
