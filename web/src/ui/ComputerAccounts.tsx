import { For, Show, onMount } from "solid-js";

import { remote } from "../app/remote";
import { t } from "../i18n";
import { accountLabel, accountLine } from "../model/accounts";
import { Icon } from "./Icon";

/**
 * Settings' list of the shown computer's Claude Code accounts, read only: a session takes its account when it
 * starts, so they are added, removed, moved between and picked for new sessions in the dashboard on the computer.
 * A computer whose Afar does not list its accounts shows nothing.
 */
export function ComputerAccounts() {
  onMount(() => remote.loadAccounts());
  const computer = () => remote.computer()?.name ?? "";
  return (
    <Show when={remote.accounts().length ? remote.accounts() : undefined}>
      {accounts => (
        <section aria-labelledby="set-accounts">
          <h2 id="set-accounts" class="group-label">{t("settings.accounts", { computer: computer() })}</h2>
          <div class="set-card">
            <For each={accounts()}>
              {account => (
                <div class="set-row">
                  <span class="set-icon" classList={{ on: account.isPreferred === true }}><Icon name="userCircle" size={17} /></span>
                  <span class="set-text">
                    {accountLabel(account)}
                    <Show when={accountLine(account)}>{line => <small>{line()}</small>}</Show>
                  </span>
                  <Show when={account.isPreferred}><span class="set-value">{t("settings.accountNewSessions")}</span></Show>
                </div>
              )}
            </For>
            <div class="set-row">
              <span class="set-icon"><Icon name="laptop" size={17} /></span>
              <span class="set-text">
                {t("settings.accountsDashboard")}
                <small>{t("settings.accountsDashboardHint", { computer: computer() })}</small>
              </span>
            </div>
          </div>
        </section>
      )}
    </Show>
  );
}
