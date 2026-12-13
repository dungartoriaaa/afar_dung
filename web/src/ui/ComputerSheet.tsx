import { Show } from "solid-js";

import { computerStatuses, pickComputer } from "../app/computers";
import { activeRoom, computerChoices, remote } from "../app/remote";
import { t } from "../i18n";
import { ComputerCounts, ComputerDot } from "./AllComputers";
import { ConnectionLine } from "./ConnectionLine";
import { ByKey } from "./home/ByKey";
import { Icon } from "./Icon";
import { PlanMeters } from "./PlanMeters";
import { Sheet } from "./Sheet";
import "../styles/settings.css";

/**
 * The computer shown (tap the home title): the paired computers, the shown one
 * checked with its connection, each other one with its link, what it runs and
 * what waits on the person there, and the shown one's plan usage. Picking another shows it, and notifications
 * move with it.
 */
export function ComputerSheet(props: { isOpen: boolean; onClose: () => void }) {
  const pick = (room: string) => {
    props.onClose();
    void pickComputer(room);
  };
  const isSeveral = () => computerChoices().length > 1;

  return (
    <Sheet isOpen={props.isOpen} label={t("computers.title")} onClose={props.onClose}>
      <header class="sheet-title">
        <b>{t("computers.title")}</b>
      </header>
      <Show when={isSeveral()} fallback={
        <div class="sheet-row">
          <span class="set-icon"><Icon name="laptop" size={17} /></span>
          <span class="set-text">
            <b>{remote.computer()?.name}</b>
            <ConnectionLine />
          </span>
          <span />
        </div>
      }>
        <div role="radiogroup" aria-label={t("computers.title")}>
          <ByKey each={computerStatuses(Date.now())} key={c => c.room}>
            {computer => {
              const isShown = () => computer().room === activeRoom();
              return (
                <button class="sheet-row" role="radio" aria-checked={isShown()} onClick={() => pick(computer().room)}>
                  <span class="set-icon"><Icon name="laptop" size={17} /></span>
                  <span class="set-text">
                    <b>{computer().name}</b>
                    <Show when={isShown()} fallback={<span class="cs-line"><ComputerDot reach={computer().reach} /><ComputerCounts status={computer()} /></span>}>
                      <ConnectionLine />
                    </Show>
                  </span>
                  <span class="sheet-value">
                    <Show when={isShown()}><Icon name="check" size={16} /></Show>
                  </span>
                </button>
              );
            }}
          </ByKey>
        </div>
      </Show>

      <UsageMeter />
      <Show when={isSeveral()}>
        <p class="sheet-note">{t("computers.note")}</p>
      </Show>
    </Sheet>
  );
}

/**
 * The computer's plan usage: a meter for each window the account has (only
 * the week on some plans, the 5-hour window as well on others), each with
 * when it resets. Nothing when the computer has no reading.
 */
export function UsageMeter() {
  return (
    <Show when={remote.usage()}>
      {usage => <PlanMeters limits={usage().limits} title={t("usage.title")} />}
    </Show>
  );
}
