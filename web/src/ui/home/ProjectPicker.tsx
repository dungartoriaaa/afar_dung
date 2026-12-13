import { For, Show, createEffect, createMemo, createSignal, on } from "solid-js";

import { remote } from "../../app/remote";
import { t } from "../../i18n";
import { browsedProject, folderNameProblem, insideFolder } from "../../model/folder-name";
import type { StartTarget } from "../../model/home";
import type { Project } from "../../model/types";
import { FolderPicker } from "../FolderPicker";
import { Icon } from "../Icon";
import { Sheet } from "../Sheet";
import "../../styles/new-session.css";

/** Past this many projects, a filter helps. */
const FILTER_FROM = 8;

/**
 * Where a new session starts (the composer's "+"): a project folder, any folder
 * picked on the computer one level at a time, or a new folder made on the first
 * prompt. Picking only chooses; the first prompt starts the session.
 */
export function ProjectPicker(props: {
  isOpen: boolean;
  targets: StartTarget[];
  current: StartTarget | undefined;
  onPick: (target: StartTarget) => void;
  onClose: () => void;
}) {
  const computer = () => remote.computer()?.name ?? "";
  const [query, setQuery] = createSignal("");
  const [isBrowsing, setBrowsing] = createSignal(false);
  const [isNaming, setNaming] = createSignal(false);
  let top: HTMLDivElement | undefined;

  createEffect(on(() => props.isOpen, isOpen => {
    if (!isOpen) return;
    setQuery("");
    setBrowsing(false);
    setNaming(false);
    remote.loadProjects();
  }));

  const shown = createMemo(() => {
    const q = props.targets.length > FILTER_FROM ? query().trim().toLowerCase() : "";
    return props.targets.filter(p => !q || `${p.name}\n${p.folder}`.toLowerCase().includes(q));
  });
  const here = () => browsedProject(remote.folders());
  const isWaiting = () => props.targets.length === 0 && remote.projects().status === "loading";

  const pick = (target: StartTarget) => {
    props.onPick(target);
    props.onClose();
  };
  const pickProject = (p: Project) =>
    pick({ path: p.path, name: p.name, folder: p.folder, ...(p.isTrusted !== undefined && { isTrusted: p.isTrusted }) });
  const pickNew = (parent: Project, name: string) =>
    pick({ path: parent.path, name, folder: insideFolder(parent.folder, name), newName: name });

  const browse = (path?: string, folder?: string) => {
    setBrowsing(true);
    setNaming(false);
    remote.browseFolders(path, folder);
    top?.closest(".sheet-body")?.scrollTo({ top: 0 });
  };

  return (
    <Sheet isOpen={props.isOpen} label={t("picker.title")} onClose={props.onClose} isTall={isBrowsing()}>
      <div class="sheet-title" ref={top}>
        <b>{t("picker.title")}</b>
        <span>{t("newSession.on", { computer: computer() })}</span>
      </div>

      <Show when={isBrowsing()} fallback={
        <>
          <button class="sheet-row" onClick={() => browse()}>
            <span class="set-icon"><Icon name="folderOpen" size={17} /></span>
            <span>{t("newSession.browse", { computer: computer() })}</span>
            <span class="sheet-value"><Icon name="caretRight" size={14} /></span>
          </button>
          <Show when={remote.projects().parents.length}>
            <button class="sheet-row" aria-expanded={isNaming()} onClick={() => setNaming(v => !v)}>
              <span class="set-icon"><Icon name="folderPlus" size={17} /></span>
              <span>{t("picker.newFolder")}</span>
              <span class="sheet-value"><Icon name="caretDown" size={14} /></span>
            </button>
            <Show when={isNaming()}>
              <NewFolderForm targets={remote.projects().parents} onCreate={pickNew} />
            </Show>
          </Show>

          <h3 class="group-label">{t("home.projects")}</h3>
          <Show when={props.targets.length > FILTER_FROM}>
            <label class="slash-filter">
              <Icon name="magnifier" size={16} />
              <input type="search" value={query()} placeholder={t("picker.search")} aria-label={t("picker.search")} onInput={e => setQuery(e.currentTarget.value)} />
            </label>
          </Show>
          <Show when={!isWaiting()} fallback={
            <div class="np-skel" aria-hidden="true">
              <For each={[0, 1, 2]}>{() => <div class="sheet-row np-row"><span><i class="skel np-skel-name" /><i class="skel np-skel-folder" /></span></div>}</For>
            </div>
          }>
            <Show when={shown().length} fallback={<p class="slash-empty">{props.targets.length ? t("newSession.noMatch", { query: query().trim() }) : t("newSession.noProjects")}</p>}>
              <div role="radiogroup" aria-label={t("home.projects")}>
                <For each={shown()}>
                  {target => {
                    const isCurrent = () => props.current?.path === target.path && !props.current?.newName;
                    return (
                      <button class="sheet-row" role="radio" aria-checked={isCurrent()} onClick={() => pick(target)}>
                        <span class="set-icon"><Icon name="folderClosed" size={17} /></span>
                        <span class="np-name">
                          <b>{target.name}</b>
                          <small class="mono">{target.folder}</small>
                        </span>
                        <span class="sheet-value"><Show when={isCurrent()}><Icon name="check" size={16} /></Show></span>
                      </button>
                    );
                  }}
                </For>
              </div>
            </Show>
          </Show>
        </>
      }>
        <FolderPicker computer={computer()} state={remote.folders()} isBusy={false} onBrowse={browse} onBack={() => setBrowsing(false)} />

        {/* A drive's or the file system's root takes no new folder: a project goes inside one. */}
        <Show when={remote.folders().parent !== undefined && here()}>
          {folder => (
            <>
              <button class="sheet-row" aria-expanded={isNaming()} onClick={() => setNaming(v => !v)}>
                <span class="set-icon"><Icon name="folderPlus" size={17} /></span>
                <span>{t("picker.newFolder")}</span>
                <span class="sheet-value"><Icon name="caretDown" size={14} /></span>
              </button>
              <Show when={isNaming()}><NewFolderForm targets={[folder()]} onCreate={pickNew} /></Show>
            </>
          )}
        </Show>

        <Show when={!isNaming() && here()}>
          {folder => (
            <div class="np-foot">
              <Show when={remote.folders().canOpen} fallback={<p class="np-note">{t("newSession.pickInside")}</p>}>
                <button class="cta" onClick={() => pickProject(folder())}>
                  <Icon name="check" size={16} />
                  {t("picker.useFolder")}
                </button>
              </Show>
            </div>
          )}
        </Show>
      </Show>
    </Sheet>
  );
}

