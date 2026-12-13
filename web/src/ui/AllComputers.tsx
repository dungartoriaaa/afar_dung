import { Show, createMemo } from "solid-js";

import { activeRoom } from "../app/remote";
import { everySession, needsElsewhere, openOn, type ComputerStatus } from "../app/computers";
import { t } from "../i18n";
import type { TaggedSession } from "../model/computers";
import { ByKey } from "./home/ByKey";
import "../styles/computers.css";

/** A computer's link as a dot: live, coming back, out of reach, not connected yet, or no longer paired. */
export function ComputerDot(props: { reach: ComputerStatus["reach"] }) {
  return <i class={`chip-dot ${props.reach === "live" ? "live" : props.reach === "unknown" ? "unknown" : props.reach}`} aria-hidden="true" />;
}

/** What a computer runs now and how many sessions wait on the person, or that it is not connected. */
export function ComputerCounts(props: { status: ComputerStatus }) {
  const parts = () => {
    const s = props.status;
    if (s.reach === "gone") return [t("computers.gone")];
    if (s.reach !== "live" && s.reach !== "asleep") return [t("computers.offline")];
    const said = [s.running ? t("computers.running", { count: s.running }) : t("computers.idle")];
    if (s.needs) said.push(t("computers.needs", { count: s.needs }));
    return said;
  };
  return <span class="cs-counts" classList={{ needs: props.status.needs > 0 }}>{parts().join(" · ")}</span>;
}

/** Rows keep their element through every update of any computer's sessions. */
const rowKey = (item: TaggedSession) => `${item.room} ${item.session.id}`;

/** One session of any computer: its title, its computer and folder; opening it shows that computer. */
function TaggedRow(props: { item: TaggedSession; openId?: string }) {
  const isOpen = () => props.item.room === activeRoom() && props.item.session.id === props.openId;
  return (
    <button class="cs-row" aria-current={isOpen() ? "page" : undefined} onClick={() => void openOn(props.item.room, props.item.session.id)}>
      <span class="cs-row-text">
        <b>{props.item.session.title}</b>
        <span><span class="cs-tag">{props.item.computer}</span> · {props.item.session.folder}</span>
      </span>
      <Show when={props.item.needsYou} fallback={<Show when={props.item.session.state === "working"}><i class="work-dot" role="img" aria-label={t("state.working")} /></Show>}>
        <i class="hdot" role="img" aria-label={t("state.waiting")} />
      </Show>
    </button>
  );
}

/** Every computer's open sessions in one list, each tagged with its computer. */
export function AllComputers(props: { openId?: string; query?: string }) {
  const items = createMemo(() => everySession(props.query));
  return (
    <section class="cs-all" aria-label={t("computers.all")}>
      <Show when={items().length} fallback={<p class="cs-empty">{props.query?.trim() ? t("home.noMatch", { query: props.query.trim() }) : t("computers.allEmpty")}</p>}>
        <ByKey each={items()} key={rowKey}>{item => <TaggedRow item={item()} openId={props.openId} />}</ByKey>
      </Show>
    </section>
  );
}

/** What waits on the person on the computers not shown, so it is never missed while another one shows. */
export function NeedsElsewhere(props: { openId?: string }) {
  const items = createMemo(needsElsewhere);
  return (
    <Show when={items().length > 0}>
      <section class="cs-needs" aria-label={t("computers.needsElsewhere")}>
        <p class="cs-needs-title">{t("computers.needsElsewhere")}</p>
        <ByKey each={items()} key={rowKey}>{item => <TaggedRow item={item()} openId={props.openId} />}</ByKey>
      </section>
    </Show>
  );
}
