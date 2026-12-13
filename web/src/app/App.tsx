import { ErrorBoundary, Match, Show, Suspense, Switch, createSignal, lazy, onCleanup, onMount } from "solid-js";

import { takePairingLink, watchPairingLinks } from "../remote/pairing";
import { Home } from "../screens/Home";
import { Welcome } from "../screens/Welcome";
import { isDesktop } from "./desktop";
import { isLocked, watchLock } from "./lock";
import { activeRoom, canSwitch, mode, remote } from "./remote";
import { navigate, route } from "./router";
import { restoreRoot, watchGoneThreads, watchRoutes } from "./route-memory";
import { Desktop, NewThread, Settings, Thread } from "./screens";
import { watchShellBack } from "./shell-retry";
import { shouldReload } from "./stale-build";
import { t } from "../i18n";

// The first paint is Home or Welcome; every other screen loads when opened.
// The thread (with the markdown renderer and its sheets: commands, session,
// files, agents), Settings (with the paired phones) and New session are made
// ready while the phone is idle after that paint, through `preload`: a screen
// whose lazy wrapper has not resolved suspends the whole app for at least a
// frame, and over a phone network for as long as its file takes to arrive. A
// wide window shows the desktop layout instead (main.tsx fetches it before the
// first paint).
const Pair = lazy(() => import("../screens/Pair").then(m => ({ default: m.Pair })));
const Revoked = lazy(() => import("../screens/Revoked").then(m => ({ default: m.Revoked })));
const Lock = lazy(() => import("../screens/Lock").then(m => ({ default: m.Lock })));

function whenIdle(work: () => void) {
  if ("requestIdleCallback" in window) requestIdleCallback(work, { timeout: 3000 });
  else setTimeout(work, 1500);
}

// Read once at start-up: the ticket is wiped from the address bar right away.
const link = takePairingLink();
if (link) navigate({ name: "pair" }, { replace: true });
watchPairingLinks();
watchLock();

// Screens land here one by one (web/README.md, "Build order").
export function App() {
  // The root reopens where the person was on this computer; a stale address goes home (app/route-memory.ts).
  restoreRoot();
  watchRoutes();
  watchGoneThreads();
  onMount(() => {
    if (mode === "live" || mode === "demo") whenIdle(() => void Promise.all([Thread.preload(), Settings.preload(), NewThread.preload()]).catch(() => undefined));
  });
  return (
    // A screen whose code could not load (the host restarting) says so quietly, never a blank page.
    <ErrorBoundary fallback={() => <Reconnecting />}>
    <Suspense>
      <Switch fallback={<Home />}>
      {/* Nothing of a paired computer shows, and no other computer is paired, until the phone's screen lock answers. */}
      <Match when={isLocked() && mode === "live"}>
        <Lock />
      </Match>
      <Match when={route().name === "pair" && link}>{l => <Pair link={l()} />}</Match>
      {/* With another computer paired, the phone shows that one instead (app/remote.ts). */}
      <Match when={remote.revoked() && !canSwitch()}>
        <Revoked computer={remote.computer()?.name ?? ""} />
      </Match>
      <Match when={mode === "unpaired" || (mode === "live" && !activeRoom())}>
        <Welcome />
      </Match>
      <Match when={isDesktop()}>
        <Desktop />
      </Match>
      <Match when={route().name === "settings"}>
        <Settings />
      </Match>
      <Match when={route().name === "new"}>
        <NewThread />
      </Match>
      {/* Keyed: a thread holds one session's view, so another session builds a new one. */}
      <Match when={(() => { const r = route(); return r.name === "thread" ? r.sessionId : undefined; })()} keyed>
        {id => <Thread sessionId={id} />}
      </Match>
      </Switch>
    </Suspense>
    </ErrorBoundary>
  );
}

/**
 * If the shell is out of reach, reload once it answers (at most once a minute).
 * A slow start keeps its pending work and offers a manual retry.
 */
export function Reconnecting(props: { storage?: "opening" | "unavailable" }) {
  const [isWaiting, setWaiting] = createSignal(props.storage !== "unavailable");
  onMount(() => {
    if (props.storage === "unavailable") return;
    onCleanup(watchShellBack(() => {
      // A responding host says nothing about IndexedDB. Let its pending retries finish.
      if (!props.storage && shouldReload(sessionStorage, Date.now(), "afar.shellBackReload")) location.reload();
      else setWaiting(false);
    }));
  });
  return (
    <div class="screen screen-wait" role="status">
      <span class="screen-wait-line">
        <Show when={isWaiting()}><i class="hspin" aria-hidden="true" /></Show>
        {t("conn.reconnecting")}
      </span>
      <Show when={!isWaiting()}>
        <button class="ghost" type="button" onClick={() => location.reload()}>{t("pair.retry")}</button>
      </Show>
    </div>
  );
}
