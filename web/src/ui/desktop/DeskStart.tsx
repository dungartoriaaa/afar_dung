import { For, Show, createEffect, createSignal, on } from "solid-js";

import { activeRoom, remote } from "../../app/remote";
import { navigate } from "../../app/router";
import { t, timeAgo } from "../../i18n";
import type { StartTarget } from "../../model/home";
import { Icon } from "../Icon";
import { Logo } from "../Mark";
import { openDraft } from "../home/draft";
import { homeLists } from "../home/home-lists";
import { ProjectPicker } from "../home/ProjectPicker";
import { StartComposer } from "../home/StartComposer";
import { createAttachments, fileDrop } from "../thread/attachments";
import { DropHint } from "../thread/AttachmentTrays";
import { defaultEnvironment, environmentChoices, startIn } from "../../model/environment";
import { rowsFor, startRows } from "../../model/start-settings";
import { startPicks } from "../home/start-picks";
import { StatusLine } from "./StatusLine";

// Kept across visits, as the phone's home keeps its composer.
const [picked, setPicked] = createSignal<StartTarget>();
const [text, setText] = createSignal("");

/**
 * The desktop's home: a new session's composer in the middle of the window,
 * its folder picked from the "+" or the folder's name, and under it the
 * sessions waiting for the person, one click away.
 */
export function DeskStart() {
  const { needs, targets } = homeLists();
  const [isPicking, setPicking] = createSignal(false);
  const target = () => picked() ?? targets()[0];
  const computer = () => remote.computer()?.name ?? "";
  // The rows for where the new session's page starts it by default: Claude Desktop and a terminal take different modes.
  const offered = () => {
    const places = environmentChoices(remote.environments(), remote.accounts());
    const where = places.length ? defaultEnvironment(places, remote.environments(), remote.accounts()) : undefined;
    return rowsFor(remote.projects().settings ?? [], startIn(where));
  };
  const { explicit, settings, pick } = startPicks(activeRoom, offered);
  createEffect(on(activeRoom, () => setPicked(undefined), { defer: true }));
  // Photos and files for the first message, picked, pasted or dropped anywhere on the page (ui/thread/attachments.tsx).
  // Files only where this computer's sessions take them; a new session runs the same Afar.
  const isLive = () => remote.connection() === "live";
  const attachments = createAttachments({
    photos: isLive,
    files: () => (remote.sessions().some(s => s.hasFiles) ? isLive() : undefined),
  });
  const drop = fileDrop(attachments, isLive);

  return (
    <div class="screen desk-start" onDragOver={drop.onDragOver} onDragLeave={drop.onDragLeave} onDrop={drop.onDrop}>
      <Show when={drop.isDragging()}><DropHint /></Show>
      <div class="desk-start-inner">
        <Logo size={40} />
        <h1>{t("desk.startTitle", { computer: computer() })}</h1>
        <StartComposer
          target={target()}
          text={text()}
          onText={setText}
          onPick={() => setPicking(true)}
          onSend={prompt => {
            setText("");
            openDraft(target()!, prompt, attachments.take(), explicit());
          }}
          attachments={attachments}
          voice={remote}
          autofocus
        />
        {/* Always there: greyed, with why, when the computer's Afar offers no choices. */}
        <StatusLine computer={computer()} rows={startRows(offered(), settings())} onSet={pick} noHint={remote.projects().status === "loading"} />
        <Show when={needs().length}>
          <section class="desk-start-needs" aria-labelledby="start-needs">
            <h2 id="start-needs">{t("home.needsYou")}</h2>
            <For each={needs().slice(0, 3)}>
              {entry => (
                <button class="desk-need" onClick={() => navigate({ name: "thread", sessionId: entry.id })}>
                  <span class="desk-need-icon"><Icon name="handWaving" size={16} /></span>
                  <span class="desk-need-text">
                    <b>{entry.title}</b>
                    <span>
                      <Show when={entry.outside}>{project => <span class="desk-need-tag" title={t("filter.outside")}>{project()}</span>}</Show>
                      {entry.activity || t("state.waiting")}
                    </span>
                  </span>
                  <span class="desk-need-time tabular">{timeAgo(entry.usedAt)}</span>
                </button>
              )}
            </For>
          </section>
        </Show>
      </div>
      <ProjectPicker isOpen={isPicking()} targets={targets()} current={target()} onPick={setPicked} onClose={() => setPicking(false)} />
    </div>
  );
}
