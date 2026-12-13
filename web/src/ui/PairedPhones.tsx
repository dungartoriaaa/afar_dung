import { For, Match, Show, Switch, createSignal, onMount } from "solid-js";

import { remote } from "../app/remote";
import { t, timeAgo } from "../i18n";
import type { PairedPhone } from "../model/types";
import { Icon } from "./Icon";

/**
 * Settings' list of the phones paired with the shown computer, any other one
 * removable after a confirm (a lost phone, ux.md Flow 4). The computer removes
 * it as its own Revoke does; one whose Afar predates the list shows nothing.
 */
export function PairedPhones() {
  onMount(() => remote.loadPhones());
  const computer = () => remote.computer()?.name ?? "";
  return (
    <Show when={remote.phones()?.length ? remote.phones() : undefined}>
      {phones => (
        <section aria-labelledby="set-phones">
          <h2 id="set-phones" class="group-label">{t("settings.phones", { computer: computer() })}</h2>
          <div class="set-card">
            <For each={phones()}>{phone => <PhoneRow phone={phone} computer={computer()} />}</For>
          </div>
        </section>
      )}
    </Show>
  );
}

function PhoneRow(props: { phone: PairedPhone; computer: string }) {
  const [isConfirming, setConfirming] = createSignal(false);
  const when = () => (props.phone.isThis ? t("settings.phoneThis")
    : props.phone.lastSeen ? t("settings.phoneSeen", { time: timeAgo(props.phone.lastSeen) }) : undefined);
  // How it was paired, as /afar on the computer says it: a link needs no code typed there.
  const seen = () => [props.phone.byLink ? t("settings.phoneByLink") : undefined, when()].filter(Boolean).join(" · ") || undefined;
  return (
    <Switch>
      <Match when={!isConfirming()}>
        <div class="set-row">
          <span class="set-icon" classList={{ on: props.phone.isThis }}><Icon name="deviceMobile" size={17} /></span>
          <span class="set-text">
            {props.phone.label}
            <Show when={seen()}>{text => <small>{text()}</small>}</Show>
          </span>
          <Show when={!props.phone.isThis}>
            <button class="set-remove" aria-label={t("settings.phoneRemove", { phone: props.phone.label })} onClick={() => setConfirming(true)}>
              <Icon name="trash" size={17} />
            </button>
          </Show>
        </div>
      </Match>
      <Match when={isConfirming()}>
        <div class="set-confirm" role="alertdialog" aria-label={t("settings.phoneRemove", { phone: props.phone.label })}>
          <p>{t("settings.phoneRemoveConfirm", { phone: props.phone.label, computer: props.computer })}</p>
          <div class="set-confirm-actions">
            <button class="ghost" onClick={() => setConfirming(false)}>{t("common.cancel")}</button>
            <button class="cta danger" onClick={() => void remote.removePhone(props.phone.deviceId)}>
              <Icon name="trash" size={17} />
              {t("settings.phoneRemoveAction")}
            </button>
          </div>
        </div>
      </Match>
    </Switch>
  );
}
