import { Show } from "solid-js";

import { remote } from "../../app/remote";
import { t } from "../../i18n";
import { refusalKey } from "../../model/folder-name";
import { Icon } from "../Icon";
import { TrustQuestion } from "../TrustQuestion";
import type { ResumeControls } from "./resume";
import "../../styles/home.css";

/** How long a session with no window stays after its last turn, as the computer ends it (plugin/src/launch/headless.ts IDLE_MS). */
const WINDOWLESS_IDLE_MINUTES = 30;

/**
 * Above a closed thread's composer: Claude Code's trust question before resuming, the question whether to go
 * on with one that may still run outside Afar, or why it could not resume.
 */
export function ResumeDock(props: { resume: ResumeControls }) {
  const computer = () => remote.computer()?.name ?? "";
  return (
    <>
      <Show when={props.resume.asking() !== undefined}>
        <div class="resume-dock">
          <TrustQuestion folder={props.resume.folder()} isHome={props.resume.isHome()} onNo={props.resume.cancel}
            onYes={props.resume.trust} />
        </div>
      </Show>
      <Show when={props.resume.running()}>
        <div class="resume-dock">
          <div class="np-trust" role="alertdialog" aria-labelledby="resume-running-title">
            <b id="resume-running-title">{t("resume.runningTitle")}</b>
            <p>{t("resume.runningBody", { computer: computer() })}</p>
            <div class="np-trust-actions">
              <button class="ghost" onClick={() => props.resume.cancelRunning()}>
                <Icon name="x" size={15} />
                {t("newSession.trustNo")}
              </button>
              <button class="cta" onClick={() => props.resume.resumeAnyway()}>
                <Icon name="arrowRight" size={16} />
                {t("resume.anyway")}
              </button>
            </div>
          </div>
        </div>
      </Show>
      <Show when={props.resume.refusal()}>
        {reason => (
          <p class="resume-dock nt-note" role="alert">
            <Icon name="warningCircle" size={15} />
            {t(refusalKey(reason()), { computer: computer() })}
          </p>
        )}
      </Show>
    </>
  );
}

/** In place of a closed thread's composer when it can be continued only on the computer (the home folder). */
export function ReadOnlyNote() {
  return (
    <p class="resume-dock read-only-note" role="note">
      <Icon name="laptop" size={15} />
      {t("resume.homeOnly", { computer: remote.computer()?.name ?? "" })}
    </p>
  );
}

/** Above a closed thread's composer while a Claude Code without Afar may run it: it reads here, it is controlled there. */
export function ActiveNote() {
  return (
    <p class="thread-note" role="note">
      <Icon name="eye" size={15} />
      {t("thread.activeNote", { computer: remote.computer()?.name ?? "" })}
    </p>
  );
}

/** Under the header of a session Afar started with no window, one quiet line: nothing of it shows on the computer. */
export function WindowlessNote() {
  return (
    <p class="thread-subline" role="note">
      <Icon name="info" size={13} />
      {t("thread.windowlessNote", { computer: remote.computer()?.name ?? "", minutes: WINDOWLESS_IDLE_MINUTES })}
    </p>
  );
}
