// A long busy session with two turns: a finished turn, then a running turn with many long Windows-path
// commands, short English thinking lines, Vietnamese and English words, three agents running.
export function fixtureRows(now) {
  const rows = [];
  let n = 0;
  const at = () => now - 600_000 + (n++) * 4000;
  const user = text => rows.push({ kind: "user", id: `u${n}`, text, at: at(), from: "phone" });
  const think = text => rows.push({ kind: "thinking", id: `th${n}`, text, at: at() });
  const say = markdown => rows.push({ kind: "claude", id: `c${n}`, markdown, at: at() });
  const step = (tool, title, status = "done", extra = {}) => rows.push({ kind: "step", id: `st${n}`, tool, title, status, at: at(), ...extra });

  // A finished turn.
  user("Đối chiếu danh sách sản phẩm với bảng tổng hợp của tháng trước rồi ghi lại các mã hàng bị thiếu trong bản xuất.");
  think("The totals agree for most categories. I will compare the last two worksheets before changing the importer.");
  step("Bash", "Ran cd D:/projects/sample-workspace/long-project-directory/catalog-import && git -C D:/projects/sample-workspace/long-project-directory/catalog-import log --oneline -5", "done", { detail: "1111aaaa Merge branch 'fix/catalog-units' into feat/catalog-import" });
  step("Read", "Read D:/projects/sample-workspace/long-project-directory/catalog-import/web/src/main.tsx");
  think("The sample inventory includes a discontinued item, so the archived catalog should supply its description.");
  step("Bash", "Ran ls -la D:/scratch/build-output/current/ | head -20; ls D:/scratch/work/temporary-build-directory/inventory-export-rehearsal/");
  say("Mình tìm thấy một dòng thiếu mã kho. Bản xuất của cửa hàng có phần ghi chú cho mặt hàng đó trong tệp `D:/projects/sample-workspace/long-project-directory/inventory-check/web/src/report/stock.ts`, xem https://example.invalid/a/very/long/url/that/keeps/going/and/going/without/any/break/at/all?with=query&and=more_parameters_here.");

  // The running turn.
  user("Please check the remaining entries against the catalog. Đối chiếu cả các mặt hàng đã ngừng bán trong danh sách ở D:/projects/sample-workspace/long-project-directory/catalog-import/web/dist/index.html");
  step("SendMessage", "SendMessage");
  step("ToolSearch", "ToolSearch");
  step("WebSearch", "WebSearch");
  step("WebSearch", "WebSearch");
  think("The descriptions in the two catalogs use different abbreviations. I will check the unit of measure first and then compare the original product codes.");
  step("Bash", "Ran cd D:/projects/sample-workspace/long-project-directory/catalog-import && pnpm --filter @afar/web build --outDir D:/projects/sample-workspace/long-project-directory/phone-view/dist");
  think("The same code appears in two warehouses. The count should group the entries by warehouse before adding the units.");
  step("Bash", "Ran ls -la D:/scratch/build-output/current/ | head -20; ls D:/scratch/work/temporary-build-directory/");
  think("The archived catalog still lists the original item code. I can use the old label to find the missing entry.");
  step("Bash", "Ran cd D:/projects/sample-workspace/long-project-directory/catalog-import && git -C D:/projects/sample-workspace/long-project-directory/catalog-import status --short");
  think("I will record the missing item under its original department in the summary.");
  think("Mình đang đối chiếu số liệu giữa hai kho. Các dòng có cùng mã nhưng khác đơn vị tính được ghi ra riêng để có thể kiểm lại trước khi cộng vào bảng tổng hợp.\n\nThen I check the export.");
  step("Bash", "Ran cd D:/projects/sample-workspace/long-project-directory && git -C D:/projects/sample-workspace/long-project-directory/catalog-import worktree add ../inventory-check -b fix/inventory-check 1111aaaa; cd inventory-check && pnpm install --offline");
  step("Agent", "Compare the warehouse totals", "running", { agentId: "a1" });
  step("Agent", "Read the archived inventory", "running", { agentId: "a2" });
  step("Agent", "Look up old product codes", "running", { agentId: "a3" });
  say("The inventory report and its export are ready for review. Sample checksum: `sha256-0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef`\n\n```powershell\nGet-ChildItem -Recurse D:\\projects\\sample-workspace\\long-project-directory\\catalog-import\\web\\dist\\assets | Where-Object { $_.Length -gt 100000 } | Select-Object FullName, Length\n```\n\n| File | Size | Note |\n| --- | --- | --- |\n| D:/projects/sample-workspace/long-project-directory/catalog-import/web/dist/assets/inventory-export.js | 410.50 kB | main bundle |\n| sw.js | 4 kB | catalog worker |");
  for (let i = 0; i < 8; i++) {
    step("Bash", `Ran node D:/projects/sample-workspace/long-project-directory/scroll-view/e2e-open.mjs D:/projects/sample-workspace/long-project-directory/catalog-import/web/dist D:/projects/sample-workspace/long-project-directory/scroll-view/out-${i} all all`);
    if (i % 3 === 2) think(`Check ${i}: the item counts agree; next I compare the warehouse names.`);
  }
  step("Edit", "Edit D:/projects/sample-workspace/long-project-directory/catalog-import/web/src/report/stock.ts", "done", { change: { file: "D:/projects/sample-workspace/long-project-directory/catalog-import/web/src/report/stock.ts", added: 12, removed: 3 } });
  think("Now the catalog build.");
  step("Bash", "Ran cd D:/projects/sample-workspace/long-project-directory/catalog-import/web && npx vite build --outDir D:/projects/sample-workspace/long-project-directory/phone-view/dist-after 2>&1 | tail -3", "running");
  return rows;
}

export function fixtureAgents(now) {
  const one = (id, description, line) => ({
    view: { id, status: "running", description, type: "general-purpose", startedAt: now - 300_000, steps: [], cut: [], rev: 1, isFull: false, skipped: 0 },
    entry: { id, stepId: "", description, type: "general-purpose", status: "running", line, uses: 7, startedAt: now - 300_000, isBackground: true },
  });
  return [
    one("a1", "Compare the warehouse totals", "Run cd /scratch/work/temporary-build-directory/inventory-export-rehearsal && ls -la"),
    one("a2", "Read the archived inventory", "Read D:/projects/sample-workspace/long-project-directory/catalog-import/catalog/src/import.rs"),
    one("a3", "Look up old product codes", "Grep productCode in D:/projects/sample-workspace/long-project-directory/catalog-import/web/src"),
  ];
}
