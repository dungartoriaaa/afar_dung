import { For, Show } from "solid-js";

import { t } from "../../i18n";
import { formatSize, type FileDraft } from "../../model/files";
import { Icon } from "../Icon";
import type { Attachments } from "./attachments";
import "../../styles/attach.css";

// What the next message carries, drawn: the trays above the box, the hidden
// pickers "+" opens, and the hint while files are dragged over a screen
// (state in attachments.ts).

/**
 * Photos and files above the box, each with its remove button, and what went
 * wrong adding them. `sending`: bytes sent so far of each file on its way.
 */
export function AttachmentTrays(props: { attachments: Attachments; sending?: Record<string, number> }) {
  const a = props.attachments;
  const sent = (file: FileDraft) => props.sending?.[file.id];
  const percentOf = (file: FileDraft) => Math.floor(((sent(file) ?? 0) / Math.max(1, file.size)) * 100);
  return (
    <>
      <Show when={a.photos().length > 0 || a.preparing() > 0}>
        <ul class="photo-tray">
          <For each={a.photos()}>
            {photo => (
              <li class="photo-thumb">
                <img src={photo.url} alt="" />
                <button type="button" class="photo-remove" aria-label={t("composer.removePhoto")} onClick={() => a.removePhoto(photo)}>
                  <Icon name="x" size={12} />
                </button>
              </li>
            )}
          </For>
          <For each={Array.from({ length: a.preparing() })}>{() => <li class="photo-thumb skel" aria-hidden="true" />}</For>
        </ul>
      </Show>
      <Show when={a.photoNote()}>
        <p class="photo-note" role="status">{a.photoNote()}</p>
      </Show>
      <Show when={a.files().length > 0}>
        <ul class="file-tray" aria-label={t("composer.file.tray")}>
          <For each={a.files()}>
            {file => (
              <li class="file-draft" classList={{ sending: sent(file) !== undefined }}>
                <Icon name="file" size={16} />
                <span class="file-draft-name">
                  <b>{file.name}</b>
                  <small>
                    {sent(file) !== undefined ? t("composer.file.sending", { percent: percentOf(file) }) : formatSize(file.size)}
                  </small>
                </span>
                <Show
                  when={sent(file) === undefined}
                  fallback={<span class="file-progress" role="progressbar" aria-valuenow={percentOf(file)} aria-valuemin={0} aria-valuemax={100} style={{ "--done": `${percentOf(file)}%` }} />}
                >
                  <button type="button" class="photo-remove" aria-label={t("composer.file.remove", { name: file.name })} onClick={() => a.removeFile(file)}>
                    <Icon name="x" size={12} />
                  </button>
                </Show>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <Show when={a.fileNote()}>
        <p class="photo-note" role="status">{a.fileNote()}</p>
      </Show>
    </>
  );
}

/** The hidden pickers "+" opens: photos (pictures only) and files (anything). */
export function AttachInputs(props: { attachments: Attachments; photoPicker: (el: HTMLInputElement) => void; filePicker: (el: HTMLInputElement) => void }) {
  return (
    <>
      <input
        ref={props.photoPicker}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={e => {
          const picked = [...(e.currentTarget.files ?? [])];
          e.currentTarget.value = "";
          void props.attachments.addPhotos(picked);
        }}
      />
      <input
        ref={props.filePicker}
        type="file"
        multiple
        hidden
        onChange={e => {
          const picked = [...(e.currentTarget.files ?? [])];
          e.currentTarget.value = "";
          props.attachments.addFiles(picked);
        }}
      />
    </>
  );
}

/** Over a screen while files are dragged on it: where they will go. */
export function DropHint() {
  return (
    <div class="drop-hint" aria-hidden="true">
      <Icon name="paperclip" size={20} />
      <span>{t("composer.dropHere")}</span>
    </div>
  );
}
