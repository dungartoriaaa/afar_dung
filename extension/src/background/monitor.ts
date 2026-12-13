// What DevTools would show for a tab Claude uses: its console (console calls,
// uncaught errors, the browser's log entries) and its network requests, read
// from chrome.debugger events while the tab is attached and only with the
// person's "Full DevTools access" switch on. Memory stays bounded: the last
// ENTRIES_MAX of each per tab, for at most TABS_MAX tabs, text and headers
// cut; response bodies are asked of Chrome when wanted, never kept here.
// A new page in the tab clears both, as DevTools does by default, so one
// page's log never carries over to the next site.
import type { Settings } from "./settings";

export const ENTRIES_MAX = 500;
export const TABS_MAX = 8;
export const TEXT_MAX = 2_000;
const URL_MAX = 2_000;
const HEADER_CHARS_MAX = 4_000;
const STACK_LINES = 5;

export type Level = "error" | "warning" | "info" | "log" | "debug";

/** DevTools' level filter: Errors, Warnings, Info (with log), Verbose. */
const RANK: Record<Level, number> = { error: 0, warning: 1, info: 2, log: 2, debug: 3 };

export interface ConsoleEntry {
  level: Level;
  /** `console`, `exception`, or the browser log's source (`network`, `violation`, `security`, ...). */
  source: string;
  text: string;
  url?: string;
  /** 1-based, as an editor shows them. */
  line?: number;
  column?: number;
  /** Milliseconds since the epoch. */
  time: number;
}

export interface NetworkEntry {
  requestId: string;
  method: string;
  url: string;
  /** Chrome's resource type: Document, XHR, Fetch, Script, Image, ... */
  type?: string;
  status?: number;
  statusText?: string;
  mimeType?: string;
  /** Why it failed: Chrome's error text, `canceled`, or `blocked: <reason>`. */
  failed?: string;
  fromCache?: boolean;
  /** Milliseconds since the epoch. */
  start: number;
  /** Milliseconds from sending to the last byte or the failure. */
  duration?: number;
  /** Bytes on the wire, headers included. */
  transferred?: number;
  /** Bytes of the body as the page got it, decoded. */
  size?: number;
  done: boolean;
  loaderId?: string;
  /** Credential values redacted (redactHeaders). */
  requestHeaders?: Record<string, string>;
  responseHeaders?: Record<string, string>;
}

/** What a list of requests gives: headers only come with one request's details. */
export type NetworkSummary = Omit<NetworkEntry, "requestHeaders" | "responseHeaders" | "loaderId">;

interface TabLog {
  console: ConsoleEntry[];
  network: NetworkEntry[];
  byId: Map<string, NetworkEntry>;
  /** Each request's monotonic start, seconds, for its duration. */
  sentAt: Map<string, number>;
  redirects: number;
}

type Params = Record<string, unknown>;

export const MONITOR_COMMANDS: readonly (readonly [string, object])[] = [
  ["Log.enable", {}],
  ["Network.enable", {}],
];

export class DevtoolsMonitor {
  /** In order of last use: the oldest goes first past TABS_MAX. */
  private readonly logs = new Map<number, TabLog>();

  constructor(private readonly settings: Settings) {}

  /** Right after attaching, before Runtime.enable: Chrome replays the page's console then, so the old copy goes. */
  attaching(tabId: number): void {
    if (!this.settings.fullDevtools) return;
    this.log(tabId).console = [];
  }

  /** Sent after attaching, with the switch on: Log.enable replays the browser's entries too. */
  commands(): readonly (readonly [string, object])[] {
    return this.settings.fullDevtools ? MONITOR_COMMANDS : [];
  }

  onEvent(tabId: number | undefined, method: string, params: unknown): void {
    if (tabId === undefined || !this.settings.fullDevtools) return;
    const log = this.logs.get(tabId);
    if (!log) return;
    const p = (params ?? {}) as Params;
    switch (method) {
      case "Runtime.consoleAPICalled":
        return push(log.console, consoleCall(p));
      case "Runtime.exceptionThrown":
        return push(log.console, exception(p));
      case "Log.entryAdded":
        return push(log.console, logEntry(p));
      case "Page.frameNavigated":
        return newPage(log, p);
      default:
        if (method.startsWith("Network.")) onNetwork(log, method, p);
    }
  }

