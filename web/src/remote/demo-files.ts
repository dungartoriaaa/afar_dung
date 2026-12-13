import { createSignal, type Accessor } from "solid-js";

import { baseName, typeOf, type FileDraft } from "../model/files";
import type { FileDownload, FileEntry, FolderListing, SentFile } from "../model/types";
import { png, zip } from "./demo-bytes";

// The demo's project folder for the Files panel: a few documents a business
// analyst would keep, Claude's changes marked, and what the composer sends
// saved under uploads/<day>/ as the computer saves it.

const text = (s: string) => new TextEncoder().encode(s);

/** A one-page PDF the browser's viewer opens, with its cross-reference table counted. */
function samplePdf(): Uint8Array {
  const stream = "BT /F1 18 Tf 72 720 Td (Checkout rounding: requirements) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((object, i) => {
    const at = body.length;
    body += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return at;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(o => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return text(body);
}

const SAMPLE: Record<string, Uint8Array> = {
  "README.md": text("# Shop API\n\nOrders, carts and totals for the shop.\n\n## Rounding\n\nTotals round **once**, after any coupon, so a line never loses half a cent.\n\n- `src/cart.ts` holds the totals\n- `docs/` holds the briefs\n"),
  "docs/brief.md": text("# Checkout brief\n\n| Case | Expected |\n| --- | --- |\n| 3 x 0.335 | 1.01 |\n| Coupon 10% | 0.91 |\n\nAsk finance before changing the rounding mode.\n"),
  "docs/requirements.pdf": samplePdf(),
  "docs/sample-orders.csv": text("order,customer,items,total\n1042,\"Lan, Pham\",3,1.01\n1043,Minh Tran,1,12.50\n1044,\"Alex \"\"AJ\"\" Kim\",2,7.98\n"),
  "docs/meeting-notes.txt": text("Thursday sync\n- Finance agrees: round once, at the end.\n- QA to add the coupon case.\n"),
  "docs/budget.xlsx": new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...Array.from({ length: 2400 }, (_, i) => (i * 31) % 256)]),
  "src/cart.ts": text("export function orderTotal(lines: Line[], coupon?: Coupon) {\n  let cents = 0;\n  for (const line of lines) cents += line.price * line.qty;\n  if (coupon) cents = applyCoupon(cents, coupon);\n  // Round once, after the discount.\n  return roundCents(cents);\n}\n"),
  ".git/HEAD": text("ref: refs/heads/main\n"),
  "node_modules/.package-lock.json": text("{}\n"),
};

/** The yearly pricing view as Claude saved it: a tinted page, the plan header, two plan cards. */
function pricingShot(): Uint8Array {
  const inside = (x: number, y: number, [left, top, right, bottom]: readonly number[]) => x >= left! && x < right! && y >= top! && y < bottom!;
  return png(320, 200, (x, y) => {
    if (inside(x, y, [24, 18, 296, 46])) return inside(x, y, [120, 28, 200, 36]) ? [40, 52, 72] : [255, 255, 255];
    for (const card of [[24, 62, 154, 182], [166, 62, 296, 182]] as const) {
      if (!inside(x, y, card)) continue;
      return inside(x, y, [card[0] + 14, 78, card[0] + 70, 92]) ? [30, 120, 80] : inside(x, y, [card[0] + 14, 150, card[2] - 14, 168]) ? [32, 32, 36] : [250, 252, 250];
    }
    return [207, 232, 214];
  });
}

/** Files Claude sent from outside the project (the pricing thread, demo.ts): served by their exact paths alone. */
const SENT: Record<string, Uint8Array> = {
  "/home/dev/scratch/pricing-yearly.png": pricingShot(),
  "/home/dev/Downloads/pricing-page.zip": zip({
    "pricing/index.html": text("<!doctype html>\n<title>Pricing</title>\n<h1>Pricing</h1>\n<p>Yearly: $120 / $290</p>\n"),
    "pricing/README.txt": text("The pricing page as checked, saved for the record.\n"),
  }),
};

/** The demo's sent files as a SendUserFile card names them. */
export function demoSentFiles(): SentFile[] {
  return Object.entries(SENT).map(([path, bytes]) => ({ path, name: baseName(path), size: bytes.length }));
}

const CHANGED = ["README.md", "src/cart.ts"];
const HIDDEN = new Set([".git", "node_modules"]);
const MTIME = Date.now() - 3 * 60 * 60_000;

