import { For, Match, Show, Switch, createMemo, createSignal } from "solid-js";

import { remote } from "../../app/remote";
import { t } from "../../i18n";
import { formatSize, parseCsv, previewKind, TEXT_PREVIEW_MAX } from "../../model/files";
import type { FileDownload, FileEntry } from "../../model/types";
import { Icon } from "../Icon";
import { WorkingMark } from "../Mark";
import { renderMarkdown } from "../markdown";

const REASONS = ["outside", "denied", "asks", "missing", "unreadable", "too-large", "changed", "busy"] as const;

/** Why the computer would not list or send something, in words; an unknown reason reads as unreadable. */
export function reasonText(reason: string): string {
  const known = REASONS.find(r => r === reason) ?? "unreadable";
  return t(`files.reason.${known}`);
}

/**
 * One file of the project (docs/phone-app.md): markdown rendered, text and
 * code in the code face, pictures, PDFs in the browser's own viewer, CSV as a
 * table; anything else, or text too large to show, offered to download.
 * `isAlone`: opened by itself (a message's file), so its first button closes rather than goes back.
 */
export function FilePreview(props: { sessionId: string; entry: FileEntry; onBack: () => void; isAlone?: boolean }) {
  // Asked again by Try again after a failure.
  const [asked, setAsked] = createSignal(0);
  const download = createMemo<() => FileDownload>(() => {
    asked();
    return remote.fileDownload(props.sessionId, props.entry.path, props.entry.size);
  });
  const state = () => download()();
  const kind = () => previewKind(props.entry.name);
  const ready = () => {
    const now = state();
    return now.status === "ready" ? now : undefined;
  };
  const asText = createMemo(() => {
    const file = ready();
    if (!file || !["markdown", "text", "csv"].includes(kind()) || file.bytes.length > TEXT_PREVIEW_MAX) return undefined;
    return new TextDecoder().decode(file.bytes);
  });
  const percent = () => {
    const now = state();
    return now.status === "loading" && now.total ? Math.min(99, Math.round((now.received / now.total) * 100)) : 0;
  };
  const isTooBig = () => ["markdown", "text", "csv"].includes(kind()) && (ready()?.bytes.length ?? 0) > TEXT_PREVIEW_MAX;

  return (
    <section class="file-preview" aria-label={props.entry.name}>
      <header class="files-head">
        <button type="button" class="files-icon-button" aria-label={t(props.isAlone ? "common.close" : "files.back")} onClick={props.onBack}>
          <Icon name={props.isAlone ? "x" : "caretLeft"} size={18} />
        </button>
        <div class="file-preview-title">
          <b>{props.entry.name}</b>
          <small>{props.entry.path}{props.entry.size !== undefined ? ` · ${formatSize(props.entry.size)}` : ""}</small>
        </div>
        <Show when={ready()}>
          {file => (
            <a class="files-icon-button" href={file().url} download={props.entry.name} aria-label={t("files.download")} title={t("files.download")}>
              <Icon name="downloadSimple" size={18} />
            </a>
          )}
        </Show>
      </header>
      <div class="file-preview-body">
        <Switch>
          <Match when={state().status === "loading"}>
            <div class="files-state" role="status">
              <WorkingMark size={14} />
              <span>{t("files.loading", { percent: percent() })}</span>
            </div>
          </Match>
          <Match when={state().status === "refused" && state()}>
            {refused => <p class="files-state">{reasonText((refused() as { reason: string }).reason)}</p>}
          </Match>
          <Match when={state().status === "failed"}>
            <div class="files-state">
              <span>{t("files.failed")}</span>
              <button type="button" class="files-retry" onClick={() => setAsked(n => n + 1)}>{t("files.retry")}</button>
            </div>
          </Match>
          <Match when={isTooBig() || kind() === "download"}>
            <div class="files-state is-download">
              <Icon name="file" size={28} />
              <span>{t(isTooBig() ? "files.tooBigToShow" : "files.noPreview")}</span>
              <a class="files-primary" href={ready()?.url} download={props.entry.name}>
                <Icon name="downloadSimple" size={16} />
                {t("files.download")}
              </a>
            </div>
          </Match>
          <Match when={kind() === "markdown" && asText() !== undefined}>
            <div class="prose file-markdown" innerHTML={renderMarkdown(asText()!)} />
          </Match>
          <Match when={kind() === "text" && asText() !== undefined}>
            <pre class="file-code"><code>{asText()}</code></pre>
          </Match>
          <Match when={kind() === "csv" && asText() !== undefined}>
            <CsvTable text={asText()!} />
          </Match>
          <Match when={kind() === "image" && ready()}>
            {file => <img class="file-image" src={file().url} alt={props.entry.name} />}
          </Match>
          <Match when={kind() === "pdf" && ready()}>
            {file => (
              <div class="file-pdf">
                <iframe src={file().url} title={props.entry.name} />
                <a class="files-secondary" href={file().url} target="_blank" rel="noopener">
                  <Icon name="arrowSquareOut" size={15} />
                  {t("files.openPdf")}
                </a>
              </div>
            )}
          </Match>
        </Switch>
      </div>
    </section>
  );
}

function CsvTable(props: { text: string }) {
  const table = createMemo(() => parseCsv(props.text));
  return (
    <div class="file-table-wrap">
      <table class="file-table">
        <Show when={table().rows[0]}>
          {head => (
            <thead>
              <tr><For each={head()}>{cell => <th scope="col">{cell}</th>}</For></tr>
            </thead>
          )}
        </Show>
        <tbody>
          <For each={table().rows.slice(1)}>{row => <tr><For each={row}>{cell => <td>{cell}</td>}</For></tr>}</For>
        </tbody>
      </table>
      <Show when={table().isCut}>
        <p class="files-note">{t("files.rowsCut", { count: table().rows.length })}</p>
      </Show>
    </div>
  );
}
