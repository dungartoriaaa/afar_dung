import { For, Match, Show, Switch, createContext, createMemo, createSignal, useContext, type Accessor } from "solid-js";

import { t } from "../../i18n";
import { addedShare, foldFiles } from "../../model/changes";
import type { ChangedFile, DiffLine, StepDetail, ThreadItem } from "../../model/types";
import { Icon } from "../Icon";
import { Sheet } from "../Sheet";
import { DiffView } from "./decision/DiffView";
import { StepDetails } from "./step-details";

type Card = Extract<ThreadItem, { kind: "changes" }>;

/** Opens a file's changes elsewhere than a sheet (the desktop's side panel, screens/Thread.tsx); false where it does not. */
export const ChangeOpener = createContext<(file: ChangedFile) => boolean>();

const splitPath = (path: string) => {
  const cut = path.lastIndexOf("/");
  return { name: path.slice(cut + 1), dir: cut > 0 ? path.slice(0, cut + 1) : "" };
};

/** Lines added and removed, a zero dimmed so the side that changed reads first. */
function Counts(props: { added: number; removed: number }) {
  return (
    <span class="changes-count tabular">
      <span class="plus" classList={{ zero: !props.added }}>+{props.added}</span>{" "}
      <span class="minus" classList={{ zero: !props.removed }}>−{props.removed}</span>
    </span>
  );
}

/**
 * Codex's end-of-turn summary: the files the turn edited, with lines added and
 * removed. A long one folds to its largest changes (model/changes.ts) and opens
 * the rest in place.
 */
export function ChangesCard(props: { item: Card }) {
  const [open, setOpen] = createSignal<ChangedFile>();
  const [isUnfolded, setUnfolded] = createSignal(false);
  const opener = useContext(ChangeOpener);
  const fetchDetail = useContext(StepDetails);
  const added = () => props.item.files.reduce((sum, f) => sum + f.added, 0);
  const removed = () => props.item.files.reduce((sum, f) => sum + f.removed, 0);
  const count = () => props.item.files.length;
  const folded = createMemo(() => foldFiles(props.item.files));
  const moreId = `${props.item.id}-more`;
  const row = (file: ChangedFile) => (
    <li>
      <button class="changes-file" onClick={() => opener?.(file) || setOpen(file)}>
        <span class="changes-path">
          <b>{splitPath(file.path).name}</b>
          <span>{splitPath(file.path).dir}</span>
        </span>
        <Counts added={file.added} removed={file.removed} />
        <Icon name="caretRight" size={12} class="changes-caret" />
      </button>
    </li>
  );
  return (
    <section class="changes-card" aria-label={t("changes.label")}>
      <div class="changes-head">
        <Icon name="gitDiff" size={14} />
        <span class="changes-title">{count() === 1 ? t("changes.oneFile") : t("changes.files", { count: count() })}</span>
        <Counts added={added()} removed={removed()} />
        <span class="changes-bar" aria-hidden="true" style={{ "--added": addedShare(added(), removed()) }} />
      </div>
      <ul>
        <For each={folded().shown}>{row}</For>
      </ul>
      <Show when={folded().more.length}>
        {/* Always drawn, so it opens and closes with a height animation; inert while folded. */}
        <div class="changes-more-list" id={moreId} classList={{ open: isUnfolded() }} inert={!isUnfolded()}>
          <ul>
            <For each={folded().more}>{row}</For>
          </ul>
        </div>
        <button class="changes-more" aria-expanded={isUnfolded()} aria-controls={moreId} onClick={() => setUnfolded(v => !v)}>
          <span>{isUnfolded() ? t("changes.fewer") : t("changes.more", { count: folded().more.length })}</span>
          <Icon name="caretDown" size={12} class="changes-more-caret" />
        </button>
      </Show>
      <Show when={open()}>
        {file => (
          <Sheet isOpen isTall label={t("changes.viewerLabel", { file: file().path })} onClose={() => setOpen(undefined)}>
            <ChangesView file={file()} fetchDetail={fetchDetail} />
          </Sheet>
        )}
      </Show>
    </section>
  );
}

