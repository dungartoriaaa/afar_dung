import { For, Match, Show, Switch } from "solid-js";

import { t } from "../i18n";
import { insideFolder } from "../model/folder-name";
import type { FoldersState } from "../model/types";
import { Icon } from "./Icon";

/**
 * One level of the computer's folders: where it is, the way up, and the
 * folders inside to go into. At the start, the places to begin from.
 */
export function FolderPicker(props: {
  computer: string;
  state: FoldersState;
  isBusy: boolean;
  onBrowse: (path?: string, folder?: string) => void;
  onBack: () => void;
}) {
  const s = () => props.state;
  const isListing = () => s().path !== undefined;

  return (
    <>
      <div class="np-path">
        <button class="ib" aria-label={t("newSession.backToProjects")} onClick={props.onBack}>
          <Icon name="caretLeft" size={20} />
        </button>
        <Show when={isListing()} fallback={<b>{t("newSession.places")}</b>}>
          <b class="mono">{s().folder}</b>
        </Show>
      </div>

      <Switch>
        <Match when={s().status === "idle" || s().status === "loading"}>
          <div class="np-skel" aria-hidden="true">
            <For each={[0, 1, 2, 3]}>{() => <div class="sheet-row np-dir"><i class="skel np-skel-icon" /><i class="skel np-skel-name" /></div>}</For>
          </div>
        </Match>
        <Match when={s().status === "no-answer"}>
          <div class="np-empty">
            <p class="muted">{t("newSession.noAnswer", { computer: props.computer })}</p>
            <button class="ghost" onClick={() => props.onBrowse(s().path, s().folder)}>
              <Icon name="retry" size={15} />
              {t("newSession.retry")}
            </button>
          </div>
        </Match>
        <Match when={true}>
          <Show when={isListing()}>
            {/* Above a drive's or the file system's root, the places again. */}
            <button class="sheet-row np-dir" disabled={props.isBusy} onClick={() => props.onBrowse(s().parent, s().parent)}>
              <span class="set-icon"><Icon name="arrowUp" size={16} /></span>
              <span class="np-name">{t("newSession.up")}</span>
              <span />
            </button>
          </Show>
          <Show when={s().status === "unreadable"}>
            <p class="slash-empty">{t("newSession.unreadable", { computer: props.computer })}</p>
          </Show>
          <For each={s().places}>
            {place => (
              <button class="sheet-row np-dir" disabled={props.isBusy} onClick={() => props.onBrowse(place.path, place.folder)}>
                <span class="set-icon"><Icon name="folder" size={17} /></span>
                <span class="np-name">
                  <b>{place.name}</b>
                  <small class="mono">{place.folder}</small>
                </span>
                <span class="sheet-value"><Icon name="caretRight" size={14} /></span>
              </button>
            )}
          </For>
          <For each={s().folders}>
            {entry => (
              <button class="sheet-row np-dir" disabled={props.isBusy} onClick={() => props.onBrowse(entry.path, insideFolder(s().folder, entry.name))}>
                <span class="set-icon"><Icon name="folder" size={17} /></span>
                <span class="np-name">{entry.name}</span>
                <span class="sheet-value"><Icon name="caretRight" size={14} /></span>
              </button>
            )}
          </For>
          <Show when={s().status === "ready" && isListing() && !s().folders.length}>
            <p class="slash-empty">{t("newSession.noFolders")}</p>
          </Show>
          <Show when={s().truncated}>
            <p class="sheet-note">{t("newSession.truncated", { count: s().folders.length })}</p>
          </Show>
        </Match>
      </Switch>
    </>
  );
}
