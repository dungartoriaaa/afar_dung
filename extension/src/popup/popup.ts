// Toolbar popup: whether the native port to Afar's helper is open (with the
// fix when it is not), this tab and "Let Claude use this tab", the profile's
// session groups and the person's tabs Claude is using, the "Full DevTools
// access" switch, Careful mode with what it always allows, and Stop. All state
// lives in the service worker; the popup asks for it and renders what view.ts
// decides. Text comes from chrome.i18n (_locales/).
import type { ChromeApi, Tab, TabGroupColor } from "../chrome-api";
import type { PopupRequest, PopupSession, PopupState } from "../messages";
import { groupColor, host, sessionName, tabView } from "./view";

declare const chrome: ChromeApi;

/** The worker's state can change from the host side, so the popup refreshes while open. */
const REFRESH_MS = 1_500;
/** How long the copy button shows its check. */
const COPIED_MS = 1_600;

const t = (key: string, substitution?: string): string => chrome.i18n.getMessage(key, substitution) || key;
const byId = <T extends Element = HTMLElement>(id: string): T => document.getElementById(id) as unknown as T;

let tabId: number | undefined;
let activeTab: Tab | undefined;
let chosenSession: string | undefined;
/** What the lists were last built from: rebuilding them each refresh would drop keyboard focus. */
let builtChoice = "";
let builtGroups = "";
let copiedTimer: ReturnType<typeof setTimeout> | undefined;
/** The person's change to the switch is on its way to the worker. */
let switching = false;
let switchingCareful = false;
let builtRemembered = "";

function localize(): void {
  document.documentElement.lang = t("@@ui_locale").replace("_", "-");
  for (const el of document.querySelectorAll<HTMLElement>("[data-i18n]")) el.textContent = t(el.dataset.i18n ?? "");
  for (const el of document.querySelectorAll<HTMLElement>("[data-i18n-title]")) el.title = t(el.dataset.i18nTitle ?? "");
  for (const el of document.querySelectorAll<HTMLElement>("[data-i18n-label]")) {
    el.title = t(el.dataset.i18nLabel ?? "");
    el.setAttribute("aria-label", el.title);
  }
}

/** Writes only on change, so live regions announce changes and not every refresh. */
function setText(el: Element, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

function setIcon(useId: string, name: string): void {
  const use = byId<SVGUseElement>(useId);
  if (use.getAttribute("href") !== `#i-${name}`) use.setAttribute("href", `#i-${name}`);
}

function icon(name: string): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `#i-${name}`);
  svg.append(use);
  return svg;
}

function span(className: string, text: string): HTMLSpanElement {
  const el = document.createElement("span");
  el.className = className;
  el.textContent = text;
  return el;
}

async function ask(request: PopupRequest): Promise<void> {
  const state = (await chrome.runtime.sendMessage(request).catch(() => undefined)) as PopupState | undefined;
  if (state) render(state);
}

function render(state: PopupState): void {
  renderConnection(state.connected);
  renderTab(state);
  renderGroups(state.sessions, state.borrowed);
  renderDevtools(state.fullDevtools);
  renderCareful(state.careful);
}

function renderCareful(careful: PopupState["careful"]): void {
  const toggle = byId<HTMLInputElement>("careful");
  if (!switchingCareful && toggle.checked !== careful.on) toggle.checked = careful.on;
  byId("remembered").hidden = careful.sites.length + careful.actions.length === 0;
  const built = JSON.stringify([careful.sites, careful.actions]);
  if (built === builtRemembered) return;
  builtRemembered = built;
  byId("remembered-list").replaceChildren(
    ...careful.sites.map((site) => forgetRow(site, { kind: "forget", site, tabId })),
    ...careful.actions.map(({ kind, host }) => forgetRow(t(`kind_${kind}`, host), { kind: "forget", action: kind, host, tabId })),
  );
}

/** One "Always allow" with its Forget button. */
function forgetRow(name: string, request: PopupRequest): HTMLLIElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "forget";
  button.textContent = t("forget");
  button.setAttribute("aria-label", `${t("forget")}: ${name}`);
  button.addEventListener("click", () => void ask(request));
  const item = document.createElement("li");
  item.className = "row";
  item.append(icon("check-circle"), span("name", name), button);
  return item;
}

async function setCareful(on: boolean): Promise<void> {
  switchingCareful = true;
  try {
    await ask({ kind: "careful", on, tabId });
  } finally {
    switchingCareful = false;
  }
}

/** The switch follows the worker, which holds the setting; a refresh never fights a change on its way. */
function renderDevtools(on: boolean): void {
  const toggle = byId<HTMLInputElement>("devtools");
  if (!switching && toggle.checked !== on) toggle.checked = on;
}

async function setDevtools(on: boolean): Promise<void> {
  switching = true;
  try {
    await ask({ kind: "devtools", on, tabId });
  } finally {
    switching = false;
  }
}

