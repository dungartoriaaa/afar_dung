import { For, Match, Show, Switch, createEffect, createSignal, on, type Accessor } from "solid-js";

import { remote } from "../../app/remote";
import { t } from "../../i18n";
import { accountLabel, canMove, handOffDone, handOffFailure, leavingOrganization } from "../../model/accounts";
import type { Account, HandOffMode, HandOffProgress, Session } from "../../model/types";
import { WorkingMark } from "../Mark";
import { Icon } from "../Icon";
import { Sheet } from "../Sheet";
import "../../styles/hand-off.css";

type Step =
  | { kind: "account" }
  | { kind: "mode"; to: Account }
  | { kind: "organization"; to: Account; mode: HandOffMode; organization: string }
  | { kind: "restart"; to: Account; mode: HandOffMode; confirmed: boolean }
  | { kind: "sent"; to: Account; restart: boolean; progress: Accessor<HandOffProgress> };

/**
 * Continue on another account (ux.md Flow 7): pick the account, Copy or Move,
 * the organization's warning when the conversation leaves one, then restart it
 * there now or later. The computer copies, checks and opens the terminal; the
 * phone then jumps to the resumed session.
 */
export function HandOffSheet(props: { isOpen: boolean; session: Session | undefined; onClose: () => void; onJump: (sessionId: string) => void }) {
  const [step, setStep] = createSignal<Step>({ kind: "account" });
  const computer = () => remote.computer()?.name ?? "";
  const source = () => remote.accounts().find(a => a.id === props.session?.accountId);
  const from = () => accountLabel(source(), props.session?.accountId ?? "");

  createEffect(on(() => props.isOpen, isOpen => {
    if (!isOpen) return;
    setStep({ kind: "account" });
    remote.loadAccounts();
  }));

  // The resumed session is open on the computer: the phone goes to it.
  createEffect(() => {
    const now = step();
    if (now.kind !== "sent") return;
    const progress = now.progress();
    if (progress.step === "done" && progress.isRestarted) props.onJump(progress.newSessionId);
  });

  const pickMode = (to: Account, mode: HandOffMode) => {
    const organization = leavingOrganization(source());
    setStep(organization ? { kind: "organization", to, mode, organization } : { kind: "restart", to, mode, confirmed: false });
  };
  const send = (to: Account, mode: HandOffMode, confirmed: boolean, restart: boolean) => {
    const sessionId = props.session?.id;
    if (!sessionId) return;
    setStep({ kind: "sent", to, restart, progress: remote.handOff(sessionId, to.id, mode, restart, confirmed) });
  };

  return (
    <Sheet isOpen={props.isOpen} label={t("sheet.handOff")} onClose={props.onClose}>
      <header class="sheet-title">
        <b>{t("sheet.handOff")}</b>
        <span>{props.session?.title}</span>
      </header>

      <Switch>
        <Match when={step().kind === "account"}>
          <p class="sheet-note">{t("handoff.pickAccount")}</p>
          <div role="list">
            <For each={remote.accounts()}>
              {account => {
                const isCurrent = () => account.id === props.session?.accountId;
                return (
                  <div role="listitem">
                    <button class="sheet-row" disabled={isCurrent()} onClick={() => setStep({ kind: "mode", to: account })}>
                      <span class="set-icon"><Icon name="userCircle" size={17} /></span>
                      <span class="set-text">
                        <b>{accountLabel(account)}</b>
                        <Show when={account.email || account.organization}>
                          <small>{[account.email, account.organization].filter(Boolean).join(" · ")}</small>
                        </Show>
                      </span>
                      <span class="sheet-value">
                        {isCurrent() ? t("handoff.current") : <Icon name="caretRight" size={14} />}
                      </span>
                    </button>
                  </div>
                );
              }}
            </For>
          </div>
        </Match>

        <Match when={(() => { const s = step(); return s.kind === "mode" ? s : undefined; })()}>
          {now => (
            <>
              <p class="sheet-note">{t("handoff.copyOrMove")}</p>
              <button class="sheet-row" onClick={() => pickMode(now().to, "copy")}>
                <span class="set-icon"><Icon name="copy" size={17} /></span>
                <span class="set-text">
                  <b>{t("handoff.copy")}</b>
                  <small>{t("handoff.copyHint")}</small>
                </span>
                <span class="sheet-value"><Icon name="caretRight" size={14} /></span>
              </button>
              {/* A running session still writes its transcript: Move waits until it ended, and says so. */}
              <button class="sheet-row" disabled={!canMove(props.session)} onClick={() => pickMode(now().to, "move")}>
                <span class="set-icon"><Icon name="arrowRight" size={17} /></span>
                <span class="set-text">
                  <b>{t("handoff.move")}</b>
                  <small>
                    {canMove(props.session)
                      ? t("handoff.moveHint", { from: from(), to: accountLabel(now().to) })
                      : t("handoff.running", { computer: computer() })}
                  </small>
                </span>
                <span class="sheet-value"><Icon name="caretRight" size={14} /></span>
              </button>
            </>
          )}
        </Match>

        <Match when={(() => { const s = step(); return s.kind === "organization" ? s : undefined; })()}>
          {now => (
            <div class="handoff-ask" role="alertdialog" aria-labelledby="handoff-org">
              <span class="handoff-ask-icon"><Icon name="warningCircle" size={18} /></span>
              <b id="handoff-org">
                {t(now().mode === "move" ? "handoff.orgWarning" : "handoff.orgWarningCopy", { org: now().organization, to: accountLabel(now().to) })}
              </b>
              <div class="handoff-actions">
                <button class="ghost" onClick={() => props.onClose()}>{t("common.cancel")}</button>
                <button class="cta" onClick={() => setStep({ kind: "restart", to: now().to, mode: now().mode, confirmed: true })}>
                  {t(now().mode === "move" ? "handoff.move" : "handoff.copy")}
                </button>
              </div>
            </div>
          )}
        </Match>

        <Match when={(() => { const s = step(); return s.kind === "restart" ? s : undefined; })()}>
          {now => (
            <div class="handoff-ask" role="alertdialog" aria-labelledby="handoff-restart">
              <span class="handoff-ask-icon"><Icon name="terminal" size={18} /></span>
              <b id="handoff-restart">{t("handoff.restartTitle", { to: accountLabel(now().to) })}</b>
              <p>{t("handoff.restartHint", { computer: computer(), folder: props.session?.folder ?? "" })}</p>
              <div class="handoff-actions">
                <button class="ghost" onClick={() => send(now().to, now().mode, now().confirmed, false)}>{t("handoff.later")}</button>
                <button class="cta" onClick={() => send(now().to, now().mode, now().confirmed, true)}>{t("handoff.restartNow")}</button>
              </div>
            </div>
          )}
        </Match>

        <Match when={(() => { const s = step(); return s.kind === "sent" ? s : undefined; })()}>
          {now => (
            <Progress progress={now().progress()} restart={now().restart} to={accountLabel(now().to)} computer={computer()} onClose={props.onClose} />
          )}
        </Match>
      </Switch>
    </Sheet>
  );
}

