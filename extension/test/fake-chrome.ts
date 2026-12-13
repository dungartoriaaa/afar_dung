// An in-memory stand-in for the chrome.* APIs the extension uses: tabs,
// groups, storage, the native port and the debugger, with helpers that let a
// test play the native host, Chrome and the person.
import { FOCUS_COMMAND } from "../src/background/debugger";
import { MONITOR_COMMANDS } from "../src/background/monitor";
import { INPUT_BINDING, WATCH_COMMANDS } from "../src/background/user-input";
import type { ChromeApi, Debuggee, DebuggerTarget, MessageSender, Port, StorageArea, Tab, TabGroup, TabGroupColor } from "../src/chrome-api";

type Listener = (...args: never[]) => unknown;

export class FakeEvent<T extends Listener> {
  readonly listeners: T[] = [];
  addListener = (callback: T) => void this.listeners.push(callback);
  removeListener = (callback: T) => {
    const index = this.listeners.indexOf(callback);
    if (index >= 0) this.listeners.splice(index, 1);
  };
  fire(...args: Parameters<T>): unknown[] {
    return [...this.listeners].map((listener) => listener(...(args as never[])));
  }
}

export class FakePort implements Port {
  readonly posted: unknown[] = [];
  readonly onMessage = new FakeEvent<(message: unknown) => void>();
  readonly onDisconnect = new FakeEvent<(port: Port) => void>();
  closed = false;

  constructor(
    readonly application: string,
    private readonly chrome: FakeChrome,
  ) {}

  postMessage(message: unknown): void {
    if (this.closed) throw new Error("Attempting to use a disconnected port object");
    this.posted.push(structuredClone(message));
  }

  disconnect(): void {
    this.closed = true;
  }

  /** The host sends a message to the extension. */
  fromHost(message: unknown): void {
    this.onMessage.fire(message);
  }

  /** The host exits (or was never installed). */
  drop(error = "Native host has exited."): void {
    this.closed = true;
    this.chrome.runtime.lastError = { message: error };
    this.onDisconnect.fire(this);
    this.chrome.runtime.lastError = undefined;
  }
}

class FakeArea implements StorageArea {
  readonly data = new Map<string, unknown>();
  async get(keys: string | string[]): Promise<Record<string, unknown>> {
    const out: Record<string, unknown> = {};
    for (const key of typeof keys === "string" ? [keys] : keys) {
      if (this.data.has(key)) out[key] = structuredClone(this.data.get(key));
    }
    return out;
  }
  async set(items: Record<string, unknown>): Promise<void> {
    for (const [key, value] of Object.entries(items)) this.data.set(key, structuredClone(value));
  }
  async remove(keys: string | string[]): Promise<void> {
    for (const key of typeof keys === "string" ? [keys] : keys) this.data.delete(key);
  }
}

export class FakeChrome {
  readonly ports: FakePort[] = [];
  readonly tabMap = new Map<number, Tab & { id: number }>();
  readonly groupMap = new Map<number, TabGroup>();
  readonly attached = new Set<number>();
  readonly commands: { tabId?: number; sessionId?: string; method: string; params?: object }[] = [];
  /** What chrome.debugger.getTargets lists besides the tabs; null makes it fail. */
  targets: DebuggerTarget[] | null = [];
  /** Answers for debugger commands by method; anything else answers `{}`. */
  readonly commandResults = new Map<string, unknown>();
  badge = "";
  /** When false, tabs.update leaves the tab loading, so navigation waits out its timeout. */
  loadsComplete = true;
  /** "Allow access to file URLs" for the extension; off, as Chrome starts it. */
  fileAccess = false;
  /** When true, every native port drops at once, as Chrome does while the host is not registered. */
  hostMissing = false;
  /** How many times the extension called chrome.runtime.reload. */
  reloads = 0;
  private nextTab = 100;
  private nextGroup = 500;

