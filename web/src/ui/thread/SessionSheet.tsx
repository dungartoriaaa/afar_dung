import { For, Match, Show, Switch, createEffect, createSignal, on } from "solid-js";

import { t } from "../../i18n";
import type { MessageKey } from "../../i18n/en";
import type { AgentSummary, Session, SessionSettings, SessionUsage, SettingRow } from "../../model/types";
import { canKeepAwake, isKeptAwake, setKeepAwake } from "../../app/wake-lock";
import { remote } from "../../app/remote";
import { sessionWhere } from "../../model/environment";
import { Icon } from "../Icon";
import { Meter, PlanMeters } from "../PlanMeters";
import { Switch as Toggle } from "../Switch";
import type { IconName } from "../icons";
import { moveRadio } from "../radio-keys";
import { Sheet } from "../Sheet";
import { ModeConfirm } from "./ModeConfirm";
import { widensMode } from "./mode-switch";
import { choiceLabel, menuChoice, refusalLabel, rowChoices, startsMore, valueLabel } from "./setting-labels";

const ROW_ICONS: Record<string, IconName> = { model: "brain", permissionMode: "shieldCheck", effort: "gauge", fast: "lightning" };
/** Rows the phone knows read in its own language; others keep the computer's label. */
const ROW_LABELS: Record<string, MessageKey> = {
  model: "sheet.model", permissionMode: "sheet.mode", effort: "sheet.effort", fast: "sheet.fast",
};

function rowLabel(row: SettingRow): string {
  const key = ROW_LABELS[row.key];
  return key ? t(key) : row.label;
}

/**
 * The session sheet (ux.md): the settings this computer lets the phone change,
 * the Chrome profile the session uses and whether it is connected, the slash
 * commands, Continue on another account, and Stop while Claude works.
 */
export function SessionSheet(props: SessionDetailsProps & { isOpen: boolean; onClose: () => void }) {
  return (
    <Sheet isOpen={props.isOpen} label={props.session?.title ?? ""} onClose={props.onClose}>
      <SessionDetails {...props} />
    </Sheet>
  );
}

export interface SessionDetailsProps {
  session: Session | undefined;
  settings: SessionSettings;
  onSet: (key: string, value: string) => void;
  onCommands: () => void;
  onStop: () => void;
  /** Set when the computer has another account to continue on. */
  onHandOff?: (() => void) | undefined;
  /** Takes the session off the phones, offered where the computer allows it (`settings.canHide`). */
  onHide: () => void;
  /** The session's subagents; a row opens their list while there are any. */
  agents?: AgentSummary[];
  onAgents?: () => void;
  computer: string;
  /** The desktop's Environment panel shows the title, settings and meters elsewhere: only the session's own rows here. */
  isCompact?: boolean;
}

