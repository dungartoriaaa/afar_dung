import { For, Show } from "solid-js";

import { deviceLocale, localeChoice, setLocale, t, type LocaleChoice } from "../i18n";
import { LOCALE_NAMES, LOCALES } from "../i18n/locales";
import { Icon } from "./Icon";
import { Sheet } from "./Sheet";
import "../styles/settings.css";

/** A language choice as the list names it: each language in itself, Automatic in the app's language. */
export function choiceName(choice: LocaleChoice): string {
  return choice === "auto" ? t("settings.language.auto") : LOCALE_NAMES[choice];
}

/** Every language in its own name, the picked one checked; Automatic first, which follows the phone. */
export function LanguageSheet(props: { isOpen: boolean; onClose: () => void }) {
  const pick = (choice: LocaleChoice) => {
    props.onClose();
    void setLocale(choice);
  };

  return (
    <Sheet isOpen={props.isOpen} label={t("settings.language")} onClose={props.onClose}>
      <header class="sheet-title">
        <b>{t("settings.language")}</b>
      </header>
      <div role="radiogroup" aria-label={t("settings.language")}>
        <LanguageRow choice="auto" onPick={pick} />
        <For each={LOCALES}>{code => <LanguageRow choice={code} onPick={pick} />}</For>
      </div>
    </Sheet>
  );
}

/** One choice; under Automatic, the phone's language it gives. Names carry their lang for screen readers. */
function LanguageRow(props: { choice: LocaleChoice; onPick: (choice: LocaleChoice) => void }) {
  const isPicked = () => localeChoice() === props.choice;
  const device = deviceLocale();
  return (
    <button class="sheet-row lang-row" role="radio" aria-checked={isPicked()} onClick={() => props.onPick(props.choice)}>
      <span class="set-text">
        <span lang={props.choice === "auto" ? undefined : props.choice}>{choiceName(props.choice)}</span>
        <Show when={props.choice === "auto"}>
          <small lang={device}>{LOCALE_NAMES[device]}</small>
        </Show>
      </span>
      <span class="sheet-value">
        <Show when={isPicked()}><Icon name="check" size={16} /></Show>
      </span>
    </button>
  );
}
