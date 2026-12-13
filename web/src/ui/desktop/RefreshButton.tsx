import { refreshKeys } from "../../app/desktop";
import { refreshNow, refreshView } from "../../app/refresh";
import { t } from "../../i18n";
import { Icon } from "../Icon";
import "../../styles/pull.css";

/**
 * A computer's refresh (app/refresh.ts), in a header beside its other buttons:
 * the arrows turn while it runs, and its tip names the shortcut. `class` takes
 * the header's own button look.
 */
export function RefreshButton(props: { class: string; size: number }) {
  return (
    <button
      class={`${props.class} refresh-button`}
      classList={{ "is-busy": refreshView().isBusy }}
      aria-label={t("refresh.action")}
      aria-keyshortcuts={refreshKeys.aria}
      aria-busy={refreshView().isBusy}
      data-tip={`${t("refresh.action")} · ${refreshKeys.shown}`}
      onClick={() => void refreshNow()}
    >
      <Icon name="retry" size={props.size} />
    </button>
  );
}
