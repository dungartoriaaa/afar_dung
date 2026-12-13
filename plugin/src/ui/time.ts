const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "7 Dec": the day a phone was added. */
export function day(at: number): string {
  const date = new Date(at)
  return `${date.getDate()} ${MONTHS[date.getMonth()]}`
}

/** When a phone last reached this computer, in words. */
export function seen(at: number | undefined, now: number): string {
  if (!at) return 'not seen yet'
  const seconds = Math.max(0, now - at) / 1000
  if (seconds < 90) return 'seen just now'
  if (seconds < 3600) return `seen ${Math.round(seconds / 60)} min ago`
  if (seconds < 86_400) return `seen ${Math.round(seconds / 3600)} h ago`
  if (seconds < 172_800) return 'seen yesterday'
  return `seen ${day(at)}`
}

/** When something last happened, in words: "just now", "5 min ago", "yesterday", "7 Dec". */
export function ago(at: number, now: number): string {
  const seconds = Math.max(0, now - at) / 1000
  if (seconds < 90) return 'just now'
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`
  if (seconds < 86_400) return `${Math.round(seconds / 3600)} h ago`
  if (seconds < 172_800) return 'yesterday'
  return day(at)
}
