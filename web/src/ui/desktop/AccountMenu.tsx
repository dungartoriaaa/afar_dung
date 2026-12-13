import { For, Show, onCleanup, onMount } from "solid-js";

import { pickComputer } from "../../app/computers";
import { activeRoom, computerChoices, remote } from "../../app/remote";
import { navigate } from "../../app/router";
import { t } from "../../i18n";
import { UsageMeter } from "../ComputerSheet";
import { ConnectionLine } from "../ConnectionLine";
import { Icon } from "../Icon";
import { Sheet } from "../Sheet";
import { menuStep } from "../thread/composer-keys";

/**
 * The sidebar foot's menu, as Claude Desktop opens its account menu above the
 * account row: the paired computers (the shown one checked, with its link),
 * its plan usage, then Add a device and Settings. Arrows move, Escape or a
 * click elsewhere closes.
 */
export function AccountMenu(props: { onClose: () => void; onAddDevice: () => void }) {
  let menu: HTMLDivElement | undefined;
  const items = () => [...(menu?.querySelectorAll<HTMLElement>("[role^=menuitem]") ?? [])];
  onMount(() => {
    queueMicrotask(() => items()[0]?.focus());
    const away = (e: PointerEvent) => !menu?.parentElement?.contains(e.target as Node) && props.onClose();
    addEventListener("pointerdown", away, true);
    onCleanup(() => removeEventListener("pointerdown", away, true));
  });
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      return props.onClose();
    }
    const all = items();
    const next = menuStep(e.key, all.indexOf(document.activeElement as HTMLElement), all.length);
    if (next === undefined) return;
    e.preventDefault();
    all[next]?.focus();
  };
  const pick = (room: string) => {
    props.onClose();
    if (room !== activeRoom()) void pickComputer(room);
  };
  const choices = () => {
    const list = computerChoices();
    return list.length ? list : [{ room: activeRoom() ?? "", name: remote.computer()?.name ?? "" }];
  };

  return (
    <div class="account-menu" role="menu" aria-label={t("computers.title")} ref={menu} onKeyDown={onKey}>
      <p class="account-menu-title">{t("computers.title")}</p>
      <For each={choices()}>
        {computer => {
          const isShown = () => computer.room === activeRoom();
          return (
            <button type="button" class="account-menu-item account-computer" role="menuitemradio" aria-checked={isShown()} onClick={() => pick(computer.room)}>
              <span class="side-computer-icon"><Icon name="laptop" size={16} /></span>
              <span class="account-menu-text">
                <b>{computer.name}</b>
                <Show when={isShown()}><ConnectionLine /></Show>
              </span>
              <Show when={isShown()}><Icon name="check" size={15} class="account-check" /></Show>
            </button>
          );
        }}
      </For>
      <div class="account-usage"><UsageMeter /></div>
      <hr class="account-menu-rule" />
      <button type="button" class="account-menu-item" role="menuitem" onClick={() => {
        props.onClose();
        props.onAddDevice();
      }}>
        <Icon name="deviceMobile" size={16} />
        <span class="account-menu-text"><b>{t("desk.addDevice")}</b></span>
      </button>
      <button type="button" class="account-menu-item" role="menuitem" onClick={() => {
        props.onClose();
        navigate({ name: "settings" });
      }}>
        <Icon name="gear" size={16} />
        <span class="account-menu-text"><b>{t("settings.title")}</b></span>
      </button>
    </div>
  );
}

/**
 * How to add a phone or another browser: a paired device cannot ask the
 * computer for a pairing code (the protocol has no such message, by design:
 * pairing starts where the person is at the computer), so it says where to
 * start it, in the words the computer uses.
 */
export function AddDeviceDialog(props: { isOpen: boolean; onClose: () => void }) {
  const computer = () => remote.computer()?.name ?? "";
  return (
    <Sheet isOpen={props.isOpen} label={t("desk.addDevice")} onClose={props.onClose}>
      <header class="sheet-title">
        <b>{t("desk.addDevice")}</b>
      </header>
      <ol class="add-device">
        <li>
          <span class="add-device-icon"><Icon name="qrCode" size={17} /></span>
          <p>{t("desk.addDeviceCode", { computer: computer() })}</p>
        </li>
        <li>
          <span class="add-device-icon"><Icon name="link" size={17} /></span>
          <p>{t("desk.addDeviceLink")}</p>
        </li>
        <li>
          <span class="add-device-icon"><Icon name="devices" size={17} /></span>
          <p>{t("desk.addDeviceServer")}</p>
        </li>
      </ol>
    </Sheet>
  );
}
