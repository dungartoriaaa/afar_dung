import { For, Show, createSignal, onCleanup, onMount } from "solid-js";

import { isDesktop } from "../../app/desktop";
import { remote } from "../../app/remote";
import { t } from "../../i18n";
import { reachState } from "../../model/reach";
import type { RowChoice, SettingRow } from "../../model/types";
import { ConnectionLine } from "../ConnectionLine";
import { Icon } from "../Icon";
import { menuStep } from "../thread/composer-keys";
import { ModeConfirm } from "../thread/ModeConfirm";
import { widensMode } from "../thread/mode-switch";
import { choiceLabel, menuChoice, refusalLabel, rowChoices, startsMore } from "../thread/setting-labels";
import { dismissMenuKey } from "./menu-dismiss";
import { footerLabel, isFastOn } from "./footer-labels";

type Open = "model" | "mode" | undefined;

/**
 * The compact line under the desktop composer, as Claude Desktop draws it: the
 * link to the computer as a dot (its words on hover; said in full on a phone), and at the right the
 * model with its effort, then the permission mode, each opening a menu. With
 * no rows from the computer (an older Afar) both still show, greyed, with why;
 * `noHint` while they are on their way, or where none apply (a closed session).
 */
export function StatusLine(props: { computer: string; rows: SettingRow[]; onSet: (key: string, value: string) => void; noHint?: boolean; confirmMode?: boolean }) {
  const [open, setOpen] = createSignal<Open>();
  let modelButton: HTMLButtonElement | undefined;
  let modeButton: HTMLButtonElement | undefined;
  const row = (key: string) => props.rows.find(r => r.key === key);
  const model = () => row("model");
  const mode = () => row("permissionMode");
  const isOffered = () => props.rows.length > 0;
  /** No rows from a computer that answers: its Afar is older. From one out of reach, nothing can be said of its Afar. */
  const isAnswering = () => reachState(remote.connection(), remote.linkTimes(), Date.now(), navigator.onLine) === "live";
  const toggle = (which: Exclude<Open, undefined>) => setOpen(now => (now === which ? undefined : which));
  const pick = (key: string, value: string) => {
    (open() === "mode" ? modeButton : modelButton)?.focus();
    setOpen(undefined);
    props.onSet(key, value);
  };
  return (
    <div class="status-line" classList={{ "is-desk": isDesktop() }}>
      <span class="status-conn" tabIndex={0} aria-label={props.computer}>
        <ConnectionLine />
      </span>
      <span class="status-space" />
      <Show when={!isOffered() && !props.noHint}>
        <span class="status-hint">{t(isAnswering() ? "desk.pickersOlder" : "desk.pickersOffline", { computer: props.computer })}</span>
      </Show>
      <span class="status-anchor">
        <button
          type="button"
          class="status-item model-button"
          ref={modelButton}
          aria-haspopup="menu"
          aria-expanded={open() === "model"}
          disabled={!model()}
          onClick={() => toggle("model")}
        >
          <Show when={model()} fallback={t("sheet.model")}>
            {m => (
              <>
                {footerLabel(m(), row("effort")).model}
                <Show when={footerLabel(m(), row("effort")).effort}>{effort => <span class="status-sub">{effort()}</span>}</Show>
              </>
            )}
          </Show>
          <Icon name="caretDown" size={10} class="status-caret" />
        </button>
        <Show when={open() === "model" && model()}>
          {m => <ModelMenu model={m()} effort={row("effort")} fast={row("fast")} onPick={pick} onClose={() => setOpen(undefined)} />}
        </Show>
      </span>
      <span class="status-anchor">
        <button
          type="button"
          class="status-item mode-button"
          ref={modeButton}
          aria-haspopup="menu"
          aria-expanded={open() === "mode"}
          disabled={!mode() || mode()?.pending !== undefined || rowChoices(mode()!).length < 2}
          onMouseDown={event => { if (open() === "mode") event.preventDefault(); }}
          onClick={event => {
            if (open() === "mode") {
              setOpen(undefined);
              event.currentTarget.focus();
            } else toggle("mode");
          }}
        >
          <Show when={mode()} fallback={t("sheet.mode")}>{m => <>{m().pending
            ? t("sheet.modeWaiting", { mode: choiceLabel("permissionMode", m().pending!) })
            : choiceLabel("permissionMode", String(m().value))}</>}</Show>
          <Icon name="caretDown" size={10} class="status-caret" />
        </button>
        <Show when={open() === "mode" && mode()} keyed>
          {m => <ChoiceMenu title={t("sheet.mode")} row={m} confirmMode={props.confirmMode === true}
            onPick={value => pick("permissionMode", value)} onClose={() => setOpen(undefined)} />}
        </Show>
      </span>
    </div>
  );
}

