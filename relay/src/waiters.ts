// Held HTTP requests keep the object awake. Idle WebSockets use only hibernation attachments.
export class Waiters {
  private readonly pending = new Map<string, Set<() => void>>()

  wait(key: string, ms: number, signal: AbortSignal) {
    if (signal.aborted || ms <= 0) return Promise.resolve()
    return new Promise<void>(resolve => {
      const group = this.pending.get(key) ?? new Set<() => void>()
      this.pending.set(key, group)
      const done = () => {
        clearTimeout(timer)
        signal.removeEventListener("abort", done)
        group.delete(done)
        if (!group.size) this.pending.delete(key)
        resolve()
      }
      const timer = setTimeout(done, ms)
      group.add(done)
      signal.addEventListener("abort", done, { once: true })
    })
  }

  wake(key: string) {
    this.pending.get(key)?.forEach(done => done())
  }
}