/** A new folder with the name typed, inside one of `targets` (a choice when there are several), made when the session starts. */
function NewFolderForm(props: { targets: Project[]; onCreate: (parent: Project, name: string) => void }) {
  const [name, setName] = createSignal("");
  const [parentPath, setParentPath] = createSignal("");
  const parent = createMemo(() => props.targets.find(p => p.path === parentPath()) ?? props.targets[0]);
  const problem = () => folderNameProblem(name());
  const hint = () => {
    const p = problem();
    return p && p !== "empty" ? t(`newSession.nameHint.${p}`) : undefined;
  };
  const create = (event: SubmitEvent) => {
    event.preventDefault();
    const target = parent();
    if (target && !problem()) props.onCreate(target, name().trim());
  };

  return (
    <form class="np-new" onSubmit={create}>
      <div class="np-new-row">
        <input
          ref={el => queueMicrotask(() => el.focus())}
          class="np-input"
          value={name()}
          placeholder={t("newSession.folderName")}
          aria-label={t("newSession.folderName")}
          autocomplete="off"
          autocapitalize="off"
          spellcheck={false}
          aria-invalid={hint() ? "true" : undefined}
          onInput={e => setName(e.currentTarget.value)}
        />
        <button class="np-go" type="submit" aria-label={t("picker.useFolder")} disabled={problem() !== undefined}>
          <Icon name="check" size={18} />
        </button>
      </div>
      <Show when={hint()}>{text => <p class="np-note warn" role="alert">{text()}</p>}</Show>
      <Show when={props.targets.length > 1} fallback={<p class="np-note mono">{t("newSession.in", { folder: parent()?.folder ?? "" })}</p>}>
        <label class="np-in">
          <span>{t("newSession.in", { folder: "" }).trim()}</span>
          <select aria-label={t("newSession.parent")} value={parent()?.path} onChange={e => setParentPath(e.currentTarget.value)}>
            <For each={props.targets}>{p => <option value={p.path}>{p.folder}</option>}</For>
          </select>
        </label>
      </Show>
    </form>
  );
}
