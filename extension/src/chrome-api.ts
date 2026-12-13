// The slice of the extension APIs Afar Browser Link uses, typed by hand so the
// package needs no @types/chrome. Tests pass a fake with the same shape.

export interface ChromeEvent<T extends (...args: never[]) => unknown> {
  addListener(callback: T): void;
  removeListener(callback: T): void;
}

export interface Port {
  postMessage(message: unknown): void;
  disconnect(): void;
  onMessage: ChromeEvent<(message: unknown) => void>;
  onDisconnect: ChromeEvent<(port: Port) => void>;
}

export interface Tab {
  id?: number;
  windowId: number;
  url?: string;
  title?: string;
  active: boolean;
  groupId: number;
  /** When the tab was last switched to, in ms since the epoch (Chrome 121 and later). */
  lastAccessed?: number;
}

export type TabGroupColor = "grey" | "blue" | "red" | "yellow" | "green" | "pink" | "purple" | "cyan" | "orange";

export interface TabGroup {
  id: number;
  windowId: number;
  title?: string;
  color: TabGroupColor;
}

export interface Debuggee {
  tabId?: number;
  /** A child target of the tab (a frame in its own process, a worker), auto-attached with `flatten` (Chrome 125). */
  sessionId?: string;
}

/** A target as chrome.debugger.getTargets lists it; service and shared workers are both `worker`. */
export interface DebuggerTarget {
  id: string;
  type: string;
  url: string;
  tabId?: number;
}

export interface MessageSender {
  id?: string;
  tab?: Tab;
}

export interface StorageArea {
  get(keys: string | string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}

export interface ChromeApi {
  runtime: {
    id: string;
    lastError?: { message?: string };
    getManifest(): { version: string };
    connectNative(application: string): Port;
    /** Restarts the extension from its folder, so an unpacked one runs the files there now. */
    reload(): void;
    sendMessage(message: unknown): Promise<unknown>;
    onMessage: ChromeEvent<
      (message: unknown, sender: MessageSender, sendResponse: (response?: unknown) => void) => boolean | undefined
    >;
    onStartup: ChromeEvent<() => void>;
    onInstalled: ChromeEvent<() => void>;
  };
  storage: { local: StorageArea; session: StorageArea };
  tabs: {
    query(query: { active?: boolean; currentWindow?: boolean; groupId?: number; windowId?: number }): Promise<Tab[]>;
    get(tabId: number): Promise<Tab>;
    create(properties: { url: string; active?: boolean; windowId?: number }): Promise<Tab>;
    update(tabId: number, properties: { url?: string; active?: boolean }): Promise<Tab | undefined>;
    remove(tabId: number): Promise<void>;
    group(options: { tabIds: number | number[]; groupId?: number; createProperties?: { windowId?: number } }): Promise<number>;
    ungroup(tabIds: number | number[]): Promise<void>;
    onUpdated: ChromeEvent<(tabId: number, changeInfo: { status?: string; url?: string }) => void>;
    onRemoved: ChromeEvent<(tabId: number) => void>;
    /** Another tab came to the front of its window: the person's switch, or one Claude asked for. */
    onActivated: ChromeEvent<(activeInfo: { tabId: number; windowId: number }) => void>;
  };
  tabGroups: {
    get(groupId: number): Promise<TabGroup>;
    update(groupId: number, properties: { title?: string; color?: TabGroupColor; collapsed?: boolean }): Promise<unknown>;
  };
  windows: {
    create(properties: { url: string; focused?: boolean }): Promise<{ tabs?: Tab[] }>;
    update(windowId: number, properties: { focused?: boolean }): Promise<unknown>;
    /** `focused`: Chrome has the computer's focus now; with `populate`, the window's tabs. */
    getLastFocused(options?: { populate?: boolean }): Promise<{ id?: number; focused: boolean; tabs?: Tab[] }>;
    /** WINDOW_ID_NONE (-1) when Chrome lost the focus to another app. */
    onFocusChanged: ChromeEvent<(windowId: number) => void>;
  };
  debugger: {
    attach(target: Debuggee, requiredVersion: string): Promise<void>;
    detach(target: Debuggee): Promise<void>;
    sendCommand(target: Debuggee, method: string, params?: object): Promise<unknown>;
    getTargets(): Promise<DebuggerTarget[]>;
    onDetach: ChromeEvent<(source: Debuggee, reason: string) => void>;
    onEvent: ChromeEvent<(source: Debuggee, method: string, params?: object) => void>;
  };
  extension: {
    /** "Allow access to file URLs" on the extension's details page; uploads need it. */
    isAllowedFileSchemeAccess(): Promise<boolean>;
  };
  action: {
    setBadgeText(details: { text: string }): Promise<void>;
    setBadgeBackgroundColor(details: { color: string }): Promise<void>;
  };
  i18n: {
    getMessage(name: string, substitutions?: string | string[]): string;
  };
}

/** No tab group, as Chrome reports it in `Tab.groupId`. */
export const NO_GROUP = -1;