  readonly runtime = {
    id: "fake-extension-id",
    lastError: undefined as { message?: string } | undefined,
    getManifest: () => ({ version: "0.1.0" }),
    connectNative: (application: string): Port => {
      const port = new FakePort(application, this);
      this.ports.push(port);
      if (this.hostMissing) queueMicrotask(() => port.drop("Specified native messaging host not found."));
      return port;
    },
    reload: (): void => void (this.reloads += 1),
    sendMessage: async (): Promise<unknown> => undefined,
    onMessage: new FakeEvent<(message: unknown, sender: MessageSender, sendResponse: (response?: unknown) => void) => boolean | undefined>(),
    onStartup: new FakeEvent<() => void>(),
    onInstalled: new FakeEvent<() => void>(),
  };

  readonly storage = { local: new FakeArea(), session: new FakeArea() };

  readonly tabs = {
    query: async (query: { active?: boolean; currentWindow?: boolean; groupId?: number; windowId?: number }): Promise<Tab[]> =>
      [...this.tabMap.values()]
        .filter(
          (tab) =>
            (query.groupId === undefined || tab.groupId === query.groupId) &&
            (query.active === undefined || tab.active === query.active) &&
            (query.windowId === undefined || tab.windowId === query.windowId),
        )
        .map((tab) => ({ ...tab })),
    get: async (tabId: number): Promise<Tab> => ({ ...this.mustTab(tabId) }),
    create: async ({ url, active, windowId }: { url: string; active?: boolean; windowId?: number }): Promise<Tab> => {
      const tab = this.addTab({ url, active: false, windowId: windowId ?? 1 });
      // Chrome tells of the switch before it answers, so before Claude knows the new tab's id.
      if (active ?? true) this.activate(tab);
      return { ...tab };
    },
    update: async (tabId: number, { url, active }: { url?: string; active?: boolean }): Promise<Tab | undefined> => {
      const tab = this.mustTab(tabId);
      if (active) this.activate(tab);
      if (url === undefined) return { ...tab };
      tab.url = url;
      queueMicrotask(() => {
        this.tabs.onUpdated.fire(tabId, { status: "loading", url });
        if (this.loadsComplete) queueMicrotask(() => this.tabs.onUpdated.fire(tabId, { status: "complete" }));
      });
      return { ...tab };
    },
    remove: async (tabId: number): Promise<void> => {
      this.mustTab(tabId);
      this.closeTab(tabId);
    },
    group: async ({ tabIds, groupId, createProperties }: { tabIds: number | number[]; groupId?: number; createProperties?: { windowId?: number } }): Promise<number> => {
      const ids = typeof tabIds === "number" ? [tabIds] : tabIds;
      let target: TabGroup;
      if (groupId !== undefined) {
        const found = this.groupMap.get(groupId);
        if (!found) throw new Error(`No group with id: ${groupId}.`);
        target = found;
      } else {
        target = { id: this.nextGroup++, windowId: createProperties?.windowId ?? this.mustTab(ids[0] ?? -1).windowId, color: "grey" };
        this.groupMap.set(target.id, target);
      }
      for (const id of ids) {
        const tab = this.mustTab(id);
        tab.groupId = target.id;
        tab.windowId = target.windowId;
      }
      this.dropEmptyGroups();
      return target.id;
    },
    ungroup: async (tabIds: number | number[]): Promise<void> => {
      for (const id of typeof tabIds === "number" ? [tabIds] : tabIds) this.mustTab(id).groupId = -1;
      this.dropEmptyGroups();
    },
    onUpdated: new FakeEvent<(tabId: number, changeInfo: { status?: string; url?: string }) => void>(),
    onRemoved: new FakeEvent<(tabId: number) => void>(),
    onActivated: new FakeEvent<(activeInfo: { tabId: number; windowId: number }) => void>(),
  };

  readonly tabGroups = {
    get: async (groupId: number): Promise<TabGroup> => {
      const group = this.groupMap.get(groupId);
      if (!group) throw new Error(`No group with id: ${groupId}.`);
      return { ...group };
    },
    update: async (groupId: number, properties: { title?: string; color?: TabGroupColor }): Promise<unknown> => {
      const group = this.groupMap.get(groupId);
      if (!group) throw new Error(`No group with id: ${groupId}.`);
      Object.assign(group, properties);
      return { ...group };
    },
  };