  /** The tab's console, newest last: entries at `level` or more severe, the last `limit`. */
  console(tabId: number, level: Level = "debug", limit = 50): { entries: ConsoleEntry[]; total: number } {
    const all = this.logs.get(tabId)?.console ?? [];
    const kept = all.filter((entry) => RANK[entry.level] <= RANK[level]);
    return { entries: kept.slice(-limit), total: kept.length };
  }

  /** The tab's requests, newest last, filtered by URL text and status, without headers. */
  network(tabId: number, filter: { url?: string; status?: string }, limit = 50): { requests: NetworkSummary[]; total: number } {
    const all = this.logs.get(tabId)?.network ?? [];
    const text = filter.url?.toLowerCase();
    const kept = all.filter((entry) => (!text || entry.url.toLowerCase().includes(text)) && statusMatches(entry, filter.status));
    return { requests: kept.slice(-limit).map(summary), total: kept.length };
  }

  /** One request with its headers. */
  request(tabId: number, requestId: string): NetworkEntry | undefined {
    return this.logs.get(tabId)?.byId.get(requestId);
  }

  forget(tabId: number): void {
    this.logs.delete(tabId);
  }

  /** The switch went off: nothing kept. */
  clear(): void {
    this.logs.clear();
  }

  private log(tabId: number): TabLog {
    let log = this.logs.get(tabId);
    if (log) this.logs.delete(tabId);
    else log = { console: [], network: [], byId: new Map(), sentAt: new Map(), redirects: 0 };
    this.logs.set(tabId, log);
    if (this.logs.size > TABS_MAX) this.logs.delete(this.logs.keys().next().value as number);
    return log;
  }
}

/** Status filter: `404`, `4xx`, `5xx`, `failed`, or `errors` (4xx, 5xx and failed). */
export function isStatusFilter(value: unknown): value is string {
  return typeof value === "string" && /^(?:[1-5]\d\d|[1-5]xx|failed|errors)$/i.test(value);
}

function statusMatches(entry: NetworkEntry, filter: string | undefined): boolean {
  if (!filter) return true;
  const wanted = filter.toLowerCase();
  if (wanted === "failed") return entry.failed !== undefined;
  if (wanted === "errors") return entry.failed !== undefined || (entry.status ?? 0) >= 400;
  if (entry.status === undefined) return false;
  if (wanted.endsWith("xx")) return Math.floor(entry.status / 100) === Number(wanted[0]);
  return entry.status === Number(wanted);
}

function summary({ requestHeaders: _q, responseHeaders: _r, loaderId: _l, ...rest }: NetworkEntry): NetworkSummary {
  return rest;
}

function push<T>(list: T[], entry: T): void {
  list.push(entry);
  if (list.length > ENTRIES_MAX) list.splice(0, list.length - ENTRIES_MAX);
}

/** A new document in the main frame: its log starts over, keeping the requests of the new page itself. */
function newPage(log: TabLog, p: Params): void {
  const frame = (p.frame ?? {}) as Params;
  if (frame.parentId !== undefined) return;
  log.console = [];
  log.network = log.network.filter((entry) => entry.loaderId !== undefined && entry.loaderId === frame.loaderId);
  log.byId = new Map(log.network.map((entry) => [entry.requestId, entry]));
  for (const id of log.sentAt.keys()) if (!log.byId.has(id)) log.sentAt.delete(id);
}

const LEVELS: Record<string, Level> = {
  error: "error",
  assert: "error",
  warning: "warning",
  info: "info",
  debug: "debug",
  verbose: "debug",
};

function consoleCall(p: Params): ConsoleEntry {
  const type = String(p.type ?? "log");
  const args = Array.isArray(p.args) ? (p.args as Params[]) : [];
  const text = type === "clear" ? "console.clear() was called" : formatArgs(args);
  return { level: LEVELS[type] ?? "log", source: "console", text: cut(text, TEXT_MAX), ...where(p.stackTrace), time: time(p.timestamp) };
}

function exception(p: Params): ConsoleEntry {
  const details = (p.exceptionDetails ?? {}) as Params;
  const thrown = details.exception as Params | undefined;
  const described = typeof thrown?.description === "string" ? thrown.description : undefined;
  const text = described ?? (typeof details.text === "string" ? details.text : "Uncaught error");
  const place = where(details.stackTrace) ?? {};
  const url = typeof details.url === "string" && details.url ? details.url : place.url;
  return {
    level: "error",
    source: "exception",
    text: cut(stackCut(text), TEXT_MAX),
    ...(url && { url: cut(url, URL_MAX) }),
    ...lineOf(details.lineNumber, details.columnNumber, place),
    time: time(p.timestamp),
  };
}

