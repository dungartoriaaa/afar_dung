import { render } from "solid-js/web";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "@fontsource-variable/literata";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/ui.css";
import { App, Reconnecting } from "./app/App";
import { watchBadge } from "./app/badge";
import { guardFileDrops } from "./app/file-drops";
import { watchFreshness } from "./app/freshness";
import { watchInstall } from "./app/install";
import { startNotifications } from "./app/notifications";
import { mode, remote, startRemote } from "./app/remote";
import { watchStaleBuild } from "./app/stale-build";
import { isDesktop } from "./app/desktop";
import { loadDesktop } from "./app/screens";
import { applyTheme } from "./app/theme";
import { loadLocale, locale } from "./i18n";
import { StorageTimeout } from "./remote/db";

watchStaleBuild();
// A file dropped where no screen takes it stays out of the browser's hands, which would open it instead of the app.
guardFileDrops(window);
// Before the browser offers to install: its prompt is kept for Settings.
watchInstall();
document.documentElement.lang = locale();
applyTheme();

// A wide window's layout loads while the computer is read, not after. The thread's code (with the
// markdown renderer) waits for the sidebar and the transcript's skeleton to paint first.
if (isDesktop()) void loadDesktop();

/** How long the start may take before the waiting screen shows. */
const STARTUP_SLOW_MS = 1_500;

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root");
// A start that takes long (storage slow to open, a host still waking) shows the waiting screen, never a blank
// page; the app takes its place once ready, and a start that fails keeps it, with its reload.
let waiting: (() => void) | undefined;
const slow = setTimeout(() => (waiting = render(() => <Reconnecting storage="opening" />, root)), STARTUP_SLOW_MS);
const settle = () => {
  clearTimeout(slow);
  waiting?.();
  waiting = undefined;
};
void Promise.all([startRemote(), loadLocale()]).then(() => {
  settle();
  render(() => <App />, root);
  startNotifications();
  if (mode === "live") {
    watchBadge(remote.sessions);
    watchFreshness();
  }
}, error => {
  settle();
  render(() => <Reconnecting storage={error instanceof StorageTimeout ? "unavailable" : undefined} />, root);
});
