import { Match, Show, Switch, createEffect, createSignal, on, type Accessor } from "solid-js";

import { remote } from "../../app/remote";
import { t } from "../../i18n";
import type { BackgroundOutput, BackgroundStop, BackgroundTask } from "../../model/types";
import { Icon } from "../Icon";

/**
 * A background command opened in the list of agents: the end of its output as the computer reads it (asked as it
 * opens, again when it ends and on Refresh), and Stop while it runs, which Claude Code's TaskStop makes on the
 * computer under the session's own permission rules. Output is the command's text, shown as text only.
 */
export function BackgroundView(props: { sessionId: string; task: BackgroundTask }) {
  const [output, setOutput] = createSignal<Accessor<BackgroundOutput>>();
  const ask = () => setOutput(() => remote.backgroundOutput?.(props.sessionId, props.task.id));
  createEffect(on(() => props.task.status, ask));
  const [stop, setStop] = createSignal<Accessor<BackgroundStop>>();
  const stopStep = () => stop()?.()?.step ?? "idle";
  const canStop = () => props.task.status === "running" && remote.stopBackground !== undefined;
  const shown = () => output()?.() ?? ({ status: "none", reason: "unavailable" } as const);
  return (
    <div class="bg-view">
      <Switch>
        <Match when={shown().status === "loading"}><p class="bg-note">{t("background.reading")}</p></Match>
        <Match when={shown().status === "ready" && shown() as Extract<BackgroundOutput, { status: "ready" }>}>
          {ready => (
            <>
              <Show when={ready().isCut}><p class="bg-note">{t("background.cut")}</p></Show>
              <Show when={ready().text.trim()} fallback={<p class="bg-note">{t("background.empty")}</p>}>
                <pre class="bg-output" tabIndex={0} aria-label={t("background.output")}>{ready().text}</pre>
              </Show>
            </>
          )}
        </Match>
        <Match when={shown().status === "none" && shown() as Extract<BackgroundOutput, { status: "none" }>}>
          {none => <p class="bg-note">{t(`background.${none().reason}` as "background.unknown")}</p>}
        </Match>
      </Switch>
      <Switch>
        <Match when={stop()?.()?.step === "refused" && stop()!() as Extract<BackgroundStop, { step: "refused" }>}>
          {refused => (
            <p class="bg-note is-warn" role="status">
              {refused().reason ? t("background.refused", { reason: refused().reason! }) : t("background.refusedPlain")}
            </p>
          )}
        </Match>
        <Match when={stopStep() === "failed"}><p class="bg-note is-warn" role="status">{t("background.failed")}</p></Match>
      </Switch>
      <div class="bg-actions">
        <button class="ghost" type="button" onClick={ask}>
          <Icon name="retry" size={15} />
          {t("background.refresh")}
        </button>
        <Show when={canStop()}>
          <button class="ghost bg-stop" type="button" disabled={stopStep() === "asking"}
            onClick={() => setStop(() => remote.stopBackground!(props.sessionId, props.task.id))}>
            <Icon name="stopFill" size={13} />
            {stopStep() === "asking" ? t("background.stopping") : t("background.stop")}
          </button>
        </Show>
      </div>
    </div>
  );
}
