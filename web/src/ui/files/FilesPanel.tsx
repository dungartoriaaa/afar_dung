import { For, Match, Show, Switch, createMemo, createSignal, onCleanup, type Accessor } from "solid-js";

import { remote } from "../../app/remote";
import { t } from "../../i18n";
import { baseName, formatSize } from "../../model/files";
import type { FileEntry, FolderListing } from "../../model/types";
import { Icon } from "../Icon";
import { FilePreview, reasonText } from "./FilePreview";
import { rememberTreePosition } from "./tree-position";

type OpenFile = (entry: FileEntry, opener: HTMLButtonElement) => void;

/** How long typing rests before a search is asked of the computer. */
const SEARCH_REST_MS = 300;

/**
 * The session's project folder (docs/phone-app.md): a tree opened one
 * folder at a time, a search by name, the files Claude changed in this
 * session marked and listed first, and a file's preview with Download.
 */
export function FilesPanel(props: { sessionId: string; onClose: () => void }) {
  const [showHidden, setShowHidden] = createSignal(false);
  const [typed, setTyped] = createSignal("");
  const [query, setQuery] = createSignal("");
  const [opened, setOpened] = createSignal<FileEntry>();
  // Asked again by Try again or the hidden toggle: every folder shown lists anew.
  const [round, setRound] = createSignal(0);
  let rest: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(rest));
  const onType = (value: string) => {
    setTyped(value);
    clearTimeout(rest);
    rest = setTimeout(() => setQuery(value.trim()), SEARCH_REST_MS);
  };
  const root = createMemo(() => {
    round();
    return remote.listFiles(props.sessionId, "", showHidden());
  });
  const found = createMemo(() => (query() ? remote.searchFiles(props.sessionId, query(), showHidden()) : undefined));
  const changed = () => remote.changedFiles(props.sessionId);
  let scroll!: HTMLDivElement;
  let restorePosition: (() => void) | undefined;
  const open: OpenFile = (entry, opener) => {
    restorePosition = rememberTreePosition(scroll, opener);
    setOpened(entry);
  };
  const back = () => {
    setOpened(undefined);
    if (restorePosition) queueMicrotask(restorePosition);
  };
  const changedEntry = (path: string): FileEntry => ({ name: baseName(path), path, kind: "file", isChanged: true });

  // Keep the mounted tree and its folder state while the preview occupies the panel.
  const tree = (
    <section class="files-panel" aria-label={t("files.title")}>
      <header class="files-head">
        <b class="files-title">{t("files.title")}</b>
        <button
          type="button"
          class="files-icon-button"
          aria-pressed={showHidden()}
          aria-label={t("files.showHidden")}
          title={t("files.showHidden")}
          onClick={() => setShowHidden(v => !v)}
        >
          <Icon name={showHidden() ? "eye" : "eyeSlash"} size={18} />
        </button>
        <button type="button" class="files-icon-button files-close" aria-label={t("files.close")} onClick={props.onClose}>
          <Icon name="x" size={18} />
        </button>
      </header>
      <label class="files-search">
        <Icon name="magnifier" size={16} />
        <input type="search" value={typed()} placeholder={t("files.search")} aria-label={t("files.search")} onInput={e => onType(e.currentTarget.value)} />
      </label>
      <div class="files-scroll" ref={scroll}>
        <Show when={(root()() as { isHome?: boolean }).isHome}>
          <p class="files-note is-home">{t("files.home")}</p>
        </Show>
        <Show
          when={found()}
          fallback={
            <>
              <Show when={changed().length > 0}>
                <h3 class="files-group">{t("files.changed")}</h3>
                <ul class="files-tree" role="list">
                  <For each={changed()}>{path => <FileRow entry={changedEntry(path)} depth={0} onOpen={open} showPath />}</For>
                </ul>
                <h3 class="files-group">{t("files.all")}</h3>
              </Show>
              <Listing listing={root()} sessionId={props.sessionId} depth={0} showHidden={showHidden()} onOpen={open} onRetry={() => setRound(n => n + 1)} />
            </>
          }
        >
          {results => (
            <Listing listing={results()} sessionId={props.sessionId} depth={0} showHidden={showHidden()} onOpen={open}
              isSearch onRetry={() => setRound(n => n + 1)} />
          )}
        </Show>
        <p class="files-note">{t("files.uploadsNote")}</p>
      </div>
    </section>
  );
  return (
    <Show when={opened()} keyed fallback={tree}>
      {entry => <FilePreview sessionId={props.sessionId} entry={entry} onBack={back} />}
    </Show>
  );
}

