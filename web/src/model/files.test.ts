import { describe, expect, it } from "vitest";

import { FILE_BYTES_MAX, FILE_PART_BYTES, FILES_MAX, baseName, fileProblem, formatSize, parseCsv, partCount, previewKind, projectPath, splitFiles, typeOf } from "./files";

describe("files", () => {
  it("knows which files the panel shows and how", () => {
    expect(["notes.md", "a.TXT", "app.tsx", "Dockerfile", "data.csv", "brief.pdf", "shot.PNG", "report.docx", "sheet.xlsx", "x.zip"].map(previewKind))
      .toEqual(["markdown", "text", "text", "text", "csv", "pdf", "image", "download", "download", "download"]);
  });

  it("finds a message's saved file inside its project, for the computer to send it back", () => {
    expect(projectPath("/home/dev/code/shop-api/uploads/2026-12-10/brief.pdf", "~/code/shop-api")).toBe("uploads/2026-12-10/brief.pdf");
    expect(projectPath(String.raw`C:\Users\dev\code\Shop-API\uploads\2026-12-10\a.zip`, "~/code/shop-api")).toBe("uploads/2026-12-10/a.zip");
    expect(projectPath("/home/dev/uploads/2026-12-10/notes.md", "~")).toBe("uploads/2026-12-10/notes.md");
    expect(projectPath("/home/dev/code/site/uploads/2026-12-10/a.png", "~/code/shop-api")).toBeUndefined();
    expect(projectPath("/home/dev/notes.md", "~")).toBeUndefined();
    expect(projectPath("/home/dev/code/shop-api/", "~/code/shop-api")).toBeUndefined();
    expect(projectPath("/w/a.txt", undefined)).toBeUndefined();
  });

  it("never gives a downloaded file a type a page could run", () => {
    expect([typeOf("page.html"), typeOf("logo.svg"), typeOf("brief.pdf"), typeOf("a.ts"), typeOf("x.bin")])
      .toEqual(["application/octet-stream", "application/octet-stream", "application/pdf", "text/plain", "application/octet-stream"]);
  });

  it("refuses a file over 25 MB, a message past 100 MB or past the most files", () => {
    expect(fileProblem({ size: FILE_BYTES_MAX + 1 }, [])).toBe("too-large");
    expect(fileProblem({ size: FILE_BYTES_MAX }, [])).toBeUndefined();
    expect(fileProblem({ size: 2_000_000 }, Array.from({ length: 4 }, () => ({ size: 24_900_000 })))).toBe("message-full");
    expect(fileProblem({ size: 1 }, Array.from({ length: FILES_MAX }, () => ({ size: 1 })))).toBe("too-many");
  });

  it("sends an empty file as one part, others in parts of the photo size", () => {
    expect([partCount(0), partCount(1), partCount(FILE_PART_BYTES), partCount(FILE_PART_BYTES + 1)]).toEqual([1, 1, 1, 2]);
  });

  it("draws the computer's lines naming saved files as files, and keeps the words", () => {
    const sent = "Compare these\n\n[Attached file: C:\\proj\\uploads\\2026-12-09\\brief.pdf]\n[Attached file: /home/me/p/uploads/2026-12-09/a b.csv]";
    expect(splitFiles(sent)).toEqual({ text: "Compare these", files: ["C:\\proj\\uploads\\2026-12-09\\brief.pdf", "/home/me/p/uploads/2026-12-09/a b.csv"] });
    expect(splitFiles("just [Attached file: x] inline")).toEqual({ text: "just [Attached file: x] inline", files: [] });
    expect(baseName("C:\\proj\\uploads\\brief.pdf")).toBe("brief.pdf");
  });

  it("reads a CSV with quotes, doubled quotes, line breaks in quotes and semicolons", () => {
    expect(parseCsv('a,b\n"x, y","say ""hi"""\r\n"two\nlines",3\n').rows).toEqual([["a", "b"], ["x, y", 'say "hi"'], ["two\nlines", "3"]]);
    expect(parseCsv("a;b\n1;2").rows).toEqual([["a", "b"], ["1", "2"]]);
    const long = parseCsv(Array.from({ length: 10 }, (_, i) => `${i}`).join("\n"), 4);
    expect([long.rows.length, long.isCut]).toEqual([4, true]);
  });

  it("writes sizes in decimal units", () => {
    expect([formatSize(0), formatSize(999), formatSize(1500), formatSize(25_000_000), formatSize(123_400_000)]).toEqual(["0 B", "999 B", "1.5 KB", "25 MB", "123 MB"]);
  });
});
