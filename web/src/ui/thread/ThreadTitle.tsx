import { Show, createSignal, onCleanup } from "solid-js";

import { remote } from "../../app/remote";
import { t } from "../../i18n";
import type { MessageKey } from "../../i18n/en";
import { sessionName } from "../../model/folder-name";
import { reachState } from "../../model/reach";
import type { ThreadState } from "../../model/resume";
import { ConnectionLine } from "../ConnectionLine";

const TICK_MS = 10_000;

/** What a screen reader says for the dot. */
const SPOKEN: Record<ThreadState, MessageKey> = {
  working: "state.working", waiting: "state.waiting", idle: "state.open", active: "state.activeHint", ended: "home.closedState",
};

/**
 * The thread's title, one line, and under it where the session runs: a dot for
 * its state, then "DEV-LAPTOP · shop" as Codex names a thread's place. While the
 * computer is out of reach, that line says so instead. No state: it is starting.
 */
export function ThreadTitle(props: { name: string; folder?: string; state?: ThreadState }) {
  const [now, setNow] = createSignal(Date.now());
  const timer = setInterval(() => setNow(Date.now()), TICK_MS);
  onCleanup(() => clearInterval(timer));
  const isReachable = () => reachState(remote.connection(), remote.linkTimes(), now(), navigator.onLine) === "live";
  const place = () => {
    const project = sessionName({ title: "", folder: props.folder ?? "" });
    return [remote.computer()?.name ?? "", project].filter(Boolean).join(" · ");
  };
  return (
    <>
      <b>{props.name}</b>
      <Show when={isReachable()} fallback={<ConnectionLine />}>
        <span class="thread-place">
          <i class={`thread-dot ${props.state ?? ""}`} aria-hidden="true" />
          <Show when={props.state}>{state => <span class="visually-hidden">{t(SPOKEN[state()])}, </span>}</Show>
          <span>{place()}</span>
        </span>
      </Show>
    </>
  );
}
