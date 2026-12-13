// The app on plain http on a private network (docs/private-network.md): a
// company relay with no domain serves it on its own address. Messages stay
// end-to-end encrypted, but the page itself travels unprotected, and the
// browser keeps every https-only feature away: notifications, install, the
// camera, passkeys and offline use. The notice saying so shows once per device.

const SEEN = "afar.plainHttpSeen";

type Store = Pick<Storage, "getItem" | "setItem">;

/** Whether this page is on plain http: no secure context, so none of the https-only features. */
export function isPlainHttp(isSecure = globalThis.isSecureContext, protocol = globalThis.location?.protocol): boolean {
  return isSecure === false && protocol === "http:";
}

/** Whether the notice is still to show on this device. */
export function isNoticeDue(store: Store = localStorage, isPlain = isPlainHttp()): boolean {
  try {
    return isPlain && store.getItem(SEEN) === null;
  } catch {
    return isPlain;
  }
}

/** Closed: it stays away on this device. */
export function noticeSeen(store: Store = localStorage): void {
  try {
    store.setItem(SEEN, "1");
  } catch {
    // A full store shows it again next time, which is harmless.
  }
}
