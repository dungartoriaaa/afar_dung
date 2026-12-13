import { Show, createSignal } from "solid-js";

import { activeRoom } from "../app/remote";
import { t } from "../i18n";
import { appHome, closeAppHome } from "../remote/app-home";
import { relayNotice, relayRestarting } from "../remote/relay-notice";
import { Icon } from "./Icon";
import { Sheet } from "./Sheet";
import "../styles/relay-banner.css";

/**
 * Slim lines at the top of the home screen. One, calm, after a move to a relay
 * that serves the app on its own address: Afar can be added from there too,
 * if the person likes; closed, it stays away. The other while the computer's relay is
 * busy or full today. On the shared relay its one action explains how to use
 * a relay of your own: `/afar relay` on the computer, and the phones follow.
 * A calm one for a few seconds while the computer updates its relay.
 */
export function RelayBanner() {
  const [isOpen, setOpen] = createSignal(false);
  const notice = () => {
    const room = activeRoom();
    return room ? relayNotice(room) : undefined;
  };
  const home = () => {
    const room = activeRoom();
    return room ? appHome(room) : undefined;
  };
  const isRestarting = () => {
    const room = activeRoom();
    return room ? relayRestarting(room) : false;
  };
  return (
    <>
    <Show when={isRestarting()}>
      <div class="relay-banner calm" role="status">
        <span>{t("relay.restarting")}</span>
      </div>
    </Show>
    <Show when={home()}>
      {address => (
        <div class="relay-banner calm" role="status">
          <span>
            {t("relay.appHome").split("{host}")[0]}
            <a href={address()} target="_blank" rel="noopener noreferrer">{new URL(address()).host}</a>
            {t("relay.appHome").split("{host}")[1]}
          </span>
          <button class="relay-banner-action" aria-label={t("common.close")} onClick={() => closeAppHome(activeRoom()!)}>
            <Icon name="x" size={14} />
          </button>
        </div>
      )}
    </Show>
    <Show when={notice()}>
      {shown => (
        <>
          <div class="relay-banner" classList={{ full: shown().level === "full" }} role="status">
            <span>{t(shown().level === "full" ? "relay.full" : "relay.busy")}</span>
            <Show when={shown().shared}>
              <button class="relay-banner-action" onClick={() => setOpen(true)}>{t("relay.own")}</button>
            </Show>
          </div>
          <Sheet isOpen={isOpen()} label={t("relay.ownTitle")} onClose={() => setOpen(false)}>
            <header class="sheet-title">
              <b>{t("relay.ownTitle")}</b>
            </header>
            <div class="relay-own">
              <p>{t("relay.ownBody")}</p>
              <p class="relay-own-step">
                <span class="set-icon"><Icon name="terminal" size={16} /></span>
                <span>{t("relay.ownStep")}</span>
              </p>
              <p class="muted">{t("relay.ownStill")}</p>
            </div>
          </Sheet>
        </>
      )}
    </Show>
    </>
  );
}
