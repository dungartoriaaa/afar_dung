import { createSignal } from "solid-js";

import { locale, t } from "../i18n";
import { LOCALE_NAMES } from "../i18n/locales";
import { Icon } from "./Icon";
import { LanguageSheet } from "./LanguageSheet";
import { Logo } from "./Mark";

/**
 * The bar above the first screens, before any computer is paired: the name,
 * and the language, which is all a person can set there (Settings comes later).
 */
export function PairHeader() {
  const [isLanguageOpen, setLanguageOpen] = createSignal(false);
  return (
    <header class="pair-brand">
      <Logo size={18} />
      <span>afar</span>
      <button
        class="pair-lang"
        type="button"
        aria-label={`${t("settings.language")}: ${LOCALE_NAMES[locale()]}`}
        aria-haspopup="dialog"
        onClick={() => setLanguageOpen(true)}
      >
        <Icon name="translate" size={15} />
        <span lang={locale()}>{LOCALE_NAMES[locale()]}</span>
      </button>
      <LanguageSheet isOpen={isLanguageOpen()} onClose={() => setLanguageOpen(false)} />
    </header>
  );
}
