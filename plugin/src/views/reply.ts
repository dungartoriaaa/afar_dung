/** Longest end of a reply the session list carries. */
const REPLY_MAX = 160

/**
 * The end of Claude's answer as the session list shows it (ux.md Flow 2,
 * "Recent: idle sessions, with the end of Claude's last reply"): its last
 * line with words in it, without markdown marks, cut to one row's worth.
 */
export function replyEnd(answer: string): string | undefined {
  // Code blocks are not what a list row should read.
  let isCode = false
  const lines = answer.split(/\r?\n/).filter(line => {
    if (/^\s*(```|~~~)/.test(line)) {
      isCode = !isCode
      return false
    }
    return !isCode
  })
  for (let i = lines.length - 1; i >= 0; i--) {
    const plain = lines[i]!
      .replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/(\*\*|__|`|~~)/g, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (/[\p{L}\p{N}]/u.test(plain)) return plain.length > REPLY_MAX ? plain.slice(0, REPLY_MAX - 1).trimEnd() + '…' : plain
  }
  return undefined
}
