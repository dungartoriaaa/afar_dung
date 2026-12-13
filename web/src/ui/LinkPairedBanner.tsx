import { For, Show } from "solid-js";

import { activeRoom } from "../app/remote";
import { t } from "../i18n";
import { closeLinkPaired, linkPaired } from "../remote/link-paired";
import { Icon } from "./Icon";
import "../styles/relay-banner.css";

/**
 * A line at the top of the home screen for each device paired by link with
 * this computer since this phone was (remote/link-paired.ts), its name set
 * apart from the sentence, until the person closes it.
 */
export function LinkPairedBanner() {
  const devices = () => {
    const room = activeRoom();
    return room ? linkPaired(room) : [];
  };
  const around = () => t("home.linkPaired").split("{name}");
  return (
    <Show when={devices().length > 0}>
      <div class="relay-banner" role="status">
        <span class="link-paired-lines">
          <For each={devices()}>
            {device => <span>{around()[0]}<b>{device.label}</b>{around()[1]}</span>}
          </For>
        </span>
        <button class="relay-banner-action" aria-label={t("common.close")} onClick={() => closeLinkPaired(activeRoom()!)}>
          <Icon name="x" size={14} />
        </button>
      </div>
    </Show>
  );
}
