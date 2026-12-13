import { t } from "../i18n";
import { Logo } from "../ui/Mark";
import { Icon } from "../ui/Icon";
import "../styles/pair.css";

/** The computer removed this phone; its keys are already gone. */
export function Revoked(props: { computer: string }) {
  return (
    <div class="screen pair">
      <header class="pair-brand">
        <Logo size={18} />
        <span>afar</span>
      </header>
      {/* One card on a wide screen (pair.css); on a phone it adds no box of its own. */}
      <div class="pair-card">
        <main class="pair-main" aria-live="polite">
          <div class="pair-stage">
            <span class="pair-fail"><Icon name="plugs" size={36} /></span>
            <h1 class="pair-title">{t("revoked.title", { computer: props.computer })}</h1>
            <p class="pair-hint">{t("revoked.body")}</p>
          </div>
        </main>
      </div>
    </div>
  );
}
