import { Match, Switch, createSignal, onCleanup } from "solid-js";
import { remote } from "../app/remote";
import { sinceTime, t, timeAgo } from "../i18n";
import { reachState } from "../model/reach";
import { quietReach } from "../app/quiet-reach";

const TICK_MS = 10_000;

/**
 * The header's state line (ux.md: Live, Reconnecting, "Offline since 18:52"),
 * telling apart the three ways the computer can be out of reach: this phone
 * offline, the relay down, the computer asleep. Live says the way too:
 * "Live · Direct" or "Live · Via relay" (docs/direct-link.md), and while the
 * computer's answers take more than a few seconds which part is slow: the link
 * itself, or the computer behind it (remote/round-trip.ts).
 */
export function ConnectionLine() {
  const [now, setNow] = createSignal(Date.now());
  const timer = setInterval(() => setNow(Date.now()), TICK_MS);
  onCleanup(() => clearInterval(timer));
  // A relay restarting reads as Reconnecting for a minute (app/quiet-reach.ts).
  const shown = () => quietReach(reachState(remote.connection(), remote.linkTimes(), now(), navigator.onLine), remote.linkTimes().lostAt, now());
  const computer = () => remote.computer()?.name ?? "";
  const heardAt = () => remote.linkTimes().heardAt;
  // Out of touch since the last word from the computer, which a cold start knows from its cache.
  const lostAt = () => remote.linkTimes().heardAt ?? remote.linkTimes().lostAt;
  return (
    <span class={`conn ${shown()}`} role="status">
      <i aria-hidden="true" />
      <span class="conn-text">
        <Switch>
          {/* How messages travel, said quietly: straight to the computer, or through the relay. */}
          <Match when={shown() === "live"}>
            {t("conn.live")} · {t(remote.linkKind() === "direct" ? "conn.direct" : "conn.viaRelay")}
            {remote.linkKind() === "relay" && remote.directOff?.() === "unaccepted" ? ` · ${t("conn.directWaitsHelper")}` : ""}
            {remote.slowness() === "link" ? ` · ${t("conn.slow")}` : ""}
            {remote.slowness() === "computer" ? ` · ${t("conn.computerSlow", { computer: computer() })}` : ""}
          </Match>
          <Match when={shown() === "reconnecting"}>{t("conn.reconnecting")}</Match>
          <Match when={shown() === "asleep"}>
            {heardAt()
              ? t("conn.asleepSince", { computer: computer(), time: sinceTime(heardAt()!, now()) })
              : t("conn.asleep", { computer: computer() })}
          </Match>
          {/* What shows is what the app saved when the computer was last heard. */}
          <Match when={shown() === "offline"}>
            {heardAt() ? t("conn.savedCopy", { time: timeAgo(heardAt()!, now()) })
              : lostAt() ? t("conn.offlineSince", { time: sinceTime(lostAt()!, now()) }) : t("conn.offline")}
          </Match>
          <Match when={shown() === "unreachable"}>{t("conn.unreachable")}</Match>
          {/* The relay no longer knows this pairing (remote/room-gone.ts): the home screen says what to do. */}
          <Match when={shown() === "gone"}>{t("conn.gone")}</Match>
          {/* Another tab of this browser has the link: say so, and offer to take it back. */}
          <Match when={shown() === "elsewhere"}>
            {t("conn.elsewhere")}{" "}
            <button class="conn-action" type="button" onClick={() => remote.useHere?.()}>{t("conn.useHere")}</button>
          </Match>
        </Switch>
      </span>
    </span>
  );
}