/** Under way, then what came of it; a restarted session is jumped to, so it never shows here for long. */
function Progress(props: { progress: HandOffProgress; restart: boolean; to: string; computer: string; onClose: () => void }) {
  return (
    <div class="handoff-status" classList={{ failed: props.progress.step === "failed" }} role="status" aria-live="polite">
      <Switch>
        <Match when={props.progress.step === "copying" || props.progress.step === "restarting"}>
          <WorkingMark size={18} />
          <span>{props.progress.step === "restarting" ? t("handoff.restarting", { computer: props.computer }) : t("handoff.copying")}</span>
        </Match>
        <Match when={props.progress.step === "done" ? props.progress : undefined}>
          {done => (
            <>
              <Icon name="checkCircle" size={18} />
              <span>{handOffDone(done().isRestarted, props.restart, props.to, props.computer)}</span>
              <button class="ghost" onClick={() => props.onClose()}>{t("common.close")}</button>
            </>
          )}
        </Match>
        <Match when={props.progress.step === "failed" ? props.progress : undefined}>
          {failed => (
            <>
              <Icon name="warningCircle" size={18} />
              <span role="alert">{handOffFailure(failed().reason, props.to, props.computer)}</span>
              <button class="ghost" onClick={() => props.onClose()}>{t("common.close")}</button>
            </>
          )}
        </Match>
      </Switch>
    </div>
  );
}
