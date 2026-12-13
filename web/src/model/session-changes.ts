import type { ChangedFile, ThreadItem } from "./types";

/**
 * Every file the session's finished turns changed, as the side panel lists
 * them (model/changes.ts makes a card per turn): one entry per file, its lines
 * added and removed summed and its edits in order, the file changed last first.
 */
export function sessionChanges(rows: readonly ThreadItem[]): ChangedFile[] {
  const byFile = new Map<string, ChangedFile>();
  for (const row of rows) {
    if (row.kind !== "changes") continue;
    for (const file of row.files) {
      const held = byFile.get(file.file);
      byFile.delete(file.file);
      byFile.set(file.file, held
        ? { ...held, path: file.path, added: held.added + file.added, removed: held.removed + file.removed, stepIds: [...held.stepIds, ...file.stepIds] }
        : file);
    }
  }
  return [...byFile.values()].reverse();
}