/** The session sheet's rows, also the desktop side panel's Session tab. */
export function SessionDetails(props: SessionDetailsProps) {
  const [openKey, setOpenKey] = createSignal<string>();
  const [isHiding, setHiding] = createSignal(false);
  const isWorking = () => props.session?.state === "working";
  /** "Terminal · me@example.com": where it runs and on which account, as far as the computer says. */
  const where = () => (props.session ? sessionWhere(props.session, remote.accounts()) : "");

  return (
    <>
      <Show when={!props.isCompact}>
      <header class="sheet-title">
        <b>{props.session?.title}</b>
        <span>{props.session?.folder}</span>
        <Show when={where()}><small>{where()}</small></Show>
      </header>

      <Switch>
        <Match when={props.settings.status === "loading"}>
          <div class="thread-skel" aria-hidden="true">
            <span class="skel" />
            <span class="skel short" />
          </div>
        </Match>
        <Match when={props.settings.status === "unavailable"}>
          <p class="sheet-note">{t("sheet.unavailable")}</p>
        </Match>
        <Match when={props.settings.status === "ready"}>
          <For each={props.settings.rows}>
            {row => <SettingChoice row={row} isOpen={openKey() === row.key} onToggle={() => setOpenKey(k => (k === row.key ? undefined : row.key))} onPick={value => props.onSet(row.key, value)} />}
          </For>
          <Show when={props.settings.usage}>{usage => <Meters usage={usage()} />}</Show>
        </Match>
      </Switch>
      </Show>

      <Show when={props.session?.chrome}>
        {chrome => (
          <div class="sheet-row">
            <span class="set-icon"><Icon name="chrome" size={17} /></span>
            <span>{t("sheet.chrome", { profile: chrome().profile })}</span>
            <span class="sheet-value">{t(chrome().isConnected ? "sheet.chromeConnected" : "sheet.chromeNotConnected")}</span>
          </div>
        )}
      </Show>

      <Show when={props.session?.alsoVisible}>
        <div class="sheet-row">
          <span class="set-icon"><Icon name="eye" size={17} /></span>
          <span class="sheet-text">
            {t("sheet.alsoVisible")}
            <small>{t("sheet.alsoVisibleHint")}</small>
          </span>
          <span />
        </div>
      </Show>

      {/* The Screen Wake Lock while a thread is open; hidden where the browser has none. */}
      <Show when={canKeepAwake()}>
        <div class="sheet-row">
          <span class="set-icon"><Icon name="sun" size={17} /></span>
          <span class="sheet-text">
            {t("sheet.keepAwake")}
            <small>{t("sheet.keepAwakeHint")}</small>
          </span>
          <span class="sheet-value"><Toggle isOn={isKeptAwake()} label={t("sheet.keepAwake")} onChange={setKeepAwake} /></span>
        </div>
      </Show>

      <Show when={props.agents?.length ? props.onAgents : undefined}>
        {onAgents => (
          <button class="sheet-row" onClick={() => onAgents()()}>
            <span class="set-icon"><Icon name="robot" size={17} /></span>
            <span>{t("agents.title")}</span>
            <span class="sheet-value">
              <AgentsCount agents={props.agents ?? []} />
              <Icon name="caretRight" size={14} />
            </span>
          </button>
        )}
      </Show>

      <button class="sheet-row" onClick={props.onCommands}>
        <span class="set-icon"><Icon name="terminal" size={17} /></span>
        <span>{t("sheet.commands")}</span>
        <span class="sheet-value"><Icon name="caretRight" size={14} /></span>
      </button>

      <Show when={props.onHandOff}>
        {onHandOff => (
          <button class="sheet-row" onClick={() => onHandOff()()}>
            <span class="set-icon"><Icon name="userSwitch" size={17} /></span>
            <span>{t("sheet.handOff")}</span>
            <span class="sheet-value"><Icon name="caretRight" size={14} /></span>
          </button>
        )}
      </Show>

      {/* Hide from phones (ux.md), as /afar hide; brought back with /afar show on the computer. */}
      <Show when={props.settings.canHide}>
        <Show when={isHiding()} fallback={
          <button class="sheet-row" onClick={() => setHiding(true)}>
            <span class="set-icon"><Icon name="eyeSlash" size={17} /></span>
            <span>{t("sheet.hide")}</span>
            <span />
          </button>
        }>
          <div class="sheet-confirm" role="alertdialog" aria-label={t("sheet.hide")}>
            <p>{t("sheet.hideConfirm", { computer: props.computer })}</p>
            <div class="sheet-confirm-actions">
              <button class="ghost" onClick={() => setHiding(false)}>{t("common.cancel")}</button>
              <button class="cta" onClick={() => {
                setHiding(false);
                props.onHide();
              }}>
                <Icon name="eyeSlash" size={17} />
                {t("sheet.hideAction")}
              </button>
            </div>
          </div>
        </Show>
      </Show>

      <Show when={isWorking()}>
        <button class="sheet-row danger" onClick={props.onStop}>
          <span class="set-icon"><Icon name="stopFill" size={14} /></span>
          <span>{t("sheet.stop")}</span>
          <span />
        </button>
      </Show>
    </>
  );
}

/** 84k, 1M, 1.2M: the way the status line writes token counts. */
function tokens(count: number): string {
  if (count >= 1_000_000) return `${Number((count / 1_000_000).toFixed(1))}M`;
  if (count >= 1_000) return `${Math.round(count / 1_000)}k`;
  return String(count);
}

/** Context window and plan limits, read from the computer each time the sheet opens. */
export function Meters(props: { usage: SessionUsage }) {
  const context = () => {
    const { contextTokens: used, contextWindow: window, contextPercent: percent = 0 } = props.usage;
    return used !== undefined && window ? `${percent}% · ${t("sheet.tokens", { used: tokens(used), window: tokens(window) })}` : `${percent}%`;
  };
  return (
    <div class="meters">
      <Show when={props.usage.contextPercent !== undefined}>
        <Meter label={t("sheet.context")} percent={props.usage.contextPercent ?? 0} text={context()} />
      </Show>
      <PlanMeters limits={props.usage.limits} />
    </div>
  );
}

// Claude Code's /effort also saves the level as the default for new sessions (seen on 2.1.339).
const ROW_NOTES: Partial<Record<string, MessageKey>> = { effort: "sheet.effortNote" };