/** Focus, arrows, Escape and a click outside, shared by the line's menus. */
function menuKeys(menu: () => HTMLElement | undefined, onClose: () => void, closeOnTab = false) {
  const items = () => [...(menu()?.querySelectorAll<HTMLElement>("[role^=menuitem]:not([aria-disabled=true])") ?? [])];
  onMount(() => {
    queueMicrotask(() => {
      const enabled = items();
      (enabled.find(item => item.getAttribute("aria-checked") === "true") ?? enabled[0])?.focus();
    });
    const away = (e: PointerEvent) => !menu()?.parentElement?.contains(e.target as Node) && onClose();
    addEventListener("pointerdown", away, true);
    onCleanup(() => removeEventListener("pointerdown", away, true));
  });
  return (e: KeyboardEvent): boolean => {
    if (dismissMenuKey(e, menu()?.parentElement?.querySelector("button"), onClose, closeOnTab)) return true;
    const all = items();
    const next = menuStep(e.key, all.indexOf(document.activeElement as HTMLElement), all.length);
    if (next === undefined) return false;
    e.preventDefault();
    all[next]?.focus();
    return true;
  };
}

/**
 * The model menu, as Claude Desktop's: the models with their numbers and a
 * check on the current one, then the effort (its choices open below it) and
 * fast mode, where the computer offers them.
 */
function ModelMenu(props: { model: SettingRow; effort?: SettingRow; fast?: SettingRow; onPick: (key: string, value: string) => void; onClose: () => void }) {
  let menu: HTMLDivElement | undefined;
  const [isEffortOpen, setEffortOpen] = createSignal(false);
  const models = () => rowChoices(props.model);
  const efforts = () => (props.effort ? rowChoices(props.effort) : []);
  const onKeys = menuKeys(() => menu, props.onClose);
  const onKey = (e: KeyboardEvent) => {
    if (onKeys(e)) return;
    const choice = /^[1-9]$/.test(e.key) ? models()[Number(e.key) - 1] : undefined;
    if (!choice) return;
    e.preventDefault();
    if (choice.disabled === undefined) props.onPick("model", choice.value);
  };
  return (
    <div class="choice-menu model-menu" role="menu" aria-label={t("sheet.model")} ref={menu} onKeyDown={onKey}>
      <For each={models()}>
        {(choice, i) => (
          <>
          <Show when={startsMore(models(), i())}><p class="choice-menu-title">{t("sheet.moreModels")}</p></Show>
          <button
            type="button"
            class="choice-menu-item"
            role="menuitemradio"
            aria-checked={choice.value === String(props.model.value)}
            aria-disabled={choice.disabled !== undefined}
            title={choice.disabled !== undefined ? refusalLabel(choice.disabled) : undefined}
            onClick={() => choice.disabled === undefined && props.onPick("model", choice.value)}
          >
            <span class="choice-menu-text">
              <b>{menuChoice("model", choice).label}</b>
              <Show when={menuChoice("model", choice).detail}>{detail => <small>{detail()}</small>}</Show>
            </span>
            <span class="choice-menu-end">
              <Show when={choice.value === String(props.model.value)} fallback={<span class="tabular">{i() + 1}</span>}>
                <Icon name="check" size={15} />
              </Show>
            </span>
          </button>
          </>
        )}
      </For>
      <Show when={efforts().length > 1 && props.effort}>
        {effort => (
          <>
            <hr class="choice-menu-rule" />
            <button type="button" class="choice-menu-item choice-menu-sub" role="menuitem" aria-expanded={isEffortOpen()}
              onClick={event => {
                event.currentTarget.focus();
                setEffortOpen(v => !v);
              }}>
              <span class="choice-menu-text"><b>{t("sheet.effort")}</b></span>
              <span class="choice-menu-value">{String(effort().value) ? choiceLabel("effort", String(effort().value)) : ""}</span>
              <Icon name="caretRight" size={12} class="choice-menu-caret" />
            </button>
            <Show when={isEffortOpen()}>
              <div class="choice-menu-nest" role="group" aria-label={t("sheet.effort")}>
                <For each={efforts()}>
                  {choice => (
                    <button
                      type="button"
                      class="choice-menu-item"
                      role="menuitemradio"
                      aria-checked={choice.value === String(effort().value)}
                      aria-disabled={choice.disabled !== undefined}
                      onClick={() => choice.disabled === undefined && props.onPick("effort", choice.value)}
                    >
                      <span class="choice-menu-text"><b>{choiceLabel("effort", choice.value)}</b></span>
                      <span class="choice-menu-end">
                        <Show when={choice.value === String(effort().value)}><Icon name="check" size={15} /></Show>
                      </span>
                    </button>
                  )}
                </For>
              </div>
            </Show>
          </>
        )}
      </Show>
      <Show when={props.fast}>
        {fast => (
          <>
            <hr class="choice-menu-rule" />
            <p class="choice-menu-title">
              {t("sheet.fast")}<Show when={isFastOn(fast()) === undefined}> · {t("sheet.unknown")}</Show>
            </p>
            <Show when={isFastOn(fast()) !== undefined} fallback={
              <For each={rowChoices(fast())}>{choice => (
                <button type="button" class="choice-menu-item" role="menuitem" disabled={choice.disabled !== undefined}
                  aria-disabled={choice.disabled !== undefined} onClick={() => props.onPick("fast", choice.value)}>
                  {choiceLabel("fast", choice.value)}
                </button>
              )}</For>
            }>
              <button type="button" class="choice-menu-item choice-menu-switch" role="menuitemcheckbox" aria-checked={isFastOn(fast())}
                onClick={() => props.onPick("fast", isFastOn(fast()) ? "off" : "on")}>
                <span class="choice-menu-text"><b>{t("desk.fastOn")}</b></span>
                <span aria-hidden="true" class="choice-menu-toggle" classList={{ "is-on": isFastOn(fast()) }}><i /></span>
              </button>
            </Show>
          </>
        )}
      </Show>
    </div>
  );
}

