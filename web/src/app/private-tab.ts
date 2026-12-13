import { createSignal } from "solid-js";

import { isInstalledApp } from "../remote/persist";

// Safari's private browsing, Chrome's incognito and Firefox's private windows
// drop this origin's storage when the tab or window closes, the pairing keys
// with it. Afar says so at pairing, in Settings, and with the way back when it
// opens unpaired. Best effort, and never in the way: a browser that hides it
// reads as a normal tab. Chrome reports one fixed quota in both kinds of window
// since 2024, so its incognito shows only in older versions.

const GIB = 1024 ** 3;
/** Above this a Chromium quota is a disk's, whatever the heap: no incognito quota reaches it. */
const INCOGNITO_MOST = 4 * GIB;
/** What a private tab's origin-private file system answers with: Safari 17 and later, then Firefox. */
const PRIVATE_REFUSALS = ["unknown transient reason", "security error"];

export interface StorageHost {
  storage?: { getDirectory?: () => Promise<unknown>; estimate?: () => Promise<{ quota?: number }> };
  /** Chromium's script heap limit (performance.memory), which an older incognito quota stays under twice over. */
  heapLimit?: number;
  isChromium: boolean;
  isInstalled: boolean;
}

/** Whether this tab's storage goes when it closes. */
export async function isEphemeral(host: StorageHost): Promise<boolean> {
  // A Home Screen app or installed window is never private.
  if (host.isInstalled) return false;
  try {
    await host.storage?.getDirectory?.();
  } catch (error) {
    const message = (error instanceof Error ? error.message : String(error)).toLowerCase();
    if (PRIVATE_REFUSALS.some(refusal => message.includes(refusal))) return true;
  }
  if (!host.isChromium || !host.storage?.estimate) return false;
  // An older incognito keeps storage in memory, under a quota far below a disk's (a few percent of
  // the memory); a disk's is most of it, and today's fixed answer is 10 GiB.
  const quota = await host.storage.estimate().then(e => e.quota, () => undefined);
  return quota !== undefined && quota < Math.min(2 * (host.heapLimit ?? GIB), INCOGNITO_MOST);
}

function thisBrowser(): StorageHost {
  const nav = globalThis.navigator as (Navigator & { userAgentData?: { brands?: { brand: string }[] } }) | undefined;
  const memory = (globalThis.performance as (Performance & { memory?: { jsHeapSizeLimit?: number } }) | undefined)?.memory;
  return {
    ...(nav?.storage && { storage: nav.storage }),
    ...(memory?.jsHeapSizeLimit && { heapLimit: memory.jsHeapSizeLimit }),
    isChromium: nav?.userAgentData?.brands?.some(b => b.brand === "Chromium") === true,
    isInstalled: isInstalledApp(),
  };
}

const [isPrivate, setPrivate] = createSignal(false);
let isAsked = false;

/** Whether this is a private tab, as soon as the browser tells: false until then. */
export function isPrivateTab(): boolean {
  if (!isAsked) {
    isAsked = true;
    void isEphemeral(thisBrowser()).then(setPrivate, () => undefined);
  }
  return isPrivate();
}
