// The i18n module reads the saved language when it loads; Node has no storage of its own.
const memory = new Map<string, string>();
globalThis.localStorage = {
  getItem: key => memory.get(key) ?? null,
  setItem: (key, value) => void memory.set(key, String(value)),
  removeItem: key => void memory.delete(key),
  clear: () => memory.clear(),
  key: index => [...memory.keys()][index] ?? null,
  get length() {
    return memory.size;
  },
} satisfies Storage;

// Strings and dates in English whatever language this machine runs in.
localStorage.setItem("afar.locale", "en");