function renderConnection(connected: boolean): void {
  const status = byId("status");
  status.dataset.state = connected ? "on" : "off";
  status.title = t(connected ? "statusConnectedHint" : "offlineTitle");
  setIcon("status-icon", connected ? "plugs-connected" : "plugs");
  setText(byId("status-text"), t(connected ? "statusConnected" : "statusOffline"));
  byId("problem").hidden = connected;
}

function renderTab(state: PopupState): void {
  const view = tabView(state);
  byId("tab").hidden = view === null;
  if (!view) return;
  byId("tab-row").dataset.tone = view.tone;
  setIcon("tab-icon", view.icon);
  setText(byId("tab-title"), activeTab?.title?.trim() || host(activeTab?.url) || t("thisTab"));
  const note = view.note ? t(view.note) : host(activeTab?.url);
  setText(byId("tab-note"), note);
  byId("tab-note").hidden = note === "";
  const button = byId<HTMLButtonElement>("handover");
  button.hidden = view.action === null;
  button.disabled = !state.connected;
  if (view.action) setText(byId("handover-text"), t(view.action));
  renderChoice(view.choices);
}

function renderChoice(sessions: PopupSession[]): void {
  byId("choose").hidden = sessions.length === 0;
  if (!sessions.some((s) => s.id === chosenSession)) chosenSession = sessions[0]?.id;
  const select = byId<HTMLSelectElement>("choose-list");
  const built = JSON.stringify(sessions.map((s) => [s.id, s.title, s.color]));
  if (built !== builtChoice) {
    builtChoice = built;
    select.replaceChildren(
      ...sessions.map((session) => {
        const option = new Option(sessionName(session), session.id);
        option.dataset.color = session.color;
        return option;
      }),
    );
  }
  if (chosenSession !== undefined && select.value !== chosenSession) select.value = chosenSession;
  paintChoice();
}

/** The chosen session's group colour beside the field, as the tab strip shows it. */
function paintChoice(): void {
  byId("choose-swatch").style.background = groupColor(byId<HTMLSelectElement>("choose-list").selectedOptions[0]?.dataset.color);
}

function renderGroups(sessions: PopupSession[], borrowed: number): void {
  byId("groups-empty").hidden = sessions.length > 0 || borrowed > 0;
  const built = JSON.stringify([sessions, borrowed]);
  if (built === builtGroups) return;
  builtGroups = built;
  const rows = sessions.map((session) => row(swatch(session.color), sessionName(session), session.tabs, t("tabsInGroup")));
  // The person's own tabs stay where they are, so no group shows them.
  if (borrowed > 0) rows.push(row(icon("user"), t("yourTabs"), borrowed, t("yourTabsInUse", String(borrowed))));
  byId("groups").replaceChildren(...rows);
}

function row(lead: Element, name: string, count: number, countLabel: string): HTMLLIElement {
  const counter = document.createElement("span");
  counter.className = "count";
  counter.title = countLabel;
  counter.append(span("visually-hidden", countLabel), icon("browsers"), document.createTextNode(String(count)));
  const item = document.createElement("li");
  item.className = "row";
  item.append(lead, span("name", name), counter);
  return item;
}

function swatch(color: TabGroupColor): HTMLElement {
  const el = document.createElement("span");
  el.className = "swatch";
  el.setAttribute("aria-hidden", "true");
  el.style.background = groupColor(color);
  return el;
}

/** Copies the fix; where the clipboard is refused, selects it for Ctrl+C instead. */
async function copyCommand(): Promise<void> {
  const command = byId("command");
  const copied = await navigator.clipboard.writeText(command.textContent ?? "").then(
    () => true,
    () => false,
  );
  if (!copied) {
    getSelection()?.selectAllChildren(command);
    return;
  }
  showCopied(true);
  clearTimeout(copiedTimer);
  copiedTimer = setTimeout(() => showCopied(false), COPIED_MS);
}

function showCopied(done: boolean): void {
  const button = byId("copy");
  button.toggleAttribute("data-done", done);
  button.setAttribute("aria-label", t(done ? "copied" : "copyCommand"));
  setIcon("copy-icon", done ? "check" : "copy");
  byId("announce").textContent = done ? t("copied") : "";
}

async function main(): Promise<void> {
  localize();
  [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  tabId = activeTab?.id;
  byId("copy").addEventListener("click", () => void copyCommand());
  byId("choose-list").addEventListener("change", (event) => {
    chosenSession = (event.target as HTMLSelectElement).value;
    paintChoice();
  });
  byId("handover").addEventListener("click", () => {
    if (tabId !== undefined) void ask({ kind: "handover", tabId, sessionId: chosenSession });
  });
  byId("stop").addEventListener("click", () => void ask({ kind: "stop", tabId }));
  byId("devtools").addEventListener("change", (event) => void setDevtools((event.target as HTMLInputElement).checked));
  byId("careful").addEventListener("change", (event) => void setCareful((event.target as HTMLInputElement).checked));
  await ask({ kind: "state", tabId });
  setInterval(() => void ask({ kind: "state", tabId }), REFRESH_MS);
}

void main();
