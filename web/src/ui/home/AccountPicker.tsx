import { For, Show, createSignal } from "solid-js";

import { t } from "../../i18n";
import { accountLabel } from "../../model/accounts";
import { environmentChoiceLabel, environmentReason, type EnvironmentChoice } from "../../model/environment";
import type { Account, EnvironmentId } from "../../model/types";
import { Icon } from "../Icon";
import type { IconName } from "../icons";
import { Sheet } from "../Sheet";

/** A row of the picker: its name, a line under it, and why it cannot be picked now. */
export interface PickerOption {
  key: string;
  icon: IconName;
  label: string;
  detail?: string;
  reason?: string;
}

const accountDetail = (account: Account) => [account.email, account.organization].filter(Boolean).join(" · ") || undefined;

/** The computer's accounts, for a computer that starts a new session under any of them and says nothing of where. */
export function accountOptions(accounts: readonly Account[]): PickerOption[] {
  return accounts.map(account => ({ key: account.id, icon: "userCircle", label: accountLabel(account), detail: accountDetail(account) }));
}

const ENVIRONMENT_ICONS: Record<EnvironmentId, IconName> = { desktop: "monitor", terminal: "terminal", vscode: "code" };

/** Claude Desktop, a terminal per account, VS Code: where the computer starts a new session, and why not where it cannot. */
export function environmentOptions(choices: readonly EnvironmentChoice[], accounts: readonly Account[], computer: string): PickerOption[] {
  return choices.map(choice => {
    const detail = choice.account && accountDetail(choice.account);
    return {
      key: choice.key, icon: ENVIRONMENT_ICONS[choice.environment], label: environmentChoiceLabel(choice, accounts),
      ...(detail && { detail }), ...(choice.reason && { reason: environmentReason(choice.reason, computer) }),
    };
  });
}

/**
 * Where a new session starts, or under which of the computer's Claude Code accounts: a chip naming it, and a sheet
 * to pick another; one that cannot start now shows greyed with why. Adding, removing and signing in stay on the
 * computer, where /login has a keyboard; the sheet says so.
 */
export function AccountPicker(props: {
  title: string;
  options: readonly PickerOption[];
  current: PickerOption | undefined;
  onPick: (key: string) => void;
}) {
  const [isOpen, setOpen] = createSignal(false);
  return (
    <>
      <button type="button" class="nt-account" aria-label={props.title} onClick={() => setOpen(true)}>
        <Icon name={props.current?.icon ?? "userCircle"} size={15} />
        <span>{props.current?.label ?? props.title}</span>
        <Icon name="caretDown" size={11} />
      </button>
      <Sheet isOpen={isOpen()} label={props.title} onClose={() => setOpen(false)}>
        <header class="sheet-title">
          <b>{props.title}</b>
        </header>
        <div role="list">
          <For each={props.options}>
            {option => (
              <button
                class="sheet-row"
                classList={{ "has-reason": option.reason !== undefined }}
                role="listitem"
                aria-current={option.key === props.current?.key}
                disabled={option.reason !== undefined}
                onClick={() => {
                  props.onPick(option.key);
                  setOpen(false);
                }}
              >
                <span class="set-icon"><Icon name={option.icon} size={17} /></span>
                <span class="set-text">
                  <b>{option.label}</b>
                  <Show when={option.detail}>{detail => <small>{detail()}</small>}</Show>
                  <Show when={option.reason}>{reason => <small class="nt-reason">{reason()}</small>}</Show>
                </span>
                <span class="sheet-value">
                  <Show when={option.key === props.current?.key}><Icon name="check" size={16} /></Show>
                </span>
              </button>
            )}
          </For>
        </div>
        <p class="sheet-note">{t("newThread.accountsOnComputer")}</p>
      </Sheet>
    </>
  );
}
