import { createContext, type Accessor } from "solid-js";

import type { FileDownload, SentFile } from "../../model/types";

/**
 * Opens a file a message names (its path as the computer saved it) to preview
 * and download, from the session's project (screens/Thread.tsx). `canOpen` is
 * false where the computer cannot send it: outside the project, or an older Afar.
 * A file Claude sent opens by the path the computer named it by (`openSent`,
 * `fetchSent`), where `canFetch` says the computer sends files at all.
 */
export const FileOpener = createContext<{
  canOpen(path: string): boolean;
  open(path: string): void;
  canFetch(): boolean;
  openSent(file: SentFile): void;
  fetchSent(file: SentFile): Accessor<FileDownload>;
}>();