  /** Windows brought to the front, in order. */
  readonly focusedWindows: number[] = [];
  /** The window with the computer's focus; -1 while the person is in another app. */
  focusedWindow = 1;
  /** The Chrome window that had the focus last. */
  lastFocusedWindow = 1;

  readonly windows = {
    create: async ({ url }: { url: string }): Promise<{ tabs?: Tab[] }> => ({ tabs: [{ ...this.addTab({ url, active: true, windowId: 2 }) }] }),
    update: async (windowId: number, { focused }: { focused?: boolean }): Promise<unknown> => {
      if (focused) {
        this.focusedWindows.push(windowId);
        this.focus(windowId);
      }
      return {};
    },
    getLastFocused: async ({ populate }: { populate?: boolean } = {}): Promise<{ id?: number; focused: boolean; tabs?: Tab[] }> => ({
      id: this.lastFocusedWindow,
      focused: this.focusedWindow === this.lastFocusedWindow,
      ...(populate && { tabs: [...this.tabMap.values()].filter((tab) => tab.windowId === this.lastFocusedWindow).map((tab) => ({ ...tab })) }),
    }),
    onFocusChanged: new FakeEvent<(windowId: number) => void>(),
  };

  readonly debugger = {
    attach: async ({ tabId }: Debuggee, version: string): Promise<void> => {
      if (version !== "1.3") throw new Error("Unsupported protocol version");
      if (tabId === undefined || this.attached.has(tabId)) throw new Error("Another debugger is already attached");
      this.mustTab(tabId);
      this.attached.add(tabId);
    },
    detach: async ({ tabId }: Debuggee): Promise<void> => {
      if (tabId === undefined || !this.attached.delete(tabId)) throw new Error("Debugger is not attached");
    },
    sendCommand: async ({ tabId, sessionId }: Debuggee, method: string, params?: object): Promise<unknown> => {
      if (tabId === undefined || !this.attached.has(tabId)) throw new Error("Debugger is not attached");
      this.commands.push({ tabId, ...(sessionId !== undefined && { sessionId }), method, params });
      const result = this.commandResults.get(method);
      if (result instanceof Error) throw result;
      return result ?? {};
    },
    getTargets: async (): Promise<DebuggerTarget[]> => {
      if (!this.targets) throw new Error("getTargets failed");
      const tabs = [...this.tabMap.values()].map((tab) => ({ id: `page-${tab.id}`, type: "page", url: tab.url ?? "", tabId: tab.id }));
      return [...tabs, ...this.targets];
    },
    onDetach: new FakeEvent<(source: Debuggee, reason: string) => void>(),
    onEvent: new FakeEvent<(source: Debuggee, method: string, params?: object) => void>(),
  };

  /** Debugger commands the host asked for, leaving out the extension's own setup (input listener, DevTools log) and held requests (Fetch, children). */
  get relayed(): { tabId?: number; method: string; params?: object }[] {
    return this.commands.filter(
      (command) =>
        !command.method.startsWith("Fetch.") &&
        !command.method.startsWith("Target.") &&
        command.sessionId === undefined &&
        command.method !== FOCUS_COMMAND[0] &&
        ![...WATCH_COMMANDS, ...MONITOR_COMMANDS].some(([, params]) => params === command.params),
    );
  }

  /** The extension's Fetch commands to one tab (held requests). */
  fetchCommands(tabId: number): { method: string; params?: object }[] {
    return this.commands.filter((c) => c.tabId === tabId && c.method.startsWith("Fetch.")).map(({ method, params }) => ({ method, params }));
  }

  /** The DevTools log's setup commands sent to one tab. */
  monitorCommands(tabId: number): string[] {
    return this.commands.filter((c) => c.tabId === tabId && MONITOR_COMMANDS.some(([, p]) => p === c.params)).map((c) => c.method);
  }

  /** Chrome sends a CDP event from a tab, or from one of its children. */
  cdpEvent(tabId: number, method: string, params: object, sessionId?: string): void {
    this.debugger.onEvent.fire({ tabId, ...(sessionId !== undefined && { sessionId }) }, method, params);
  }

