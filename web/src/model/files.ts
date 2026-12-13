import { b64urlEncode } from "@afar/protocol";

import { newPhotoId } from "./photos";

// Files sent from the app and files of the session's project folder (docs/phone-app.md). A file travels as a photo does, in parts of the same size; the
// computer saves it under `uploads/<day>/` in the project folder and names the
// saved path in the prompt (plugin `files/uploads.ts`), a line the app draws as
// a file chip.

/** A file waiting in the composer until it is sent. */
export interface FileDraft {
  id: string;
  name: string;
  size: number;
  file: Blob;
}

/** Bytes per part, as photos travel; the most one file and one message may weigh, and how many files. Match the mod. */
export const FILE_PART_BYTES = 96_000;
export const FILE_BYTES_MAX = 25_000_000;
export const MESSAGE_FILES_BYTES_MAX = 100_000_000;
export const FILES_MAX = 20;

const FILE_LINE = /^\[Attached file: (.+)\]$/;

export function newFileDraft(file: File): FileDraft {
  return { id: newPhotoId(), name: file.name || "file", size: file.size, file };
}

/** Why a picked file cannot join the message, or undefined when it can. */
export function fileProblem(file: { size: number }, held: readonly { size: number }[]): "too-large" | "message-full" | "too-many" | undefined {
  if (file.size > FILE_BYTES_MAX) return "too-large";
  if (held.length >= FILES_MAX) return "too-many";
  if (held.reduce((sum, f) => sum + f.size, 0) + file.size > MESSAGE_FILES_BYTES_MAX) return "message-full";
  return undefined;
}

/** Parts a file of this size travels in: an empty file is one empty part. */
export function partCount(size: number): number {
  return Math.max(1, Math.ceil(size / FILE_PART_BYTES));
}

/** One part of a file's bytes, base64url, read only when it is sent. */
export async function filePart(file: Blob, index: number): Promise<string> {
  const slice = file.slice(index * FILE_PART_BYTES, (index + 1) * FILE_PART_BYTES);
  return b64urlEncode(new Uint8Array(await slice.arrayBuffer()));
}

/** A prompt as the person wrote it, and the paths of the files its lines name. */
export function splitFiles(text: string): { text: string; files: string[] } {
  const files: string[] = [];
  const kept = text.split("\n").filter(line => {
    const path = FILE_LINE.exec(line.trim())?.[1];
    if (path) files.push(path);
    return !path;
  });
  return { text: files.length ? kept.join("\n").trim() : text, files };
}

/** The last part of a path, whichever separator it uses. */
export function baseName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}

/**
 * A file's path inside its session's project, as the computer's `file.get` takes it,
 * or undefined where the file is not inside it. The folder arrives shortened
 * ("~/code/shop-api") and the file absolute. In the home folder ("~") only a
 * message's upload is placed: the computer saves those under `uploads/<day>/`.
 */
export function projectPath(file: string, folder: string | undefined): string | undefined {
  const path = file.replace(/\\/g, "/");
  const base = (folder ?? "").replace(/\\/g, "/").replace(/^~/, "").replace(/\/+$/, "");
  if (!base) {
    const at = path.lastIndexOf("/uploads/");
    return folder?.trim() === "~" && at >= 0 ? path.slice(at + 1) : undefined;
  }
  const at = path.toLowerCase().lastIndexOf(base.toLowerCase() + "/");
  return at >= 0 && path.length > at + base.length + 1 ? path.slice(at + base.length + 1) : undefined;
}

export type PreviewKind = "markdown" | "text" | "image" | "pdf" | "csv" | "download";

const TEXT_NAMES = new Set(["dockerfile", "makefile", "license", "readme", ".gitignore", ".env.example", ".editorconfig"]);
const TEXT_EXTENSIONS = new Set([
  "txt", "log", "json", "jsonc", "yaml", "yml", "toml", "ini", "cfg", "conf", "xml", "html", "htm", "css", "scss",
  "js", "jsx", "mjs", "cjs", "ts", "tsx", "py", "rb", "go", "rs", "java", "kt", "swift", "c", "h", "cpp", "hpp", "cs",
  "php", "sh", "bash", "zsh", "ps1", "bat", "sql", "graphql", "vue", "svelte", "lua", "r", "dart", "env", "tsv",
]);
const IMAGE_TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };
const TYPES: Record<string, string> = {
  ...IMAGE_TYPES, pdf: "application/pdf", md: "text/markdown", csv: "text/csv", json: "application/json",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", zip: "application/zip",
};

function extension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

/** How the Files panel shows a file: rendered, as text, as a picture, in the browser's PDF viewer, as a table, or only to download. */
export function previewKind(name: string): PreviewKind {
  const ext = extension(name);
  if (ext === "md" || ext === "markdown") return "markdown";
  if (ext === "csv") return "csv";
  if (ext === "pdf") return "pdf";
  if (IMAGE_TYPES[ext]) return "image";
  if (TEXT_EXTENSIONS.has(ext) || TEXT_NAMES.has(name.toLowerCase())) return "text";
  return "download";
}

/** The type a downloaded file is given; never one a page could run (SVG, HTML go as plain bytes). */
export function typeOf(name: string): string {
  const ext = extension(name);
  if (ext === "html" || ext === "htm" || ext === "svg") return "application/octet-stream";
  return TYPES[ext] ?? (previewKind(name) === "text" ? "text/plain" : "application/octet-stream");
}

/** Text the panel shows as text at most; a larger file is offered to download. */
export const TEXT_PREVIEW_MAX = 1_000_000;
/** Rows a CSV preview draws. */
export const CSV_ROWS_MAX = 500;

/** A CSV as rows of cells: quoted cells, doubled quotes and line breaks in quotes; at most `maxRows` rows. */
export function parseCsv(source: string, maxRows = CSV_ROWS_MAX): { rows: string[][]; isCut: boolean } {
  const text = source.replace(/^﻿/, "");
  const delimiter = (text.split("\n")[0] ?? "").split(";").length > (text.split("\n")[0] ?? "").split(",").length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
      continue;
    }
    if (c === '"' && cell === "") quoted = true;
    else if (c === delimiter) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      if (rows.length > maxRows) return { rows: rows.slice(0, maxRows), isCut: true };
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return { rows: rows.slice(0, maxRows), isCut: rows.length > maxRows };
}

/** "12 KB", "3.4 MB": decimal units, as the limits are written. */
export function formatSize(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1000;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit++;
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}
