// The browser globals the phone's model layer reads as it loads (web/src/i18n),
// set before it is imported, so its thread reducer runs in Node as on a phone.
const memory = new Map<string, string>()
const globals = globalThis as Record<string, unknown>
globals.localStorage ??= {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => void memory.set(key, value),
  removeItem: (key: string) => void memory.delete(key),
}
if (!globals.navigator) globals.navigator = { language: 'en', languages: ['en'] }
globals.document ??= { documentElement: { lang: 'en' }, visibilityState: 'visible' }