/**
 * A row and, opened, its choices: a greyed one shows why the computer will not
 * take it from the phone. A mode that lets Claude do more is confirmed first
 * (ModeConfirm); while one waits on the computer, the row says so and nothing
 * else is picked.
 */
function SettingChoice(props: { row: SettingRow; isOpen: boolean; onToggle: () => void; onPick: (value: string) => void }) {
  const choices = () => rowChoices(props.row);
  const note = () => ROW_NOTES[props.row.key];
  const [confirming, setConfirming] = createSignal<string>();
  const isModel = () => props.row.key === "model";
  const [highlightedModel, setHighlightedModel] = createSignal<string>();
  createEffect(on(() => props.isOpen, () => setHighlightedModel(undefined)));
  const selected = () => (isModel() ? highlightedModel() : undefined) ?? String(props.row.value);
  const tabStop = () => {
    const enabled = choices().filter(choice => choice.disabled === undefined);
    return (enabled.find(choice => choice.value === selected()) ?? enabled[0])?.value;
  };
  const isWider = (value: string) => props.row.key === "permissionMode" && widensMode(String(props.row.value), value);
  const pick = (value: string) => {
    setConfirming(undefined);
    props.onPick(value);
    props.onToggle();
  };
  return (
    <>
      <button class="sheet-row" aria-expanded={props.isOpen} disabled={choices().length < 2} onClick={props.onToggle}>
        <span class="set-icon"><Icon name={ROW_ICONS[props.row.key] ?? "gear"} size={17} /></span>
        <span>{rowLabel(props.row)}</span>
        <span class="sheet-value">
          {valueLabel(props.row)}
          <Show when={choices().length > 1}>
            <Icon name="caretDown" size={12} />
          </Show>
        </span>
      </button>
      <Show when={props.isOpen}>
        <div class="sheet-choices" role="radiogroup" aria-label={rowLabel(props.row)}
          onKeyDown={event => {
            if (!isModel()) return;
            const next = moveRadio(event);
            if (next) setHighlightedModel(next.value);
          }}>
          <For each={choices()}>
            {(choice, i) => (
              <>
                <Show when={startsMore(choices(), i())}><p class="sheet-note">{t("sheet.moreModels")}</p></Show>
                <button
                  class="sheet-choice"
                  classList={{ "has-reason": choice.disabled !== undefined }}
                  role="radio"
                  value={choice.value}
                  tabIndex={isModel() && choice.value !== tabStop() ? -1 : 0}
                  aria-checked={choice.value === selected()}
                  disabled={choice.disabled !== undefined || props.row.pending !== undefined}
                  onClick={() => {
                    if (!isWider(choice.value)) return pick(choice.value);
                    setConfirming(value => (value === choice.value ? undefined : choice.value));
                  }}
                >
                  <span class="choice-text">
                    {menuChoice(props.row.key, choice).label}
                    <Show when={!choice.disabled && menuChoice(props.row.key, choice).detail}>
                      {detail => <small class="choice-reason">{detail()}</small>}
                    </Show>
                    <Show when={choice.disabled}>{reason => <small class="choice-reason">{refusalLabel(reason())}</small>}</Show>
                  </span>
                  <Show when={choice.value === selected()}>
                    <Icon name="check" size={15} />
                  </Show>
                </button>
                <Show when={confirming() === choice.value}>
                  <ModeConfirm
                    label={choiceLabel(props.row.key, choice.value)}
                    asksComputer={choice.confirm === "computer"}
                    onConfirmed={() => pick(choice.value)}
                  />
                </Show>
              </>
            )}
          </For>
          <Show when={note()}>{key => <p class="sheet-note">{t(key())}</p>}</Show>
        </div>
      </Show>
      <Show when={props.row.pending}>
        {value => (
          <p class="sheet-note mode-note" role="status">
            <Icon name="laptop" size={14} />
            {t("sheet.modeWaiting", { mode: choiceLabel(props.row.key, value()) })}
          </p>
        )}
      </Show>
      <Show when={!props.row.pending && props.row.notApplied}>
        {value => <p class="sheet-note mode-note" role="status">{t("sheet.modeNotSwitched", { mode: choiceLabel(props.row.key, value()) })}</p>}
      </Show>
    </>
  );
}

/** "2 working" while any work, else how many the list holds. */
function AgentsCount(props: { agents: AgentSummary[] }) {
  const working = () => props.agents.filter(agent => agent.status === "running").length;
  return <span>{working() ? t("agents.workingShort", { count: working() }) : props.agents.length}</span>;
}
