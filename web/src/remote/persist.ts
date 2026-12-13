// The pairing keys live in this origin's storage. Under storage pressure Safari
// evicts the least recently used origins first, but may spare one in persistent
// mode, which it grants by heuristics such as being opened as a Home Screen web
// app (webkit.org/blog/14403). Asked only in an installed app: a plain browser
// tab elsewhere may answer with a prompt.

type StorageHost = { storage?: { persist?: () => Promise<boolean> }; standalone?: boolean };
type Media = (query: string) => { matches: boolean };

export function isInstalledApp(host: StorageHost = globalThis.navigator ?? {}, media: Media | undefined = globalThis.matchMedia): boolean {
  return media?.("(display-mode: standalone)").matches === true || host.standalone === true;
}

/** Asks once a computer is paired; true when the browser keeps this origin's storage. */
export async function keepStorage(host: StorageHost = globalThis.navigator ?? {}, isInstalled = isInstalledApp(host)): Promise<boolean> {
  if (!isInstalled || !host.storage?.persist) return false;
  return host.storage.persist().catch(() => false);
}