function logEntry(p: Params): ConsoleEntry {
  const entry = (p.entry ?? {}) as Params;
  const url = typeof entry.url === "string" && entry.url ? cut(entry.url, URL_MAX) : undefined;
  return {
    level: LEVELS[String(entry.level)] ?? "info",
    source: typeof entry.source === "string" ? entry.source : "other",
    text: cut(String(entry.text ?? ""), TEXT_MAX),
    ...(url && { url }),
    ...lineOf(entry.lineNumber, undefined, {}),
    time: time(entry.timestamp),
  };
}

/** A console call's arguments as DevTools prints them on one line: %s, %d, %i, %f, %o, %O and %c handled. */
function formatArgs(args: Params[]): string {
  const rest = [...args];
  const first = rest[0];
  let head = "";
  if (first?.type === "string" && typeof first.value === "string" && first.value.includes("%")) {
    rest.shift();
    head = first.value.replace(/%([sdifoOc%])/g, (all, spec: string) => {
      if (spec === "%") return "%";
      const arg = rest.shift();
      if (!arg) return all;
      if (spec === "c") return "";
      if (spec === "d" || spec === "i") return String(Math.trunc(Number(arg.value ?? arg.description)));
      if (spec === "f") return String(Number(arg.value ?? arg.description));
      return valueText(arg);
    });
  }
  return [head, ...rest.map(valueText)].filter((part, i) => i > 0 || part !== "").join(" ");
}

/** One remote object as text: its value, else its preview, else its description. */
function valueText(arg: Params): string {
  if (arg.type === "string") return String(arg.value ?? "");
  if (arg.unserializableValue !== undefined) return String(arg.unserializableValue);
  if (arg.type === "undefined") return "undefined";
  if (arg.value !== undefined && (arg.type !== "object" || arg.value === null)) return JSON.stringify(arg.value);
  const preview = arg.preview as Params | undefined;
  if (preview && Array.isArray(preview.properties)) {
    const isArray = preview.subtype === "array";
    const parts = (preview.properties as Params[]).map((prop) => (isArray ? String(prop.value) : `${String(prop.name)}: ${String(prop.value)}`));
    if (preview.overflow === true) parts.push("…");
    const body = parts.join(", ");
    return isArray ? `[${body}]` : `${arg.className && arg.className !== "Object" ? `${String(arg.className)} ` : ""}{${body}}`;
  }
  return typeof arg.description === "string" ? stackCut(arg.description) : String(arg.className ?? arg.type ?? "");
}

/** An error's message with the first lines of its stack. */
function stackCut(text: string): string {
  return text.split("\n").slice(0, STACK_LINES + 1).join("\n");
}

/** The top frame of a stack trace. */
function where(stackTrace: unknown): { url?: string; line?: number; column?: number } | undefined {
  const frames = (stackTrace as { callFrames?: Params[] } | undefined)?.callFrames;
  const top = frames?.find((frame) => typeof frame.url === "string" && frame.url !== "");
  if (!top) return undefined;
  return { url: cut(String(top.url), URL_MAX), ...lineOf(top.lineNumber, top.columnNumber, {}) };
}

/** CDP's 0-based line and column as 1-based, falling back on a stack frame's. */
function lineOf(line: unknown, column: unknown, fallback: { line?: number; column?: number }): { line?: number; column?: number } {
  if (typeof line !== "number") return { ...(fallback.line && { line: fallback.line }), ...(fallback.column && { column: fallback.column }) };
  return { line: line + 1, ...(typeof column === "number" && { column: column + 1 }) };
}

function time(timestamp: unknown): number {
  return typeof timestamp === "number" ? Math.round(timestamp) : Date.now();
}

