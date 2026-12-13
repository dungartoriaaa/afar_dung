import type { FoldersState, Project } from "../model/types";

// A small made-up computer for the demo's folder picker: the folders inside
// each folder, one that cannot be read, and which are trusted.

const HOME = "/home/dev";
const TREE: Record<string, string[]> = {
  "/": ["home", "opt", "srv"],
  "/home": ["dev"],
  "/home/dev": ["code", "Documents", "Downloads"],
  "/home/dev/code": ["garden", "shop", "shop-api", "site", "sketchbook", "tools"],
  "/home/dev/code/shop": ["api", "web"],
  "/home/dev/code/shop/api": [],
  "/home/dev/code/shop/web": [],
  "/home/dev/code/garden": [],
  "/home/dev/code/sketchbook": [],
  "/home/dev/code/shop-api": [],
  "/home/dev/code/site": [],
  "/home/dev/code/tools": [],
  "/home/dev/Documents": ["notes"],
  "/home/dev/Documents/notes": [],
  "/home/dev/Downloads": [],
  "/opt": [],
};
const TRUSTED = ["/home/dev/code/shop", "/home/dev/code/garden", "/home/dev/code/shop-api", "/home/dev/code/site", "/home/dev/code/tools"];

const display = (path: string) => (path === HOME || path.startsWith(`${HOME}/`) ? `~${path.slice(HOME.length)}` : path);
const parentOf = (path: string) => (path === "/" ? undefined : path.slice(0, path.lastIndexOf("/")) || "/");
const lastName = (path: string) => path.slice(path.lastIndexOf("/") + 1) || path;
const isTrusted = (path: string) => TRUSTED.some(t => path === t || path.startsWith(`${t}/`));

/** Why the demo computer starts no terminal in `path`, as a real one answers: a root never, the home folder only with no window. */
export function demoClosed(path: string): "root" | "home-folder" | undefined {
  return path === "/" ? "root" : path === HOME ? "home-folder" : undefined;
}

/** A folder of the demo computer as a project row, or undefined when it has none there. */
export function demoFolder(path: string): Project | undefined {
  return TREE[path] ? { path, folder: display(path), name: lastName(path), isTrusted: isTrusted(path) } : undefined;
}

/** What the demo computer answers to `folders.get`. */
export function demoFolders(path?: string): FoldersState {
  const base = { status: "ready" as const, folders: [], canOpen: false, places: [], truncated: false };
  if (path === undefined) {
    return { ...base, folder: "", places: [{ path: HOME, folder: "~", name: "dev" }, demoFolder("/home/dev/code")!] };
  }
  const parent = parentOf(path);
  const shown = { ...base, path, folder: display(path), ...(parent && { parent }) };
  const names = TREE[path];
  if (!names) return { ...shown, status: "unreadable" };
  return {
    ...shown,
    folders: [...names].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())).map(name => ({ name, path: `${path === "/" ? "" : path}/${name}` })),
    isTrusted: isTrusted(path),
    canOpen: demoClosed(path) !== "root",
  };
}
