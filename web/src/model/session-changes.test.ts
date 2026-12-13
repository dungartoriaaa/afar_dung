import { describe, expect, it } from "vitest";

import { sessionChanges } from "./session-changes";
import type { ChangedFile, ThreadItem } from "./types";

const file = (name: string, added: number, removed: number, stepId: string): ChangedFile =>
  ({ file: `/p/${name}`, path: name, added, removed, stepIds: [stepId] });
const card = (id: string, files: ChangedFile[]): ThreadItem => ({ kind: "changes", id, files, at: 0 });

describe("sessionChanges", () => {
  it("sums a file changed in several turns and keeps its edits in order", () => {
    const rows = [card("c1", [file("a.ts", 2, 1, "s1")]), { kind: "claude", id: "x", markdown: "", at: 0 } as ThreadItem, card("c2", [file("a.ts", 3, 0, "s2")])];
    expect(sessionChanges(rows)).toEqual([{ file: "/p/a.ts", path: "a.ts", added: 5, removed: 1, stepIds: ["s1", "s2"] }]);
  });
  it("lists the file changed last first", () => {
    const rows = [card("c1", [file("a.ts", 1, 0, "s1"), file("b.ts", 1, 0, "s2")]), card("c2", [file("a.ts", 1, 0, "s3")])];
    expect(sessionChanges(rows).map(f => f.path)).toEqual(["a.ts", "b.ts"]);
  });
  it("is empty without changes", () => {
    expect(sessionChanges([])).toEqual([]);
  });
});