function cut(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function onNetwork(log: TabLog, method: string, p: Params): void {
  const requestId = typeof p.requestId === "string" ? p.requestId : undefined;
  if (!requestId) return;
  if (method === "Network.requestWillBeSent") return requestSent(log, requestId, p);
  const entry = log.byId.get(requestId);
  if (!entry) return;
  switch (method) {
    case "Network.responseReceived": {
      const response = (p.response ?? {}) as Params;
      Object.assign(entry, responseFields(response));
      if (typeof p.type === "string") entry.type = p.type;
      return;
    }
    case "Network.dataReceived":
      entry.size = (entry.size ?? 0) + (typeof p.dataLength === "number" ? p.dataLength : 0);
      return;
    case "Network.requestServedFromCache":
      entry.fromCache = true;
      return;
    case "Network.loadingFinished":
      if (typeof p.encodedDataLength === "number") entry.transferred = p.encodedDataLength;
      return finish(log, entry, p);
    case "Network.loadingFailed": {
      const blocked = typeof p.blockedReason === "string" ? `blocked: ${p.blockedReason}` : undefined;
      entry.failed = blocked ?? (p.canceled === true ? "canceled" : String(p.errorText ?? "failed"));
      return finish(log, entry, p);
    }
  }
}

function requestSent(log: TabLog, requestId: string, p: Params): void {
  const request = (p.request ?? {}) as Params;
  const earlier = log.byId.get(requestId);
  const redirect = p.redirectResponse as Params | undefined;
  if (earlier && redirect) {
    // A redirect keeps the request's id: the hop that ended is kept under an id of its own.
    Object.assign(earlier, responseFields(redirect), { requestId: `${requestId}:redirect${++log.redirects}` });
    finish(log, earlier, p);
    log.byId.delete(requestId);
    log.byId.set(earlier.requestId, earlier);
  }
  const entry: NetworkEntry = {
    requestId,
    method: String(request.method ?? "GET"),
    url: cut(String(request.url ?? "") + (typeof request.urlFragment === "string" ? request.urlFragment : ""), URL_MAX),
    ...(typeof p.type === "string" && { type: p.type }),
    start: typeof p.wallTime === "number" ? Math.round(p.wallTime * 1000) : Date.now(),
    done: false,
    ...(typeof p.loaderId === "string" && { loaderId: p.loaderId }),
    requestHeaders: redactHeaders(request.headers),
  };
  if (typeof p.timestamp === "number") log.sentAt.set(requestId, p.timestamp);
  log.byId.set(requestId, entry);
  push(log.network, entry);
  // Entries pushed out of the list leave the index too.
  if (log.byId.size > ENTRIES_MAX) {
    const kept = new Set(log.network);
    for (const [id, old] of log.byId) if (!kept.has(old)) log.byId.delete(id);
  }
}

function responseFields(response: Params): Partial<NetworkEntry> {
  return {
    ...(typeof response.status === "number" && { status: response.status }),
    ...(typeof response.statusText === "string" && response.statusText && { statusText: response.statusText }),
    ...(typeof response.mimeType === "string" && response.mimeType && { mimeType: response.mimeType }),
    ...((response.fromDiskCache === true || response.fromPrefetchCache === true) && { fromCache: true }),
    responseHeaders: redactHeaders(response.headers),
  };
}

function finish(log: TabLog, entry: NetworkEntry, p: Params): void {
  entry.done = true;
  const sent = log.sentAt.get(entry.requestId.split(":redirect")[0] ?? entry.requestId);
  if (typeof sent === "number" && typeof p.timestamp === "number") entry.duration = Math.max(0, Math.round((p.timestamp - sent) * 1000));
  if (!entry.requestId.includes(":redirect")) log.sentAt.delete(entry.requestId);
}

/**
 * Headers whose values are credentials: the session cookie, a bearer token,
 * an API key. Afar's tools show that they were sent, never their values.
 */
const SECRET_HEADER = /^(?:cookie|set-cookie|authorization|proxy-authorization)$|(?:^|-)(?:api-?key|auth|token|secret|session|password|csrf|xsrf)(?:-|$)/i;

export function redactHeaders(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const out: Record<string, string> = {};
  let chars = 0;
  for (const [name, value] of Object.entries(raw as Record<string, unknown>)) {
    const text = SECRET_HEADER.test(name) ? redacted(name, String(value)) : cut(String(value), TEXT_MAX);
    chars += name.length + text.length;
    if (chars > HEADER_CHARS_MAX) {
      out["(cut)"] = "more headers left out";
      break;
    }
    out[name] = text;
  }
  return out;
}

/** The value's length in place of the value; an authorization scheme (Bearer, Basic) stays readable. */
function redacted(name: string, value: string): string {
  const scheme = /authorization$/i.test(name) ? /^([A-Za-z-]+)\s+/.exec(value) : null;
  const secret = scheme ? value.slice(scheme[0].length) : value;
  return `${scheme ? `${scheme[1]} ` : ""}(redacted by Afar, ${secret.length} characters)`;
}
