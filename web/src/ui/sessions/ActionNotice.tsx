import { Match, Show, Switch, createEffect, createSignal, on, onCleanup, type Accessor } from "solid-js";

import { t } from "../../i18n";
import type { ChangeProgress, SessionAction } from "../../model/session-actions";
import { Icon } from "../Icon";
import { notDoneText, refusalText } from "./change-text";
import "../../styles/session-actions.css";

/** How long a refusal stays before it goes on its own. */
const SHOWN_MS = 6_000;

interface Followed {
  action: SessionAction;
  progress: Accessor<ChangeProgress>;
  computer: string;
  /** True while the screen that asked shows the change itself, where the line would cover its next actions. */
  isQuiet?: Accessor<boolean>;
}

const [followed, setFollowed] = createSignal<Followed>();

/**
 * Follows a rename, archive or restore: the notice speaks while the computer waits for the person to confirm there,
 * when it refused (the list has gone back) or archived instead, and once an archive or restore is done.
 */
export function follow(action: SessionAction, progress: Accessor<ChangeProgress>, computer: string, isQuiet?: Accessor<boolean>): void {
  setFollowed({ action, progress, computer, isQuiet });
}

/** One line at the foot of the screen for the newest change followed; a close button, and it goes once done. */
export function ActionNotice() {
  const [isShown, setShown] = createSignal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));
  createEffect(on(() => followed()?.progress(), progress => {
    clearTimeout(timer);
    const step = progress?.step;
    setShown(step === "waiting" || step === "refused" || step === "unknown" || (step === "done" && (progress?.isArchived === true || isArchiving())));
    if (step === "refused" || step === "done" || step === "unknown") timer = setTimeout(() => setShown(false), SHOWN_MS);
  }));
  const progress = () => followed()?.progress();
  /** An archive or a restore asked here: said once done, as the session moves between the lists. */
  const isArchiving = () => followed()?.action === "archive" || followed()?.action === "unarchive";
  const refused = () => {
    const now = progress();
    return now?.step === "refused" ? now : undefined;
  };

  return (
    <div class="sa-notice-place" role="status" aria-live="polite">
      <Show when={isShown() && !followed()?.isQuiet?.() && followed()}>
        {shown => (
          <div class="sa-notice" classList={{ failed: !!refused() }}>
            <Switch>
              <Match when={progress()?.step === "waiting"}>
                <i class="hspin" aria-hidden="true" />
                <span class="sa-notice-text">
                  <b>{t("actions.confirmOn", { computer: shown().computer })}</b>
                  <small>{t("actions.confirmOnHint")}</small>
                </span>
              </Match>
              <Match when={refused()}>
                {now => (
                  <>
                    <Icon name="warningCircle" size={17} />
                    <span class="sa-notice-text">
                      <b>{notDoneText(shown().action)}</b>
                      <small>{refusalText(now().reason, shown().computer)}</small>
                    </span>
                  </>
                )}
              </Match>
              <Match when={progress()?.step === "done" && isArchiving()}>
                <Icon name={shown().action === "archive" ? "archive" : "arrowCounterClockwise"} size={17} />
                <span class="sa-notice-text">
                  <b>{t(shown().action === "archive" ? "actions.archivedDone" : "actions.restoredDone", { computer: shown().computer })}</b>
                  <Show when={shown().action === "archive"}><small>{t("actions.archivedHint")}</small></Show>
                </span>
              </Match>
              <Match when={progress()?.step === "unknown"}>
                <Icon name="info" size={17} />
                <span>{t(shown().action === "delete" ? "actions.deleteUnknown" : "actions.restoreUnknown", { computer: shown().computer })}</span>
              </Match>
              <Match when={progress()?.step === "done"}>
                <Icon name="info" size={17} />
                <span class="sa-notice-text"><b>{t("actions.archived")}</b></span>
              </Match>
            </Switch>
            <button class="ib" aria-label={t("common.close")} onClick={() => setShown(false)}>
              <Icon name="x" size={14} />
            </button>
          </div>
        )}
      </Show>
    </div>
  );
}

const reasonOf = (progress: ChangeProgress | undefined) => (progress?.step === "refused" ? progress.reason : undefined);

/** Where a delete stands, under its question: confirm on the computer, why not, or archived instead. */
export function ChangeStatus(props: { progress: ChangeProgress | undefined; action: SessionAction; computer: string }) {
  return (
    <Switch>
      <Match when={props.progress?.step === "waiting"}>
        <p class="sa-status" role="status">
          <i class="hspin" aria-hidden="true" />
          <span class="sa-notice-text">
            <b>{t("actions.confirmOn", { computer: props.computer })}</b>
            <small>{t("actions.confirmOnHint")}</small>
          </span>
        </p>
      </Match>
      <Match when={reasonOf(props.progress)}>
        {reason => (
          <p class="sa-status failed" role="alert">
            <Icon name="warningCircle" size={17} />
            <span class="sa-notice-text">
              <b>{notDoneText(props.action)}</b>
              <small>{refusalText(reason(), props.computer)}</small>
            </span>
          </p>
        )}
      </Match>
      <Match when={props.progress?.step === "done" && props.progress.isArchived}>
        <p class="sa-status" role="status">
          <Icon name="info" size={17} />
          <span class="sa-notice-text"><b>{t("actions.archived")}</b></span>
        </p>
      </Match>
      <Match when={props.progress?.step === "unknown"}>
        <p class="sa-status" role="status">
          <Icon name="info" size={17} />
          <span>{t(props.action === "delete" ? "actions.deleteUnknown" : "actions.restoreUnknown", { computer: props.computer })}</span>
        </p>
      </Match>
    </Switch>
  );
}