  /** The extension's own setup commands, in order, for one tab. */
  watchCommands(tabId: number): string[] {
    return this.commands.filter((c) => c.tabId === tabId && WATCH_COMMANDS.some(([, p]) => p === c.params)).map((c) => c.method);
  }

  /** The person switches to a tab of theirs, which comes to the front of its window. */
  personActivates(tabId: number): void {
    this.activate(this.mustTab(tabId));
  }

  /** The person moves to a Chrome window, or to another app (-1). */
  personFocuses(windowId: number): void {
    this.focus(windowId);
  }

  /** The person clicks in a tab: the page-side listener calls its binding. */
  personInput(tabId: number, name = INPUT_BINDING): void {
    this.debugger.onEvent.fire({ tabId }, "Runtime.bindingCalled", { name, payload: "pointerdown", executionContextId: 3 });
  }

  readonly extension = { isAllowedFileSchemeAccess: async (): Promise<boolean> => this.fileAccess };

  readonly action = {
    setBadgeText: async ({ text }: { text: string }): Promise<void> => void (this.badge = text),
    setBadgeBackgroundColor: async (): Promise<void> => undefined,
  };

  readonly i18n = { getMessage: (name: string) => name };

  get api(): ChromeApi {
    return this as unknown as ChromeApi;
  }

  /** The person's own tab. */
  addTab(partial: Partial<Tab> & { url: string }): Tab & { id: number } {
    const tab = { id: this.nextTab++, windowId: 1, active: false, groupId: -1, title: "", ...partial };
    this.tabMap.set(tab.id, tab);
    return tab;
  }

  /** The person makes a tab group of their own. */
  addGroup(tabIds: number[]): number {
    const id = this.nextGroup++;
    this.groupMap.set(id, { id, windowId: 1, color: "grey" });
    for (const tabId of tabIds) this.mustTab(tabId).groupId = id;
    return id;
  }

  /** The person (or Chrome) closes a tab. */
  closeTab(tabId: number): void {
    this.tabMap.delete(tabId);
    this.dropEmptyGroups();
    if (this.attached.delete(tabId)) this.debugger.onDetach.fire({ tabId }, "target_closed");
    this.tabs.onRemoved.fire(tabId);
  }

  /** The person presses Cancel on Chrome's debugging bar. */
  cancelDebugging(tabId: number): void {
    this.attached.delete(tabId);
    this.debugger.onDetach.fire({ tabId }, "canceled_by_user");
  }

  /** A message from the popup (or another sender) and the worker's answer. */
  async message(message: unknown, sender: MessageSender = { id: this.runtime.id }): Promise<unknown> {
    return new Promise((resolve) => {
      const kept = this.runtime.onMessage.fire(message, sender, resolve);
      if (!kept.includes(true)) resolve("no answer");
    });
  }

  get port(): FakePort {
    const port = this.ports.at(-1);
    if (!port) throw new Error("no native port");
    return port;
  }

  /** The tab comes to the front of its window; Chrome tells when that changed which tab is. */
  private activate(tab: Tab & { id: number }): void {
    if (tab.active) return;
    for (const other of this.tabMap.values()) if (other.windowId === tab.windowId) other.active = false;
    tab.active = true;
    this.tabs.onActivated.fire({ tabId: tab.id, windowId: tab.windowId });
  }

  private focus(windowId: number): void {
    if (windowId === this.focusedWindow) return;
    this.focusedWindow = windowId;
    if (windowId !== -1) this.lastFocusedWindow = windowId;
    this.windows.onFocusChanged.fire(windowId);
  }

  private mustTab(tabId: number): Tab & { id: number } {
    const tab = this.tabMap.get(tabId);
    if (!tab) throw new Error(`No tab with id: ${tabId}.`);
    return tab;
  }

  private dropEmptyGroups(): void {
    for (const id of this.groupMap.keys()) {
      if (![...this.tabMap.values()].some((tab) => tab.groupId === id)) this.groupMap.delete(id);
    }
  }
}
