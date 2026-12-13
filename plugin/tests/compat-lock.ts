// What compat/lock.ts asks of the computer, for test hosts with no real
// commands: this user's number, a private folder for the locks, making a
// folder fails while it exists, as mkdir does, and the fs sees the folders
// made. Tests on a build before 2.1.335 need it, since the store there has no
// conditional write and the lock guards the fallback.

export function lockCommands() {
  const folders = new Set<string>()
  const made = new Map<string, number>()
  function run(argv: readonly string[]): { exitCode: number; stdout: string; stderr: string } | undefined {
    const words = argv[0]!.endsWith('\\cmd.exe') ? argv.slice(2) : argv
    const [command, ...rest] = words
    if (command === 'id' && rest[0] === '-u') return { exitCode: 0, stdout: '1000\n', stderr: '' }
    if (command === 'sh' && rest[1]?.includes('mkdir -m 700')) return { exitCode: 0, stdout: '', stderr: '' }
    if (command === 'mkdir' && rest.length === 1) {
      if (folders.has(rest[0]!)) return { exitCode: 1, stdout: '', stderr: 'exists' }
      folders.add(rest[0]!)
      made.set(rest[0]!, Date.now())
      return { exitCode: 0, stdout: '', stderr: '' }
    }
    if (command === 'rmdir' && rest.length === 1) {
      folders.delete(rest[0]!)
      return { exitCode: 0, stdout: '', stderr: '' }
    }
    return undefined
  }
  return {
    /** The command's result, or undefined when it is not one the lock makes. */
    run,
    fs: {
      exists: async (path: string) => folders.has(path),
      stat: async (path: string) => ({ kind: 'dir', size: 0, mtimeMs: made.get(path) ?? Date.now(), isLink: false }),
    },
  }
}
