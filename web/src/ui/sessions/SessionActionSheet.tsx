import { Match, Show, Switch, createSignal } from "solid-js";

import { buzz } from "../../app/haptics";
import { remote } from "../../app/remote";
import { t } from "../../i18n";
import type { HomeEntry } from "../../model/home";
import { TITLE_MAX, cleanTitle } from "../../model/session-actions";
import { Icon } from "../Icon";
import { Sheet } from "../Sheet";
import { isBusy } from "./change-text";
import { DeleteConfirm } from "./DeleteSession";
import { archive, isArchivable, rename, togglePin } from "./SessionMenu";
import "../../styles/session-actions.css";

/** The session whose actions the sheet shows, if open. */
const [target, setTarget] = createSignal<HomeEntry>();
const [view, setView] = createSignal<"actions" | "rename" | "delete">("actions");

/** Opens a home row's actions (a long press): Pin always, as pins are this device's own. */
export function openSessionActions(entry: HomeEntry): boolean {
  buzz();
  setView("actions");
  setTarget(entry);
  return true;
}

/**
 * A phone row's actions, held open: Pin or Unpin, and where the computer takes them Rename with a field of its own,
 * Archive for a Claude Desktop session (a terminal one has none), and Delete, asked again here with what it cannot undo. Delete is greyed with "Stop it first" while a turn runs or
 * waits on the person; an idle session, open on the computer or not, is deleted.
 */
export function SessionActionSheet() {
  const close = () => setTarget(undefined);
  return (
    <Sheet isOpen={target() !== undefined} label={t("actions.menu")} onClose={close}>
      <Show when={target()}>
        {entry => (
          <>
            <header class="sheet-title">
              <b>{entry().title}</b>
              <Show when={entry().folder}><span>{entry().folder}</span></Show>
            </header>
            <Switch>
              <Match when={view() === "actions"}>
                <ActionRows entry={entry()} onRename={() => setView("rename")} onDelete={() => setView("delete")} onDone={close} />
              </Match>
              <Match when={view() === "rename"}>
                <RenameForm entry={entry()} onClose={close} />
              </Match>
              <Match when={view() === "delete"}>
                <DeleteConfirm entry={entry()} onClose={close} />
              </Match>
            </Switch>
          </>
        )}
      </Show>
    </Sheet>
  );
}

function ActionRows(props: { entry: HomeEntry; onRename: () => void; onDelete: () => void; onDone: () => void }) {
  const isPinned = () => remote.pins().includes(props.entry.id);
  return (
    <div class="sa-rows">
      <button class="sheet-row" onClick={() => {
        togglePin(props.entry);
        props.onDone();
      }}>
        <span class="set-icon"><Icon name={isPinned() ? "pushPinSlash" : "pushPin"} size={17} /></span>
        <span>{t(isPinned() ? "actions.unpin" : "actions.pin")}</span>
        <span />
      </button>
      <Show when={remote.canChangeSessions()}>
        <button class="sheet-row" onClick={() => props.onRename()}>
          <span class="set-icon"><Icon name="pencil" size={17} /></span>
          <span>{t("actions.rename")}</span>
          <span />
        </button>
        <Show when={isArchivable(props.entry)}>
          <button class="sheet-row" disabled={isBusy(props.entry.state)} onClick={() => {
            archive(props.entry);
            props.onDone();
          }}>
            <span class="set-icon"><Icon name="archive" size={17} /></span>
            <span class="sheet-text">
              {t("actions.archive")}
              <Show when={isBusy(props.entry.state)}><small>{t("actions.stopFirst")}</small></Show>
            </span>
            <span />
          </button>
        </Show>
        <button class="sheet-row danger" disabled={isBusy(props.entry.state)} onClick={() => props.onDelete()}>
          <span class="set-icon"><Icon name="trash" size={17} /></span>
          <span class="sheet-text">
            {t("actions.delete")}
            <Show when={isBusy(props.entry.state)}><small>{t("actions.stopFirst")}</small></Show>
          </span>
          <span />
        </button>
      </Show>
    </div>
  );
}

/** The new name in a field of its own; Save once it is a changed, valid name. */
function RenameForm(props: { entry: HomeEntry; onClose: () => void }) {
  const [text, setText] = createSignal(props.entry.title);
  const title = () => cleanTitle(text());
  const canSave = () => title() !== undefined && title() !== props.entry.title;
  const save = () => {
    const name = title();
    if (!canSave() || name === undefined) return;
    rename(props.entry, name);
    props.onClose();
  };
  return (
    <form class="sheet-confirm sa-rename" onSubmit={e => {
      e.preventDefault();
      save();
    }}>
      <input
        ref={el => queueMicrotask(() => {
          el.focus();
          el.select();
        })}
        class="sa-field"
        type="text"
        value={text()}
        maxLength={TITLE_MAX}
        enterkeyhint="done"
        aria-label={t("actions.renameLabel", { title: props.entry.title })}
        onInput={e => setText(e.currentTarget.value)}
      />
      <div class="sheet-confirm-actions">
        <button type="button" class="ghost" onClick={() => props.onClose()}>{t("common.cancel")}</button>
        <button type="submit" class="cta" disabled={!canSave()}>
          <Icon name="check" size={17} />
          {t("actions.save")}
        </button>
      </div>
    </form>
  );
}
