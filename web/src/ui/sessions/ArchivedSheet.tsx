import { For, Match, Show, Switch, createSignal, type Accessor } from "solid-js";

import { remote } from "../../app/remote";
import { t, timeAgo } from "../../i18n";
import { isSettled, type ArchivedSession, type ChangeProgress } from "../../model/session-actions";
import { Icon } from "../Icon";
import { Sheet } from "../Sheet";
import { ChangeStatus, follow } from "./ActionNotice";
import "../../styles/session-actions.css";

// The computer's archived Claude Desktop sessions (protocol `archived.get`), as Claude Desktop's own Archived list:
// each with Restore, which brings it back to Desktop's list and so to the lists here. Asked each time it opens.

const [isOpen, setOpen] = createSignal(false);
/** The newest restore asked in the sheet: said at its top, away from the Restore buttons still in the list. */
const [lastRestore, setLastRestore] = createSignal<Accessor<ChangeProgress>>();

/** Opens the Archived list and asks the computer for it. */
export function openArchived(): void {
  setOpen(true);
  remote.loadArchived();
}

/** The row that opens the Archived list, at the foot of the session lists where the computer archives. */
export function ArchivedEntry(props: { class: string }) {
  return (
    <Show when={remote.canArchiveSessions()}>
      <button class={props.class} aria-haspopup="dialog" onClick={openArchived}>
        <Icon name="archive" size={13} />
        <span>{t("archived.title")}</span>
      </button>
    </Show>
  );
}

/** The sheet: loading, why it cannot be read, none archived, or the sessions newest first. */
export function ArchivedSheet() {
  const state = () => remote.archivedSessions();
  return (
    <Sheet isOpen={isOpen()} label={t("archived.title")} onClose={() => { setOpen(false); setLastRestore(undefined); }}>
      <header class="sheet-title">
        <b>{t("archived.title")}</b>
        <small>{t("archived.hint")}</small>
      </header>
      <Show when={lastRestore()?.().step === "done"}>
        <p class="sa-status sa-archived-done" role="status">
          <Icon name="arrowCounterClockwise" size={17} />
          <span class="sa-notice-text"><b>{t("actions.restoredDone", { computer: computerName() })}</b></span>
        </p>
      </Show>
      <Switch>
        <Match when={state().status === "loading" || state().status === "idle"}>
          <p class="sa-archived-note" role="status"><i class="hspin" aria-hidden="true" />{t("archived.loading")}</p>
        </Match>
        <Match when={state().status === "no-desktop"}>
          <p class="sa-archived-note" role="status"><Icon name="info" size={16} />{t("archived.noDesktop", { computer: computerName() })}</p>
        </Match>
        <Match when={state().status === "failed"}>
          <p class="sa-archived-note failed" role="alert">
            <Icon name="warningCircle" size={16} />
            <span>{t("archived.failed", { computer: computerName() })}</span>
            <button class="ghost sa-archived-retry" onClick={() => remote.loadArchived()}>{t("archived.retry")}</button>
          </p>
        </Match>
        <Match when={state().sessions.length === 0}>
          <p class="sa-archived-note" role="status"><Icon name="archive" size={16} />{t("archived.empty")}</p>
        </Match>
        <Match when={true}>
          <ul class="sa-archived" aria-label={t("archived.title")}>
            <For each={state().sessions}>{session => <ArchivedRow session={session} />}</For>
          </ul>
        </Match>
      </Switch>
    </Sheet>
  );
}

const computerName = () => remote.computer()?.name ?? "";

/** The last folder of a path, as rows name a project. */
const folderOf = (path: string | undefined) => path?.split(/[\\/]+/).filter(Boolean).at(-1) ?? "";

/** One archived session: its title, folder and when it was last active, and Restore with how it goes. */
function ArchivedRow(props: { session: ArchivedSession }) {
  const [progress, setProgress] = createSignal<Accessor<ChangeProgress>>();
  const now = () => progress()?.();
  const isBusy = () => now() !== undefined && !isSettled(now()!);
  const restore = () => {
    const asked = remote.changeSession(props.session.id, "unarchive");
    // The row leaves once restored: the sheet's top says so while it is open, the line at the foot of the screen once closed.
    follow("unarchive", asked, computerName(), isOpen);
    setProgress(() => asked);
    setLastRestore(() => asked);
  };
  return (
    <li class="sa-archived-row">
      <span class="sa-archived-text">
        <b>{props.session.title || t("archived.untitled")}</b>
        <small>
          {folderOf(props.session.path)}
          <Show when={props.session.path && props.session.activeAt}>{" · "}</Show>
          <Show when={props.session.activeAt}>{at => timeAgo(at())}</Show>
        </small>
      </span>
      <button class="ghost sa-archived-restore" disabled={isBusy()} aria-label={t("archived.restoreLabel", { title: props.session.title })}
        onClick={restore}>
        <Show when={isBusy()} fallback={<Icon name="arrowCounterClockwise" size={15} />}><i class="hspin" aria-hidden="true" /></Show>
        <span>{t("archived.restore")}</span>
      </button>
      <div class="sa-archived-status">
        <ChangeStatus progress={now()} action="unarchive" computer={computerName()} />
      </div>
    </li>
  );
}