function Listing(props: {
  listing: Accessor<FolderListing>;
  sessionId: string;
  depth: number;
  showHidden: boolean;
  onOpen: OpenFile;
  onRetry: () => void;
  isSearch?: boolean;
}) {
  const state = () => props.listing();
  return (
    <Switch>
      <Match when={state().status === "loading"}>
        <div class="files-skel" aria-hidden="true">
          <span class="skel" />
          <span class="skel" />
          <span class="skel short" />
        </div>
      </Match>
      <Match when={state().status === "no-answer"}>
        <div class="files-state">
          <span>{t("files.noAnswer")}</span>
          <button type="button" class="files-retry" onClick={props.onRetry}>{t("files.retry")}</button>
        </div>
      </Match>
      <Match when={state().status === "refused" && state()}>
        {refused => <p class="files-state">{reasonText((refused() as { reason: string }).reason)}</p>}
      </Match>
      <Match when={state().status === "ready" && state()}>
        {ready => {
          const list = () => ready() as Extract<FolderListing, { status: "ready" }>;
          return (
            <Show
              when={list().entries.length > 0}
              fallback={<p class="files-state">{t(props.isSearch ? "files.noMatch" : "files.empty")}</p>}
            >
              <ul class="files-tree" role="list">
                <For each={list().entries}>
                  {entry => (
                    <Show
                      when={entry.kind === "folder"}
                      fallback={<FileRow entry={entry} depth={props.depth} onOpen={props.onOpen} showPath={props.isSearch} />}
                    >
                      <FolderRow entry={entry} sessionId={props.sessionId} depth={props.depth} showHidden={props.showHidden}
                        onOpen={props.onOpen} showPath={props.isSearch} />
                    </Show>
                  )}
                </For>
              </ul>
              <Show when={list().isCut}>
                <p class="files-note">{t("files.cut")}</p>
              </Show>
            </Show>
          );
        }}
      </Match>
    </Switch>
  );
}

/** A folder: opened in place, its entries asked for the first time it opens. */
function FolderRow(props: { entry: FileEntry; sessionId: string; depth: number; showHidden: boolean; onOpen: OpenFile; showPath?: boolean }) {
  const parent = () => props.entry.path.split("/").slice(0, -1).join("/");
  const [isOpen, setOpen] = createSignal(false);
  const [round, setRound] = createSignal(0);
  const listing = createMemo(() => {
    round();
    return isOpen() ? remote.listFiles(props.sessionId, props.entry.path, props.showHidden) : undefined;
  });
  return (
    <li class="files-item">
      <button
        type="button"
        class="files-row"
        classList={{ hidden: props.entry.isHidden }}
        style={{ "--depth": props.depth }}
        aria-expanded={isOpen()}
        onClick={() => setOpen(v => !v)}
      >
        <span class="files-caret" classList={{ open: isOpen() }}><Icon name="caretRight" size={12} /></span>
        <Icon name={isOpen() ? "folderOpen" : "folderClosed"} size={17} />
        <span class="files-name">
          {props.entry.name}
          <Show when={props.showPath && parent()}><small>{parent()}</small></Show>
        </span>
        <Show when={props.entry.isChanged}><span class="files-changed" title={t("files.changed")} /></Show>
      </button>
      <Show when={listing()}>
        {children => (
          <Listing listing={children()} sessionId={props.sessionId} depth={props.depth + 1} showHidden={props.showHidden}
            onOpen={props.onOpen} onRetry={() => setRound(n => n + 1)} />
        )}
      </Show>
    </li>
  );
}

function FileRow(props: { entry: FileEntry; depth: number; onOpen: OpenFile; showPath?: boolean }) {
  const parent = () => props.entry.path.split("/").slice(0, -1).join("/");
  return (
    <li class="files-item">
      <button
        type="button"
        class="files-row"
        classList={{ hidden: props.entry.isHidden }}
        style={{ "--depth": props.depth }}
        onClick={event => props.onOpen(props.entry, event.currentTarget)}
      >
        <span class="files-caret" />
        <Icon name={props.entry.kind === "folder" ? "folderClosed" : "file"} size={17} />
        <span class="files-name">
          {props.entry.name}
          <Show when={props.showPath && parent()}><small>{parent()}</small></Show>
        </span>
        <Show when={props.entry.isChanged}><span class="files-changed" title={t("files.changed")} /></Show>
        <Show when={props.entry.size !== undefined}><span class="files-size">{formatSize(props.entry.size!)}</span></Show>
      </button>
    </li>
  );
}
