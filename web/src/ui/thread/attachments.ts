import { createSignal, onCleanup, type Accessor, type Setter } from "solid-js";

import { discardPhoto, preparePhoto } from "../../app/photos";
import { t } from "../../i18n";
import { FILES_MAX, fileProblem, newFileDraft, type FileDraft } from "../../model/files";
import { PHOTOS_MAX, type PhotoDraft } from "../../model/photos";

// What the next message carries, picked, pasted or dropped: photos (shrunk here
// first) and files (sent as they are). Shared by the thread's composer and the
// composer that starts a session, so both take the same things the same way.

/** Pictures the computer reads as photos; any other file goes as a file. */
const PHOTO_TYPE = /^image\/(png|jpeg|gif|webp)$/;

export interface Attachments {
  /** Photos may go now (the link is up in this tab). */
  canPhotos: () => boolean;
  /** Files may go now; undefined where the computer takes none at all. */
  canFiles: () => boolean | undefined;
  photos: Accessor<PhotoDraft[]>;
  setPhotos: Setter<PhotoDraft[]>;
  /** Photos still being shrunk, shown as placeholders. */
  preparing: Accessor<number>;
  photoNote: Accessor<string | undefined>;
  setPhotoNote: Setter<string | undefined>;
  files: Accessor<FileDraft[]>;
  setFiles: Setter<FileDraft[]>;
  fileNote: Accessor<string | undefined>;
  setFileNote: Setter<string | undefined>;
  addPhotos(files: File[]): Promise<void>;
  addFiles(files: File[]): void;
  /** Pasted or dropped: pictures as photos where photos may go, everything else as files. */
  attach(files: File[]): void;
  removePhoto(photo: PhotoDraft): void;
  removeFile(file: FileDraft): void;
  /** Something is held, or still being shrunk. */
  isHolding(): boolean;
  /** Hands what is held to the message that carries it and empties the trays; the photos are not let go. */
  take(): { photos: PhotoDraft[]; files: FileDraft[] };
}

/**
 * The trays' state. `canPhotos`: photos may go (the link is up in this tab).
 * `canFiles`: files may go; undefined where the computer takes none at all.
 * Photos still held when the owner goes are let go.
 */
export function createAttachments(can: { photos: () => boolean; files: () => boolean | undefined }): Attachments {
  const [photos, setPhotos] = createSignal<PhotoDraft[]>([]);
  const [preparing, setPreparing] = createSignal(0);
  const [photoNote, setPhotoNote] = createSignal<string>();
  const [files, setFiles] = createSignal<FileDraft[]>([]);
  const [fileNote, setFileNote] = createSignal<string>();

  const addPhotos = async (picked: File[]) => {
    setPhotoNote(undefined);
    // The whole batch counts at once, so a second pick while one shrinks cannot pass the limit.
    const room = Math.max(0, PHOTOS_MAX - photos().length - preparing());
    if (picked.length > room) setPhotoNote(t("composer.photoLimit", { count: PHOTOS_MAX }));
    const batch = picked.slice(0, room);
    setPreparing(n => n + batch.length);
    for (const file of batch) {
      try {
        const photo = await preparePhoto(file);
        if (photos().length < PHOTOS_MAX) setPhotos(list => [...list, photo]);
        else discardPhoto(photo);
      } catch {
        setPhotoNote(t("composer.photoFailed"));
      } finally {
        setPreparing(n => n - 1);
      }
    }
  };
  const addFiles = (picked: File[]) => {
    setFileNote(undefined);
    const held = [...files()];
    for (const file of picked) {
      const problem = fileProblem(file, held);
      if (problem) {
        setFileNote(t(`composer.file.${problem}`, { name: file.name, count: FILES_MAX }));
        continue;
      }
      held.push(newFileDraft(file));
    }
    setFiles(held);
  };
  const attach = (picked: File[]) => {
    const isPhoto = (file: File) => can.photos() && PHOTO_TYPE.test(file.type);
    const photosIn = picked.filter(isPhoto);
    const others = picked.filter(file => !isPhoto(file));
    if (photosIn.length) void addPhotos(photosIn);
    if (others.length && can.files()) addFiles(others);
    else if (others.length) setFileNote(t("composer.file.unavailable"));
  };
  onCleanup(() => photos().forEach(discardPhoto));

  return {
    canPhotos: can.photos, canFiles: can.files,
    photos, setPhotos, preparing, photoNote, setPhotoNote, files, setFiles, fileNote, setFileNote,
    addPhotos, addFiles, attach,
    removePhoto(photo) {
      discardPhoto(photo);
      setPhotos(list => list.filter(p => p !== photo));
    },
    removeFile: file => setFiles(list => list.filter(f => f !== file)),
    isHolding: () => photos().length > 0 || files().length > 0 || preparing() > 0,
    take() {
      const held = { photos: photos(), files: files() };
      setPhotos([]);
      setFiles([]);
      setPhotoNote(undefined);
      setFileNote(undefined);
      return held;
    },
  };
}

/** The files a drag carries, if any: only those are taken from a drop. */
export const isFileDrag = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes("Files");

/**
 * Files dropped anywhere on a screen join its composer, as on Claude's desktop
 * app; `canDrop` says whether they may now. Spread the handlers on the screen and
 * show `DropHint` while `isDragging`.
 */
export function fileDrop(attachments: Attachments, canDrop: () => boolean) {
  const [isDragging, setDragging] = createSignal(false);
  const takes = (e: DragEvent) => canDrop() && isFileDrag(e);
  return {
    isDragging,
    onDragOver(e: DragEvent) {
      if (!takes(e)) return;
      e.preventDefault();
      setDragging(true);
    },
    onDragLeave(e: DragEvent & { currentTarget: HTMLElement }) {
      if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
    },
    onDrop(e: DragEvent) {
      setDragging(false);
      if (!takes(e)) return;
      e.preventDefault();
      attachments.attach([...(e.dataTransfer?.files ?? [])]);
    },
  };
}
