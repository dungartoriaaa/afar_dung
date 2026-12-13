export function localStore() {
  const records = new Map<string, { version: number; value: unknown }>()
  return {
    async keys() { return [...records.keys()] },
    async get(key: string, opts?: { isVersioned: boolean }) {
      const row = records.get(key) ?? { version: 0, value: undefined }
      return structuredClone(opts?.isVersioned ? row : row.value)
    },
    async set(key: string, value: unknown, opts?: { ifVersion: number }) {
      let version = records.get(key)?.version ?? 0
      const isSet = opts === undefined || opts.ifVersion === version
      if (isSet) records.set(key, { version: ++version, value: structuredClone(value) })
      return { isSet, version }
    },
    async delete(key: string, opts?: { ifVersion: number }) {
      const isDeleted = (!opts || records.get(key)?.version === opts.ifVersion) && records.delete(key)
      return { isDeleted }
    },
  }
}
