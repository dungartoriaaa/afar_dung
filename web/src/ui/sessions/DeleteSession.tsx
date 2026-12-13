import { Show, createEffect, createSignal, type Accessor } from "solid-js";

import { remote } from "../../app/remote";
import { t } from "../../i18n";
import type { HomeEntry } from "../../model/home";
import type { ChangeProgress } from "../../model/session-actions";
import { Icon } from "../Icon";
import { Sheet } from "../Sheet";
import { ChangeStatus } from "./ActionNotice";

/** The session the desktop's Delete dialog asks about, if open. */
const [asked, setAsked] = createSignal<HomeEntry>();

/** Opens the Delete dialog for a session (the sidebar's menu). */
export const askDelete = (entry: HomeEntry) => setAsked(entry);

/**
 * The question before a delete, the session named and that it cannot be undone, then where the ask stands:
 * confirm on the computer, refused and why, or archived instead. It closes itself once deleted.
 */
export function DeleteConfirm(props: { entry: HomeEntry; onClose: () => void }) {
  const computer = () => remote.computer()?.name ?? "";
  const [progress, setProgress] = createSignal<Accessor<ChangeProgress>>();
  const now = () => progress()?.();
  const isBusy = () => now()?.step === "asking" || now()?.step === "waiting";
  /** Answered, and not by deleting it: only Close is left. */
  const isOver = () => now()?.step === "refused" || now()?.step === "done";
  createEffect(() => {
    const step = now();
    if (step?.step === "done" && !step.isArchived) props.onClose();
  });

  return (
    <div class="sheet-confirm sa-delete" role="alertdialog" aria-label={t("actions.deleteTitle")}>
      <p>{t("actions.deleteBody", { title: props.entry.title, computer: computer() })}</p>
      <ChangeStatus progress={now()} action="delete" computer={computer()} />
      <div class="sheet-confirm-actions">
        <button class="ghost" onClick={() => props.onClose()}>{t(isOver() ? "common.close" : "common.cancel")}</button>
        <Show when={!isOver()}>
          <button class="cta danger" disabled={isBusy()} onClick={() => setProgress(() => remote.changeSession(props.entry.id, "delete"))}>
            <Show when={isBusy()} fallback={<Icon name="trash" size={17} />}><i class="hspin" aria-hidden="true" /></Show>
            {t(isBusy() ? "actions.deleting" : "actions.delete")}
          </button>
        </Show>
      </div>
    </div>
  );
}

/** The desktop's Delete dialog, opened from a sidebar row's menu. */
export function DeleteDialog() {
  return (
    <Sheet isOpen={asked() !== undefined} label={t("actions.deleteTitle")} onClose={() => setAsked(undefined)}>
      <Show when={asked()}>
        {entry => (
          <>
            <header class="sheet-title"><b>{t("actions.deleteTitle")}</b></header>
            <DeleteConfirm entry={entry()} onClose={() => setAsked(undefined)} />
          </>
        )}
      </Show>
    </Sheet>
  );
}
