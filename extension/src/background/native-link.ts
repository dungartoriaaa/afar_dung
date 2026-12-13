// The native port to afar-core. The open port keeps the MV3 service worker
// alive (Chrome 105+); when the host exits, the link reconnects with a capped
// backoff, and says hello first on every connect: which build this is and the
// methods it serves, so the helper can tell an extension older than itself.
import { BUILD_ID } from "../build-id";
import type { ChromeApi, Port } from "../chrome-api";
import { type EventName, type HostBound, isCall, isReload, NATIVE_HOST } from "../messages";
import { CallError, errorText, type Method, type Params } from "./methods";

export const BACKOFF_MS = [1_000, 2_000, 4_000, 8_000, 16_000, 30_000];
/** A connection that lasted this long was real, so the next retry starts fast again. */
export const STABLE_MS = 10_000;
/** A missing host drops the port within milliseconds; wait this long before saying "connected". */
export const SETTLE_MS = 300;
/**
 * Chrome drops the port on a message to the host of 64 MiB or more (UTF-8):
 * a result past this many characters is refused instead, so a large DevTools
 * answer cannot cut the link.
 */
export const RESULT_MAX_CHARS = 16 * 1024 * 1024;

export interface LinkOptions {
  chrome: ChromeApi;
  methods: Map<string, Method>;
  instanceId: () => Promise<string>;
  userAgent: string;
  /** The helper's `reload`: run the build it carries (./reload.ts). */
  reload: (buildId: string) => Promise<unknown>;
}

export class NativeLink {
  private port: Port | null = null;
  private openedAt = 0;
  private attempt = 0;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private connecting = false;

  constructor(private readonly options: LinkOptions) {}

  get connected(): boolean {
    return this.port !== null;
  }

  /** Connected, once a just-opened port had the time a missing host needs to fail. */
  async settled(): Promise<boolean> {
    const age = Date.now() - this.openedAt;
    if (this.port && age < SETTLE_MS) await new Promise((resolve) => setTimeout(resolve, SETTLE_MS - age));
    return this.connected;
  }

  async connect(): Promise<void> {
    if (this.port || this.connecting) return;
    this.clearRetry();
    this.connecting = true;
    try {
      const { chrome, userAgent } = this.options;
      const instanceId = await this.options.instanceId();
      const port = chrome.runtime.connectNative(NATIVE_HOST);
      this.port = port;
      this.openedAt = Date.now();
      port.onMessage.addListener((message) => void this.onMessage(port, message));
      port.onDisconnect.addListener(() => this.onDisconnect(port));
      const methods = [...this.options.methods.keys()].sort();
      const extensionVersion = chrome.runtime.getManifest().version;
      this.post(port, { type: "hello", instanceId, extensionVersion, userAgent, buildId: BUILD_ID, methods });
    } finally {
      this.connecting = false;
    }
  }

  emit(event: EventName, data: Record<string, unknown>): void {
    if (this.port) this.post(this.port, { type: "event", event, data });
  }

  private onDisconnect(port: Port): void {
    // Reading lastError keeps Chrome from logging "Unchecked runtime.lastError"
    // when the host is not installed.
    void this.options.chrome.runtime.lastError;
    if (this.port !== port) return;
    this.port = null;
    if (Date.now() - this.openedAt >= STABLE_MS) this.attempt = 0;
    const delay = BACKOFF_MS[Math.min(this.attempt, BACKOFF_MS.length - 1)];
    this.attempt += 1;
    this.retry = setTimeout(() => {
      this.retry = null;
      void this.connect();
    }, delay);
  }

  private async onMessage(port: Port, message: unknown): Promise<void> {
    if (isReload(message)) {
      await this.options.reload(message.buildId).catch(() => undefined);
      return;
    }
    if (!isCall(message)) return;
    const { id } = message;
    try {
      const method = this.options.methods.get(message.method);
      if (!method) throw new CallError("unknown-method", `no method ${message.method}`);
      const params = message.params ?? {};
      if (typeof params !== "object" || params === null || Array.isArray(params)) {
        throw new CallError("bad-request", "params must be an object");
      }
      const result = await method(params as Params);
      if ((JSON.stringify(result ?? null) ?? "").length > RESULT_MAX_CHARS) {
        throw new CallError("failed", "the answer is too large for Chrome's link to Afar's helper (over 16 MiB); ask for less at a time");
      }
      this.post(port, { type: "result", id, result });
    } catch (error) {
      const code = error instanceof CallError ? error.code : "failed";
      this.post(port, { type: "error", id, error: { code, message: errorText(error) } });
    }
  }

  private post(port: Port, message: HostBound): void {
    try {
      port.postMessage(message);
    } catch {
      // The port closed while a call was running; onDisconnect handles the rest.
    }
  }

  private clearRetry(): void {
    if (this.retry !== null) clearTimeout(this.retry);
    this.retry = null;
  }
}
