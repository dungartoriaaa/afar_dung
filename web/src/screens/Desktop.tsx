import { Match, Show, Suspense, Switch, onCleanup, onMount } from "solid-js";

import { isInstalledApp, isMac, isSidebarOpen, modKey, panelOf, setPanelOf, setSidebarOpen } from "../app/desktop";
import { refreshNow } from "../app/refresh";
import { remote } from "../app/remote";
import { route } from "../app/router";
import { NewThread, Settings, Thread } from "../app/screens";
import { t } from "../i18n";
import { deskShortcut } from "../model/desk";
import { Icon } from "../ui/Icon";
import { hasKeyboardOverlay } from "../ui/dialog-focus";
import { DeskStart } from "../ui/desktop/DeskStart";
import { PairingGone } from "../ui/PairingGone";
import { Sidebar, newSession } from "../ui/desktop/Sidebar";
import "../styles/home.css";
import "../styles/desktop.css";

/**
 * A paired computer on a laptop or desktop window (1024 px and up): the
 * sessions in a sidebar, the open one beside it, and its side panel. Every
 * route of the phone app shows here; opening a session never reloads the page.
 */
export function Desktop() {
  const threadId = () => {
    const r = route();
    return r.name === "thread" ? r.sessionId : undefined;
  };

  const togglePanel = () => {
    const id = threadId();
    if (!id) return;
    const hasFiles = remote.sessions().find(s => s.id === id)?.hasFiles === true;
    setPanelOf(id, panelOf(id) ? undefined : hasFiles ? "files" : "info");
  };
  const focusSearch = () => {
    if (!isSidebarOpen()) setSidebarOpen(true);
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>(".side-search input")?.focus());
  };

  onMount(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const shortcut = deskShortcut(e, isMac, isInstalledApp());
      if ((!shortcut && e.key !== "Escape") || hasKeyboardOverlay()) return;
      if (shortcut) {
        e.preventDefault();
        if (shortcut === "search") focusSearch();
        else if (shortcut === "new") newSession();
        else if (shortcut === "sidebar") setSidebarOpen(!isSidebarOpen());
        else if (shortcut === "refresh") void refreshNow();
        else togglePanel();
        return;
      }
      // Escape closes the side panel once nothing nearer took it: a field, a menu, a sheet.
      const id = threadId();
      if (e.key === "Escape" && id && panelOf(id)) setPanelOf(id, undefined);
    };
    addEventListener("keydown", onKey);
    onCleanup(() => removeEventListener("keydown", onKey));
  });

  return (
    <div class="desk" classList={{ "side-hidden": !isSidebarOpen() }}>
      <Show when={isSidebarOpen()}>
        <Sidebar openId={threadId()} />
      </Show>
      <div class="desk-main">
        <Show when={!isSidebarOpen()}>
          <button class="ib desk-reveal" aria-label={t("desk.showSidebar")} data-tip={`${t("desk.showSidebar")} · ${modKey}+B`}
            onClick={() => setSidebarOpen(true)}>
            <Icon name="sidebar" size={19} />
          </button>
        </Show>
        <Suspense fallback={<MainSkeleton />}>
          {/* A computer that no longer knows this device has nothing to start: what to do takes the start's place. */}
          <Switch fallback={<Show when={remote.connection() === "gone"} fallback={<DeskStart />}><div class="screen desk-gone"><PairingGone /></div></Show>}>
            <Match when={route().name === "settings"}>
              <Settings />
            </Match>
            <Match when={route().name === "new"}>
              <NewThread />
            </Match>
            <Match when={threadId()} keyed>
              {id => <Thread sessionId={id} />}
            </Match>
          </Switch>
        </Suspense>
      </div>
    </div>
  );
}

/** The transcript's shape while its screen loads, the first time only. */
function MainSkeleton() {
  return (
    <div class="screen desk-skel" aria-hidden="true">
      <div class="desk-skel-bar"><i class="skel" /></div>
      <div class="thread-skel">
        <span class="skel bubble-skel" />
        <span class="skel" />
        <span class="skel" />
        <span class="skel short" />
      </div>
    </div>
  );
}
