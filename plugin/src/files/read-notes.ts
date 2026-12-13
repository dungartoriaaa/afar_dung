// A line on the computer for each file a device opened from the Files panel,
// as approvals and mode changes leave one: the first read at once, the reads
// that follow within the minute in one line when the minute is up.

const WINDOW_MS = 60_000
/** Names one grouped line spells out; past these it counts the rest. */
const NAMED_MOST = 5

function lineOf(device: string, paths: readonly string[]): string {
  if (paths.length === 1) return `${device} opened ${paths[0]}`
  const named = paths.slice(0, NAMED_MOST).join(', ')
  const rest = paths.length - NAMED_MOST
  return `${device} opened ${paths.length} files: ${named}${rest > 0 ? ` and ${rest} more` : ''}`
}

export function readNotes(write: (text: string) => void, after: (ms: number, run: () => void) => void) {
  const open = new Map<string, { device: string; paths: string[] }>()
  return {
    /** Notes that `device` (its name) opened `path`; `deviceId` keeps two phones of one name apart. */
    read(deviceId: string, device: string, path: string) {
      const held = open.get(deviceId)
      if (held) {
        if (!held.paths.includes(path)) held.paths.push(path)
        return
      }
      open.set(deviceId, { device, paths: [] })
      write(lineOf(device, [path]))
      after(WINDOW_MS, () => {
        const done = open.get(deviceId)
        open.delete(deviceId)
        if (done?.paths.length) write(lineOf(done.device, done.paths))
      })
    },
  }
}