/**
 * One file's edits from the turn, one after another, each fetched from the
 * computer when shown: in a sheet on a phone, in the side panel on a desktop.
 * While an edit loads it says from where; one that does not come says so, with Try again.
 */
export function ChangesView(props: { file: ChangedFile; fetchDetail: ((stepId: string) => Accessor<StepDetail>) | undefined; computer?: string }) {
  const [isWrapped, setWrapped] = createSignal(true);
  const [query, setQuery] = createSignal("");
  // The lines each edit brought back, for the count beside the search field.
  const [loaded, setLoaded] = createSignal<Record<string, DiffLine[]>>({});
  const edits = () => props.file.stepIds.length;
  const shown = () => Object.values(loaded()).flat().filter(l => l.type !== "gap");
  const count = () => {
    const needle = query().trim().toLowerCase();
    if (!needle) return t("changes.lines", { count: shown().length });
    return t("changes.matches", { count: shown().filter(l => l.text.toLowerCase().includes(needle)).length });
  };
  return (
    <div class="changes-viewer" classList={{ nowrap: !isWrapped() }}>
      <div class="viewer-head">
        <div class="sheet-title">
          <b>{props.file.path}</b>
          <span class="tabular">
            <span class="plus">+{props.file.added}</span> <span class="minus">−{props.file.removed}</span>
            <Show when={edits() > 1}> · {t("changes.edits", { count: edits() })}</Show>
          </span>
        </div>
        <button class="viewer-wrap" aria-pressed={isWrapped()} onClick={() => setWrapped(v => !v)}>
          {t("changes.wrap")}
        </button>
      </div>
      <div class="viewer-find">
        <Icon name="magnifier" size={14} />
        <input type="search" placeholder={t("changes.find")} aria-label={t("changes.find")} value={query()} onInput={e => setQuery(e.currentTarget.value)} />
        <span class="tabular" role="status">{count()}</span>
      </div>
      <For each={props.file.stepIds}>
        {(stepId, i) => (
          <div class="viewer-edit">
            <Show when={edits() > 1}>
              <p class="viewer-label">{t("changes.editOf", { n: i() + 1, total: edits() })}</p>
            </Show>
            <EditDiff stepId={stepId} query={query()} fetchDetail={props.fetchDetail} computer={props.computer}
              onLines={lines => setLoaded(all => ({ ...all, [stepId]: lines }))} />
          </div>
        )}
      </For>
    </div>
  );
}

function EditDiff(props: {
  stepId: string; query: string; onLines: (lines: DiffLine[]) => void;
  fetchDetail: ((stepId: string) => Accessor<StepDetail>) | undefined; computer?: string;
}) {
  const [detail, setDetail] = createSignal<Accessor<StepDetail>>();
  const ask = () => props.fetchDetail && setDetail(() => props.fetchDetail!(props.stepId));
  ask();
  const shown = () => detail()?.() ?? { status: "unavailable" as const };
  const ready = () => {
    const d = shown();
    return d.status === "ready" ? d : undefined;
  };
  return (
    <Switch fallback={<p class="step-note">{t("thread.step.nothing")}</p>}>
      <Match when={shown().status === "loading"}>
        <p class="step-note" role="status">
          <i class="hspin" aria-hidden="true" /> {props.computer ? t("desk.diffLoading", { computer: props.computer }) : t("thread.step.loading")}
        </p>
      </Match>
      <Match when={shown().status === "unavailable"}>
        <p class="step-note" role="alert">
          {props.computer ? t("desk.diffFailed", { computer: props.computer }) : t("thread.step.unavailable")}{" "}
          <button class="step-retry" onClick={ask}>{t("thread.step.retry")}</button>
        </p>
      </Match>
      <Match when={ready()?.diff}>
        {diff => {
          props.onLines(diff().lines);
          return <DiffView diff={diff()} isUnfolded query={props.query} />;
        }}
      </Match>
      <Match when={ready()?.text}>{text => <pre class="viewer-text">{text()}</pre>}</Match>
    </Switch>
  );
}