/**
 * A setting's choices over the line: a title, each choice with its note and
 * its number, a check on the current one. Numbers and Enter pick, arrows move,
 * Escape or a click elsewhere closes.
 */
function ChoiceMenu(props: { title: string; row: SettingRow; confirmMode: boolean; onPick: (value: string) => void; onClose: () => void }) {
  let menu: HTMLDivElement | undefined;
  const [confirming, setConfirming] = createSignal<string>();
  const choices = () => rowChoices(props.row);
  const current = () => String(props.row.value);
  const disabled = (choice: RowChoice) => choice.disabled !== undefined || props.row.pending !== undefined;
  const choose = (choice: RowChoice, keyboard: boolean) => {
    if (disabled(choice)) return;
    if (props.confirmMode && widensMode(current(), choice.value)) {
      setConfirming(value => value === choice.value ? undefined : choice.value);
      if (keyboard && confirming()) menu?.querySelector<HTMLElement>(".mode-confirm button")?.focus();
    } else props.onPick(choice.value);
  };
  const onKeys = menuKeys(() => menu, props.onClose, true);
  const onKey = (e: KeyboardEvent) => {
    if (onKeys(e)) return;
    const choice = /^[1-9]$/.test(e.key) ? choices()[Number(e.key) - 1] : undefined;
    if (!choice) return;
    e.preventDefault();
    choose(choice, true);
  };
  return (
    <div class="choice-menu" role="menu" aria-label={props.title} ref={menu} onKeyDown={onKey}
      onMouseDown={event => {
        // WebKit can blur the checked row to body before dispatching the next row's click.
        const button = (event.target as Element).closest("button");
        if (button) {
          event.preventDefault();
          button.focus();
        }
      }}
      onFocusOut={event => {
        if (event.relatedTarget) {
          if (!menu?.contains(event.relatedTarget as Node)) props.onClose();
        } else queueMicrotask(() => {
          if (menu?.isConnected && !menu.contains(document.activeElement)) props.onClose();
        });
      }}>
      <p class="choice-menu-title">{props.title}</p>
      <For each={choices()}>
        {(choice, i) => {
          const shown = () => menuChoice(props.row.key, choice);
          const note = () => (choice.disabled !== undefined ? refusalLabel(choice.disabled) : shown().detail);
          return (
            <>
              <button
                type="button"
                class="choice-menu-item"
                role="menuitemradio"
                aria-checked={choice.value === current()}
                aria-disabled={disabled(choice)}
                onClick={event => {
                  event.currentTarget.focus();
                  choose(choice, event.detail === 0);
                }}
              >
                <span class="choice-menu-text">
                  <b>{shown().label}</b>
                  <Show when={note()}>{text => <small>{text()}</small>}</Show>
                </span>
                <span class="choice-menu-end">
                  <Show when={choice.value === current()} fallback={<span class="tabular">{i() + 1}</span>}>
                    <Icon name="check" size={15} />
                  </Show>
                </span>
              </button>
              <Show when={confirming() === choice.value && !disabled(choice)}>
                <ModeConfirm label={choiceLabel(props.row.key, choice.value)} asksComputer={choice.confirm === "computer"}
                  onConfirmed={() => {
                    if (confirming() === choice.value && !disabled(choice)) props.onPick(choice.value);
                  }} />
              </Show>
            </>
          );
        }}
      </For>
    </div>
  );
}

