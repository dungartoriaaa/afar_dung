// The phone's one IndexedDB database. Keys stay non-extractable CryptoKeys here
// (structured clone keeps them); the thread cache lets a reopened app paint at once.
const NAME = "afar";
const VERSION = 2;

export const COMPUTERS = "computers";
export const CACHE = "cache";

/** How long one open of the database may go unanswered before it is asked again. */
export const OPEN_WAIT_MS = 2_500;
/** Opens tried before the store is called unavailable. */
export const OPEN_TRIES = 3;

/** The database did not answer at all: the app says so and offers a reload, never a blank page or a pairing screen. */
export class StorageTimeout extends Error {
  constructor() {
    super("The browser's storage for Afar did not open");
    this.name = "StorageTimeout";
  }
}

let opening: Promise<IDBDatabase> | undefined;

function open(): Promise<IDBDatabase> {
  // Asked inside a promise, so a browser without IndexedDB rejects rather than throws.
  opening ??= Promise.resolve().then(() => openDatabase(indexedDB)).catch(error => {
    opening = undefined;
    throw error;
  });
  return opening;
}

/**
 * Opens the database, asking again when an open goes unanswered: Safari can
 * leave the first open of a page without success or error, and listing the
 * databases wakes its storage so another open goes through. The first open to
 * succeed is used and any later one is closed again; StorageTimeout when none
 * answers within `tries` waits.
 */
export function openDatabase(factory: IDBFactory, waitMs = OPEN_WAIT_MS, tries = OPEN_TRIES): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let done = false;
    let started = 0;
    let failed = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (outcome: IDBDatabase | Error) => {
      done = true;
      clearTimeout(timer);
      if (outcome instanceof Error) reject(outcome);
      else resolve(outcome);
    };
    const attempt = () => {
      started++;
      const request = factory.open(NAME, VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(COMPUTERS)) db.createObjectStore(COMPUTERS, { keyPath: "room" });
        if (!db.objectStoreNames.contains(CACHE)) db.createObjectStore(CACHE);
      };
      request.onsuccess = () => {
        if (done) request.result.close();
        else finish(request.result);
      };
      request.onerror = () => {
        failed++;
        // An open that fails says why; the store is refused only once every open asked so far failed.
        if (!done && failed === started) finish(request.error ?? new Error("The browser's storage for Afar could not open"));
      };
      timer = setTimeout(() => {
        if (done) return;
        if (started >= tries) return finish(new StorageTimeout());
        void (factory as IDBFactory & { databases?: () => Promise<unknown> }).databases?.().catch(() => undefined);
        attempt();
      }, waitMs);
    };
    attempt();
  });
}

export function run<T>(store: string, mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    db =>
      new Promise<T>((resolve, reject) => {
        const request = act(db.transaction(store, mode).objectStore(store));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      }),
  );
}

/** Several changes to one store in one transaction: done once it commits, so all of them are kept or none. */
export function write(store: string, act: (store: IDBObjectStore) => void): Promise<void> {
  return open().then(
    db =>
      new Promise<void>((resolve, reject) => {
        const transaction = db.transaction(store, "readwrite");
        act(transaction.objectStore(store));
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      }),
  );
}
