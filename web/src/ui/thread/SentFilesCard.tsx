import { For, Match, Show, Switch, createEffect, createSignal, onCleanup, onMount, useContext, type Accessor } from "solid-js";

import { t } from "../../i18n";
import { formatSize, previewKind } from "../../model/files";
import type { FileDownload, SentFile, SentFiles } from "../../model/types";
import { reasonText } from "../files/FilePreview";
import { Icon } from "../Icon";
import { WorkingMark } from "../Mark";
import { FileOpener } from "./file-opener";

/** Pictures up to this size are fetched for their thumbnail as they scroll near; a larger one waits for a tap. */
export const THUMB_BYTES_MOST = 8_000_000;

/** Saves bytes the app holds under the file's own name, as a tap on a download link does. */
function saveAs(url: string, name: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
}

/**
 * Files Claude sent the person (Claude Desktop's SendUserFile): the words it
 * sent them with, then each file by name and size, a picture by its thumbnail.
 * A file opens to preview where the computer sends files, and every one downloads.
 */
export function SentFilesCard(props: { sent: SentFiles }) {
  return (
    <section class="sent-card" aria-label={t("sent.label")}>
      <Show when={props.sent.caption}>{caption => <p class="sent-caption">{caption()}</p>}</Show>
      <ul class="sent-files">
        <For each={props.sent.files}>{file => <li><SentRow file={file} /></li>}</For>
      </ul>
    </section>
  );
}

function SentRow(props: { file: SentFile }) {
  const files = useContext(FileOpener);
  const canFetch = () => files?.canFetch() === true;
  const kind = () => previewKind(props.file.name);
  const [download, setDownload] = createSignal<Accessor<FileDownload>>();
  // Download was pressed before the bytes came: they are saved once here.
  const [isSaving, setSaving] = createSignal(false);
  const fetch = () => files && canFetch() && setDownload(() => files.fetchSent(props.file));
  const state = () => download()?.();
  const ready = () => {
    const now = state();
    return now?.status === "ready" ? now : undefined;
  };
  const refusal = () => {
    const now = state();
    return now?.status === "refused" ? reasonText(now.reason) : now?.status === "failed" ? t("files.failed") : undefined;
  };

  let row: HTMLDivElement | undefined;
  onMount(() => {
    if (kind() !== "image" || !canFetch() || (props.file.size ?? 0) > THUMB_BYTES_MOST) return;
    if (!row || typeof IntersectionObserver === "undefined") return void fetch();
    const seen = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      seen.disconnect();
      fetch();
    }, { rootMargin: "200px" });
    seen.observe(row);
    onCleanup(() => seen.disconnect());
  });
  createEffect(() => {
    const file = ready();
    if (file && isSaving()) {
      setSaving(false);
      saveAs(file.url, props.file.name);
    }
    if (state()?.status === "refused" || state()?.status === "failed") setSaving(false);
  });
  const save = () => {
    const now = state();
    if (!now || now.status === "failed") fetch();
    setSaving(true);
  };

  const icon = () => (kind() === "image" ? "image" : kind() === "download" || kind() === "pdf" ? "file" : "fileText");
  const body = () => (
    <>
      <span class="sent-thumb" classList={{ "is-image": kind() === "image" && !!ready() }} aria-hidden="true">
        <Show when={kind() === "image" && ready()} fallback={<Icon name={icon()} size={18} />}>
          {file => <img src={file().url} alt="" decoding="async" />}
        </Show>
      </span>
      <span class="sent-name">
        <b>{props.file.name}</b>
        <small classList={{ "is-refused": !!refusal() }}>
          {refusal() ?? (props.file.size !== undefined ? formatSize(props.file.size) : "")}
        </small>
      </span>
    </>
  );
  return (
    <div class="sent-file" ref={row}>
      <Show when={canFetch()} fallback={<div class="sent-open">{body()}</div>}>
        <button type="button" class="sent-open" title={props.file.name} aria-label={t("sent.open", { name: props.file.name })}
          onClick={() => files?.openSent(props.file)}>
          {body()}
        </button>
        <Switch>
          <Match when={ready()}>
            {file => (
              <a class="sent-save" href={file().url} download={props.file.name} aria-label={t("files.download")} title={t("files.download")}>
                <Icon name="downloadSimple" size={17} />
              </a>
            )}
          </Match>
          <Match when={true}>
            <button type="button" class="sent-save" aria-label={t("files.download")} title={t("files.download")} aria-busy={isSaving()}
              onClick={save}>
              <Show when={isSaving()} fallback={<Icon name="downloadSimple" size={17} />}><WorkingMark size={14} /></Show>
            </button>
          </Match>
        </Switch>
      </Show>
    </div>
  );
}
