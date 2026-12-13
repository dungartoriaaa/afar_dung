// Message shapes on the native port (docs/chrome-link.md, "Extension <-> native
// host") and between the toolbar popup and the service worker.
import { isBuildId } from "./build-id";
import type { TabGroupColor } from "./chrome-api";

export const NATIVE_HOST = "dev.afar.chrome";

/**
 * `devtools-off`: the step needs full DevTools access, which the person turned off in the popup.
 * `no-file-access`: an upload needs "Allow access to file URLs", which is off for the extension.
 */
export type ErrorCode = "not-allowed" | "devtools-off" | "no-file-access" | "bad-request" | "unknown-method" | "not-found" | "failed";

export type EventName = "stop" | "handover" | "tabClosed" | "detached" | "userInput" | "settings" | "careful";

export interface CallMessage {
  type: "call";
  id: number;
  method: string;
  params?: unknown;
}

export type HostBound =
  | { type: "hello"; instanceId: string; extensionVersion: string; userAgent: string; buildId: string; methods: string[] }
  | { type: "result"; id: number; result: unknown }
  | { type: "error"; id: number; error: { code: ErrorCode; message: string } }
  | { type: "event"; event: EventName; data: Record<string, unknown> };

export function isCall(message: unknown): message is CallMessage {
  if (typeof message !== "object" || message === null) return false;
  const m = message as Record<string, unknown>;
  return m.type === "call" && Number.isSafeInteger(m.id) && typeof m.method === "string";
}

/** The helper carries another build of the extension: reload once to run it. Not a call; no answer. */
export interface ReloadMessage {
  type: "reload";
  buildId: string;
}

export function isReload(message: unknown): message is ReloadMessage {
  if (typeof message !== "object" || message === null) return false;
  const m = message as Record<string, unknown>;
  return m.type === "reload" && isBuildId(m.buildId);
}

export type PopupRequest =
  | { kind: "state"; tabId?: number }
  | { kind: "handover"; tabId: number; sessionId?: string }
  | { kind: "stop"; tabId?: number }
  | { kind: "devtools"; on: boolean; tabId?: number }
  | { kind: "careful"; on: boolean; tabId?: number }
  /** Forget one "Always allow": a site, or a kind of click on a host. */
  | { kind: "forget"; site?: string; action?: string; host?: string; tabId?: number };

export interface PopupSession {
  id: string;
  title: string;
  color: TabGroupColor;
  tabs: number;
}

export interface PopupState {
  /** The native port to Afar's helper is open. */
  connected: boolean;
  sessions: PopupSession[];
  /** How many of the person's own tabs a session is using now. */
  borrowed: number;
  /** The person's "Full DevTools access" switch. */
  fullDevtools: boolean;
  /** Careful mode and the "Always allow" answers it keeps in this profile. */
  careful: { on: boolean; sites: string[]; actions: { kind: string; host: string }[] };
  tab?: { tabId: number; web: boolean; handedOver: boolean; borrowed: boolean; controlled: boolean; paused: boolean };
}

export function isPopupRequest(message: unknown): message is PopupRequest {
  if (typeof message !== "object" || message === null) return false;
  const m = message as Record<string, unknown>;
  if (m.kind === "state" || m.kind === "stop") return m.tabId === undefined || Number.isSafeInteger(m.tabId);
  if (m.kind === "devtools" || m.kind === "careful") return typeof m.on === "boolean" && (m.tabId === undefined || Number.isSafeInteger(m.tabId));
  if (m.kind === "forget") {
    const isSite = typeof m.site === "string" && m.action === undefined && m.host === undefined;
    const isAction = m.site === undefined && typeof m.action === "string" && typeof m.host === "string";
    return (isSite || isAction) && (m.tabId === undefined || Number.isSafeInteger(m.tabId));
  }
  if (m.kind === "handover") {
    return Number.isSafeInteger(m.tabId) && (m.sessionId === undefined || typeof m.sessionId === "string");
  }
  return false;
}
