import { Show, createMemo, createSignal, onCleanup, onMount } from "solid-js";

import { computerStatuses, isAllShown, pickComputer, showAll } from "../../app/computers";
import { isMac } from "../../app/desktop";
import { t } from "../../i18n";
import { computerKey } from "../../model/computers";
import { ComputerCounts, ComputerDot } from "../AllComputers";
import { ByKey } from "../home/ByKey";
import { Icon } from "../Icon";
import { Sheet } from "../Sheet";
import { hasKeyboardOverlay } from "../dialog-focus";
import { menuStep } from "../thread/composer-keys";

const chord = (key: string) => (isMac ? `⌥⇧${key}` : `Alt+Shift+${key}`);

/**
 * The sidebar's top: the computer shown with its link and what waits on the
 * other computers; open, every paired computer with its link, running and
 * waiting counts and its keys (Alt+Shift+1 to 9, 0 for all), All computers,
 * and how to add one.
 */
export function ComputerSwitcher() {
  const [isOpen, setOpen] = createSignal(false);
  const [isAdding, setAdding] = createSignal(false);
  const [now, setNow] = createSignal(Date.now());
  const timer = setInterval(() => setNow(Date.now()), 15_000);
  onCleanup(() => clearInterval(timer));
  const statuses = createMemo(() => computerStatuses(now()));
  const shown = () => statuses().find(s => s.isShown);
  const waitingElsewhere = () => statuses().reduce((sum, s) => sum + (s.isShown ? 0 : s.needs), 0);
  let box: HTMLDivElement | undefined;
  let menu: HTMLDivElement | undefined;

  const items = () => [...(menu?.querySelectorAll<HTMLElement>("[role^=menuitem]") ?? [])];
  const close = () => setOpen(false);
  const pick = (room: string) => {
    close();
    void pickComputer(room);
  };
  const all = () => {
    close();
    showAll();
  };

  onMount(() => {
    const onKey = (e: KeyboardEvent) => {
      const which = computerKey(e);
      if (which === undefined || e.defaultPrevented) return;
      if (hasKeyboardOverlay() && (!menu?.contains(document.activeElement) || menu.closest("[inert]"))) return;
      const room = which === "all" ? undefined : statuses()[which]?.room;
      if (which !== "all" && !room) return;
      e.preventDefault();
      if (room) pick(room);
      else all();
    };
    const away = (e: PointerEvent) => isOpen() && !box?.contains(e.target as Node) && close();
    addEventListener("keydown", onKey);
    addEventListener("pointerdown", away, true);
    onCleanup(() => {
      removeEventListener("keydown", onKey);
      removeEventListener("pointerdown", away, true);
    });
  });
  const onMenuKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      return close();
    }
    const list = items();
    const next = menuStep(e.key, list.indexOf(document.activeElement as HTMLElement), list.length);
    if (next === undefined) return;
    e.preventDefault();
    list[next]?.focus();
  };

  return (
    <div class="cs-switch" ref={box}>
      <button class="cs-switch-button" aria-haspopup="menu" aria-expanded={isOpen()} aria-label={t("computers.switch")}
        onClick={() => {
          setOpen(open => !open);
          if (isOpen()) queueMicrotask(() => items()[0]?.focus());
        }}>
        <Show when={isAllShown()} fallback={<ComputerDot reach={shown()?.reach ?? "unknown"} />}>
          <Icon name="devices" size={15} />
        </Show>
        <span class="cs-switch-name" title={isAllShown() ? undefined : shown()?.name}>{isAllShown() ? t("computers.all") : shown()?.name}</span>
        <Show when={waitingElsewhere() > 0}>
          <span class="cs-badge" role="img" aria-label={t("computers.needsElsewhere")}>{waitingElsewhere()}</span>
        </Show>
        <Icon name="caretDown" size={11} />
      </button>
      <Show when={isOpen()}>
        <div class="cs-menu" role="menu" aria-label={t("computers.title")} ref={menu} onKeyDown={onMenuKey}>
          <ByKey each={statuses()} key={s => s.room}>
            {status => {
              const index = () => statuses().findIndex(s => s.room === status().room);
              return (
                <button type="button" class="cs-menu-item" role="menuitemradio" aria-checked={status().isShown && !isAllShown()} onClick={() => pick(status().room)}>
                  <ComputerDot reach={status().reach} />
                  <span class="cs-menu-text">
                    <b title={status().name}>{status().name}</b>
                    <ComputerCounts status={status()} />
                  </span>
                  <Show when={index() < 9}><kbd>{chord(String(index() + 1))}</kbd></Show>
                </button>
              );
            }}
          </ByKey>
          <Show when={statuses().length > 1}>
            <button type="button" class="cs-menu-item" role="menuitemradio" aria-checked={isAllShown()} onClick={all}>
              <Icon name="devices" size={15} />
              <span class="cs-menu-text"><b>{t("computers.all")}</b></span>
              <kbd>{chord("0")}</kbd>
            </button>
          </Show>
          <hr />
          <button type="button" class="cs-menu-item" role="menuitem" onClick={() => {
            close();
            setAdding(true);
          }}>
            <Icon name="plus" size={15} />
            <span class="cs-menu-text"><b>{t("computers.add")}</b></span>
          </button>
        </div>
      </Show>
      <AddComputerSheet isOpen={isAdding()} onClose={() => setAdding(false)} />
    </div>
  );
}

/** Adding a computer is pairing with it, which starts at that computer (as Add a device says). */
export function AddComputerSheet(props: { isOpen: boolean; onClose: () => void }) {
  return (
    <Sheet isOpen={props.isOpen} label={t("computers.add")} onClose={props.onClose}>
      <header class="sheet-title">
        <b>{t("computers.add")}</b>
      </header>
      <p class="sheet-note">{t("computers.addHint")}</p>
    </Sheet>
  );
}
