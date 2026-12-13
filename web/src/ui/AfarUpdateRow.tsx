import { Match, Show, Switch, createSignal } from "solid-js";

import { t } from "../i18n";
import type { MessageKey } from "../i18n/en";
import { isUpdating, type UpdateReason } from "../model/afar-update";
import type { RemoteClient } from "../remote/client";
import { Icon } from "./Icon";
import { Logo, WorkingMark } from "./Mark";

/** What each failure says, and whether asking again may help. */
const FAILED: Record<UpdateReason, { line: MessageKey; canRetry: boolean }> = {
  "no-claude": { line: "settings.update.noClaude", canRetry: false },
  "not-github": { line: "settings.update.notGithub", canRetry: false },
  busy: { line: "settings.update.busy", canRetry: true },
  failed: { line: "settings.update.failed", canRetry: true },
  timeout: { line: "settings.update.timeout", canRetry: true },
};

/**
 * Settings' row for a newer Afar on one computer: offered by its session list, updated there after a confirm here,
 * then how it went. Nothing shows while the computer is up to date, was installed another way, or runs an older Afar.
 */
export function AfarUpdateRow(props: { client: RemoteClient | undefined; computer: string }) {
  const [isConfirming, setConfirming] = createSignal(false);
  const offer = () => props.client?.afarUpdate();
  const progress = () => props.client?.afarUpdating();
  const reloaded = () => {
    const shown = progress();
    return shown?.step === "reloading" ? shown : undefined;
  };
  const failure = () => {
    const shown = progress();
    return shown?.step === "failed" ? FAILED[shown.reason] : undefined;
  };
  const update = () => {
    setConfirming(false);
    props.client?.updateAfar();
  };

  return (
    <Switch>
      <Match when={isUpdating(progress())}>
        <div class="set-row" role="status">
          <span class="set-icon on"><WorkingMark size={16} /></span>
          <span class="set-text">{t("settings.update.updating")}</span>
        </div>
      </Match>
      <Match when={reloaded()}>
        {done => (
          <div class="set-row" role="status">
            <span class="set-icon on"><Icon name="checkCircle" size={17} /></span>
            <span class="set-text">
              {t("settings.update.done", { version: done().version })}
              <small>{t("settings.update.doneHint")}</small>
            </span>
          </div>
        )}
      </Match>
      <Match when={progress()?.step === "current"}>
        <div class="set-row" role="status">
          <span class="set-icon"><Icon name="checkCircle" size={17} /></span>
          <span class="set-text">{t("settings.update.current")}</span>
        </div>
      </Match>
      <Match when={offer() && isConfirming()}>
        <div class="set-confirm" role="alertdialog" aria-label={t("settings.update.action")}>
          <p>{t("settings.update.confirm", { computer: props.computer })}</p>
          <div class="set-confirm-actions">
            <button class="ghost" onClick={() => setConfirming(false)}>{t("common.cancel")}</button>
            <button class="cta" onClick={update}>
              <Icon name="downloadSimple" size={17} />
              {t("settings.update.action")}
            </button>
          </div>
        </div>
      </Match>
      <Match when={offer()}>
        {release => (
          <div class="set-row">
            <span class="set-icon on"><Logo size={17} /></span>
            <span class="set-text">
              {t("settings.update.available", { latest: release().latest })}
              <small>{t("settings.update.running", { running: release().running })}</small>
              <Show when={failure()}>{said => <small class="is-warn" role="status">{t(said().line)}</small>}</Show>
            </span>
            <Show when={failure()?.canRetry !== false}>
              <button class="set-update" onClick={() => setConfirming(true)}>
                <Icon name="downloadSimple" size={15} />
                {t("settings.update.action")}
              </button>
            </Show>
          </div>
        )}
      </Match>
    </Switch>
  );
}
