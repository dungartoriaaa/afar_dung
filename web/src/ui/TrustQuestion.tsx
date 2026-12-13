import { remote } from "../app/remote";
import { t } from "../i18n";
import { Icon } from "./Icon";

/**
 * The question Claude Code would ask on the computer before starting in a folder, asked here instead. About the
 * home folder (`isHome`) it is asked each time, as Claude Code asks it, and its yes holds for that session only.
 */
export function TrustQuestion(props: { folder: string; isHome?: boolean; onNo: () => void; onYes: () => void }) {
  return (
    <div class="np-trust" role="alertdialog" aria-labelledby="np-trust-title">
      <b id="np-trust-title">{t(props.isHome ? "newSession.trustHomeTitle" : "newSession.trustTitle")}</b>
      <p class="mono">{props.folder}</p>
      <p>{props.isHome ? t("newSession.trustHomeBody", { computer: remote.computer()?.name ?? "" }) : t("newSession.trustBody")}</p>
      <div class="np-trust-actions">
        <button class="ghost" onClick={() => props.onNo()}>
          <Icon name="x" size={15} />
          {t("newSession.trustNo")}
        </button>
        <button class="cta" onClick={() => props.onYes()}>
          <Icon name="shieldCheck" size={16} />
          {t("newSession.trustYes")}
        </button>
      </div>
    </div>
  );
}
