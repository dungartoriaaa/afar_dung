import { Show, createSignal, onCleanup, onMount } from "solid-js";
import { Portal } from "solid-js/web";

import { remote } from "../../app/remote";
import { t } from "../../i18n";
import type { HomeEntry } from "../../model/home";
import { canArchive } from "../../model/session-actions";
import { Icon } from "../Icon";
import { menuStep } from "../thread/composer-keys";
import { follow } from "./ActionNotice";
import { isBusy } from "./change-text";
import { askDelete } from "./DeleteSession";
import "../../styles/session-actions.css";

/** Room the menu needs below its button; with less, it opens above. */
const MENU_HEIGHT_PX = 150;

/** Pins or unpins a session on this device: the pins are its own, so it is done at once. */
export function togglePin(entry: HomeEntry): void {
  remote.setPinned(entry.id, !remote.pins().includes(entry.id));
}

/** Renames a session to a name already checked; it shows at once and goes back if refused. */
export function rename(entry: HomeEntry, title: string): void {
  follow("rename", remote.changeSession(entry.id, "rename", title), remote.computer()?.name ?? "");
}

/** Archives a Claude Desktop session there; it leaves the lists once done and shows under Archived. */
export function archive(entry: HomeEntry): void {
  follow("archive", remote.changeSession(entry.id, "archive"), remote.computer()?.name ?? "");
}

/** Whether the computer can archive this row's session: a Claude Desktop one, on an Afar that archives. */
export const isArchivable = (entry: HomeEntry) => remote.canArchiveSessions() && canArchive(entry);

/**
 * A sidebar row's menu, as the account menu opens: Pin or Unpin, then, where the computer takes them, Rename and
 * Delete in red, kept but greyed with "Stop it first" while a turn runs or waits on the person. Arrows move, Escape or a click elsewhere closes, and so does a scroll,
 * since it sits by its row.
 */
export function SessionMenu(props: { entry: HomeEntry; anchor: HTMLElement; onClose: () => void; onRename: () => void }) {
  let menu: HTMLDivElement | undefined;
  // Read once: the button stays, but the accessor it came through ends with the menu.
  const anchor = props.anchor;
  const entry = props.entry;
  const box = anchor.getBoundingClientRect();
  const isAbove = innerHeight - box.bottom < MENU_HEIGHT_PX;
  const [place] = createSignal({
    right: `${Math.max(8, innerWidth - box.right)}px`,
    ...(isAbove ? { bottom: `${innerHeight - box.top + 4}px` } : { top: `${box.bottom + 4}px` }),
  });
  const items = () => [...(menu?.querySelectorAll<HTMLElement>("[role^=menuitem]:not(:disabled)") ?? [])];
  const isPinned = () => remote.pins().includes(props.entry.id);
  const close = (refocus = false) => {
    props.onClose();
    if (refocus) anchor.focus();
  };

  onMount(() => {
    queueMicrotask(() => items()[0]?.focus());
    const away = (e: PointerEvent) => !menu?.contains(e.target as Node) && !anchor.contains(e.target as Node) && close();
    const scrolled = (e: Event) => !menu?.contains(e.target as Node) && close();
    const resized = () => close();
    addEventListener("pointerdown", away, true);
    addEventListener("scroll", scrolled, true);
    addEventListener("resize", resized);
    onCleanup(() => {
      removeEventListener("pointerdown", away, true);
      removeEventListener("scroll", scrolled, true);
      removeEventListener("resize", resized);
    });
  });
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape" || e.key === "Tab") {
      if (e.key === "Escape") e.preventDefault();
      e.stopPropagation();
      return close(e.key === "Escape");
    }
    const all = items();
    const next = menuStep(e.key, all.indexOf(document.activeElement as HTMLElement), all.length);
    if (next === undefined) return;
    e.preventDefault();
    all[next]?.focus();
  };

  return (
    <Portal>
      <div class="account-menu sa-menu" role="menu" aria-label={t("actions.menu")} ref={menu} style={place()} onKeyDown={onKey}>
        <button type="button" class="account-menu-item" role="menuitem" onClick={() => {
          togglePin(entry);
          close(true);
        }}>
          <Icon name={isPinned() ? "pushPinSlash" : "pushPin"} size={16} />
          <span class="account-menu-text"><b>{t(isPinned() ? "actions.unpin" : "actions.pin")}</b></span>
        </button>
        <Show when={remote.canChangeSessions()}>
          <button type="button" class="account-menu-item" role="menuitem" onClick={() => {
            close();
            props.onRename();
          }}>
            <Icon name="pencil" size={16} />
            <span class="account-menu-text"><b>{t("actions.rename")}</b></span>
          </button>
          <Show when={isArchivable(entry)}>
            <button type="button" class="account-menu-item" role="menuitem" disabled={isBusy(props.entry.state)} onClick={() => {
              archive(entry);
              close(true);
            }}>
              <Icon name="archive" size={16} />
              <span class="account-menu-text">
                <b>{t("actions.archive")}</b>
                <Show when={isBusy(props.entry.state)}><small>{t("actions.stopFirst")}</small></Show>
              </span>
            </button>
          </Show>
          <hr class="account-menu-rule" />
          <button type="button" class="account-menu-item sa-danger" role="menuitem" disabled={isBusy(props.entry.state)} onClick={() => {
            askDelete(entry);
            close();
          }}>
            <Icon name="trash" size={16} />
            <span class="account-menu-text">
              <b>{t("actions.delete")}</b>
              <Show when={isBusy(props.entry.state)}><small>{t("actions.stopFirst")}</small></Show>
            </span>
          </button>
        </Show>
      </div>
    </Portal>
  );
}