/** `report.pdf`, then `report (2).pdf`, as the computer numbers a name already taken. */
function numbered(name: string, n: number): string {
  const dot = name.lastIndexOf(".");
  if (n <= 1) return name;
  return dot > 0 ? `${name.slice(0, dot)} (${n})${name.slice(dot)}` : `${name} (${n})`;
}

function day(at = new Date()): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}

export function demoFiles() {
  const files = new Map<string, { bytes: Uint8Array; mtimeMs: number }>(Object.entries(SAMPLE).map(([path, bytes]) => [path, { bytes, mtimeMs: MTIME }]));

  const isShown = (path: string, showHidden: boolean) => showHidden || !path.split("/").some(part => HIDDEN.has(part));
  const isChanged = (path: string) => CHANGED.some(c => c === path || c.startsWith(path + "/"));

  function entriesIn(dir: string, showHidden: boolean): FileEntry[] {
    const prefix = dir ? dir + "/" : "";
    const seen = new Map<string, FileEntry>();
    for (const [path, file] of files) {
      if (!path.startsWith(prefix)) continue;
      const [name, ...rest] = path.slice(prefix.length).split("/");
      const full = prefix + name!;
      if (seen.has(full) || !isShown(full, showHidden)) continue;
      seen.set(full, {
        name: name!, path: full, kind: rest.length ? "folder" : "file",
        ...(!rest.length && { size: file.bytes.length, mtimeMs: file.mtimeMs }),
        ...(isChanged(full) && { isChanged: true }),
        ...(HIDDEN.has(name!) && { isHidden: true }),
      });
    }
    return [...seen.values()].sort((a, b) => (a.kind !== b.kind ? (a.kind === "folder" ? -1 : 1) : a.name.localeCompare(b.name)));
  }

  /** As the computer answers, a moment later. */
  function later(listing: FolderListing): Accessor<FolderListing> {
    const [state, setState] = createSignal<FolderListing>({ status: "loading" });
    setTimeout(() => setState(listing), 250);
    return state;
  }

  return {
    list(path: string, showHidden: boolean): Accessor<FolderListing> {
      const entries = entriesIn(path, showHidden);
      return later(entries.length || !path ? { status: "ready", entries, isCut: false } : { status: "refused", reason: "missing" });
    },
    search(query: string, showHidden: boolean): Accessor<FolderListing> {
      const q = query.trim().toLowerCase();
      const found = new Map<string, FileEntry>();
      for (const path of files.keys()) {
        const parts = path.split("/");
        parts.forEach((name, i) => {
          const full = parts.slice(0, i + 1).join("/");
          if (!name.toLowerCase().includes(q) || found.has(full) || !isShown(full, showHidden)) return;
          const file = files.get(full);
          found.set(full, { name, path: full, kind: file ? "file" : "folder", ...(file && { size: file.bytes.length }),
            ...(isChanged(full) && { isChanged: true }) });
        });
      }
      return later({ status: "ready", entries: [...found.values()], isCut: false });
    },
    download(path: string): Accessor<FileDownload> {
      const sent = SENT[path];
      const file = files.get(path) ?? (sent && { bytes: sent, mtimeMs: MTIME });
      const [state, setState] = createSignal<FileDownload>({ status: "loading", received: 0, total: file?.bytes.length ?? 0 });
      setTimeout(() => setState(file
        ? { status: "ready", bytes: file.bytes, url: URL.createObjectURL(new Blob([file.bytes as BlobPart], { type: typeOf(path) })) }
        : { status: "refused", reason: "missing" }), 300);
      return state;
    },
    changed: () => CHANGED,
    /** Saves a message's files as the computer does, never over one already there, and answers their paths in `root`, the session's folder. */
    async save(drafts: readonly FileDraft[], progress?: (fileId: string, sent: number) => void, root = "~/code/shop-api"): Promise<string[]> {
      const saved: string[] = [];
      for (const draft of drafts) {
        for (let step = 1; step <= 4; step++) {
          await new Promise(resolve => setTimeout(resolve, 120));
          progress?.(draft.id, Math.round((draft.size * step) / 4));
        }
        const folder = `uploads/${day()}`;
        let path = "";
        for (let n = 1; !path || files.has(path); n++) path = `${folder}/${numbered(baseName(draft.name), n)}`;
        files.set(path, { bytes: new Uint8Array(await draft.file.arrayBuffer()), mtimeMs: Date.now() });
        saved.push(`${root.replace(/^~/, "/home/dev")}/${path}`);
      }
      return saved;
    },
  };
}
