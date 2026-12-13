export const turns = 160;

function reply(i) {
  const paragraph = `Đã kiểm tra mục ${i}. Các bản ghi được nhóm theo ngày để người đọc đối chiếu số lượng trong báo cáo với từng bước đã hoàn thành. Mỗi mục có phần mô tả và kết quả kiểm tra ở cuối.`;
  return [
    `## Kiểm tra mục ${i}`, paragraph, "",
    "1. Đọc **số lượng** trong báo cáo và so sánh với kết quả của lượt trước.",
    "2. Xem từng thay đổi của mục đang chọn trong danh sách.",
    "3. Ghi lại những câu hỏi cần trả lời ở lượt sau.",
    ...(i % 3 !== 1 ? [
      "", "```ts", `const rows = batches.slice(${i}, ${i + 1});`, "const total = rows.reduce((sum, row) => sum + row.count, 0);", "```",
      "", "### Kết quả", paragraph, "", "```text", `batch=${i}`, "check=complete", "```",
      "", "- Đã đọc báo cáo.", "- Đã kiểm tra số liệu.", "- Đã lưu kết quả.",
    ] : []),
  ].join("\n");
}

export const transcript = [];
for (let i = 0; i < turns; i++) {
  transcript.push({ type: "turn.start", turnId: "t" + i, text: "Kiểm tra báo cáo số " + i, from: "computer" });
  for (let n = 0; n < i % 5; n++) {
    transcript.push({ type: "step.update", stepId: `s${i}-${n}`, status: "done", tool: "Read", text: `Read batch ${i}.${n}`, detail: "Checked the totals." });
  }
  transcript.push({ type: "turn.delta", rowId: "r" + i, text: reply(i) });
}

// The demo wire owns the LiveState rows/history. Session chrome comes from the demo
// feed, so change both when the computer starts/stops working.
export function installComputer({ rows, sessionId, live }) {
  const wire = window.__afarWire;
  const summary = status => ({ sessionId, title: "Release notes 0.4", status, folder: "~/projects/notes" });
  const send = msg => wire.apply({ v: 1, sessionId, ...msg });
  function state(status) {
    wire.apply({ v: 1, type: "session.update", session: summary(status) });
    window.__afarFeed.session(sessionId, { state: status === "ended" ? "idle" : status });
  }
  if (live) wire.apply({ v: 1, type: "session.list", sessions: [summary("idle")] });
  async function deliver(last, perTask = 5) {
    const messages = rows.slice(-last);
    send({ type: "history.start", hasMore: last < rows.length });
    for (let i = 0; i < messages.length; i += perTask) {
      for (const msg of messages.slice(i, i + perTask)) send(msg);
      if (i + perTask < messages.length) await new Promise(resolve => setTimeout(resolve, 6));
    }
    state(live ? "idle" : "ended");
  }
  window.__historyComputer = { send, state, deliver };
}
