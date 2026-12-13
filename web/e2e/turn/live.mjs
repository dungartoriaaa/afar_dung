import assert from "node:assert/strict";
import { action, box, desktop, phone, startLanding, withPage } from "./pages.mjs";

// Only the computer endpoint is scripted. Each incoming message goes through the protocol
// parser and the same LiveState reducer that receives decrypted messages on a paired device.
async function receive(page, ...messages) {
  await page.evaluate(messages => {
    for (const message of messages) window.__afarWire.apply({ v: 1, sessionId: "s-notes", ...message });
  }, messages);
}

const delta = (rowId, text, kind) => ({ type: "turn.delta", rowId, text, ...(kind && { kind }) });
const step = (stepId, tool, text, status) => ({ type: "step.update", stepId, tool, text, status });
const tasks = (first, second) => ({ type: "tasks.update", tasks: [
  { taskId: "one", text: "Read notes", status: first },
  { taskId: "two", text: "Review updates", status: second },
] });

async function stream(page, mobile) {
  await page.locator(".thread-list").waitFor();
  await page.evaluate(() => window.__afarFeed.session("s-notes", { state: "working" }));
  await receive(page, { type: "turn.start", turnId: "start", from: "computer", text: "Review the changes" },
    delta("thought", "I will check", "thinking"));
  const list = page.locator(".thread-list");
  const thought = list.locator(".think-text");
  await thought.filter({ hasText: /^I will check$/ }).waitFor();
  await receive(page, delta("thought", " the notes first.", "thinking"));
  await thought.filter({ hasText: /^I will check the notes first\.$/ }).waitFor();
  assert.equal(await thought.count(), 1);
  await receive(page, delta("reply", "Reviewing"));
  await list.getByText("Reviewing", { exact: true }).waitFor();
  await receive(page, delta("reply", " the release notes."));
  await list.getByText("Reviewing the release notes.", { exact: true }).waitFor();
  assert.equal(await list.getByText("Reviewing", { exact: true }).count(), 0);

  await receive(page, step("read", "Read", "Read notes.md", "running"));
  await list.locator(".step.running", { hasText: "notes.md" }).waitFor();
  await receive(page, step("read", "Read", "Read notes.md", "done"), step("check", "Bash", "Run checks", "running"));
  const group = list.locator(".steps-head");
  assert.equal(await group.getAttribute("aria-expanded"), "false");
  assert.match(await group.innerText(), /2 steps/);
  await group.click();
  assert.equal(await list.locator(".steps-body .step.done").count(), 1);
  await list.locator(".steps-body .step.running", { hasText: "Run checks" }).waitFor();
  await receive(page, step("check", "Bash", "Run checks", "done"));
  assert.equal(await list.locator(".steps-body .step.done").count(), 2);

  await receive(page, tasks("in_progress", "pending"));
  const card = list.locator(".task-card");
  assert.equal(await card.locator(".in_progress .task-text").textContent(), "Read notes");
  await receive(page, tasks("completed", "in_progress"));
  assert.equal(await card.locator(".in_progress .task-text").textContent(), "Review updates");
  await receive(page, tasks("completed", "completed"));
  assert.equal(await list.locator(".task-card.finished .task-item.completed").count(), 2);

  const background = { taskId: "build", kind: "command", label: "Build documentation", startedAt: Date.now() - 60_000 };
  await receive(page, { type: "agents.update", agents: [], background: [{ ...background, status: "running" }] });
  const work = page.locator(mobile ? ".agentsbar" : ".work-pill");
  assert.match(await work.innerText(), /1 command in the background/);
  await work.click();
  const panel = page.locator(".agent-list-view:visible");
  await panel.locator(".is-task.running", { hasText: "Build documentation" }).waitFor();
  await receive(page, { type: "agents.update", agents: [], background: [{ ...background, status: "done", endedAt: Date.now() }] },
    { type: "turn.note", rowId: "build-status", kind: "task", text: "Build documentation finished", status: "done", detail: "Rendered three files" });
  await panel.locator(".is-task.done", { hasText: "Build documentation" }).waitFor();
  await page.keyboard.press("Escape");
  await work.waitFor({ state: "detached" });
  await list.locator(".row-task", { hasText: "Build documentation finished" }).click();
  await list.getByText("Rendered three files", { exact: true }).waitFor();
}

// A long API error opens to its last line, where the engine says how to recover.
async function longError(page) {
  await page.locator(".thread-list").waitFor();
  const lines = ["API Error: 500 Internal server error", ...Array.from({ length: 6 }, (_, n) => `  at request step ${n + 1}`),
    "Run /login and send your message again."];
  await receive(page, { type: "turn.note", rowId: "long-error", kind: "error", text: lines.join("\n") });
  const row = page.locator(".row-failure").last();
  const details = row.locator(".row-failure-text");
  await details.waitFor();
  assert.ok(await details.evaluate(el => el.scrollHeight > el.clientHeight + 1), "the details start folded");
  // One button whose name changes with its state.
  const more = row.locator(".row-failure-more");
  assert.equal(await more.innerText(), "Show full details");
  await more.click();
  assert.equal(await more.getAttribute("aria-expanded"), "true");
  assert.ok(await details.evaluate(el => el.scrollHeight <= el.clientHeight + 1), "every line shows once opened");
  await row.getByText("Run /login and send your message again.", { exact: false }).waitFor();
  await row.getByRole("button", { name: "Show less" }).click();
  assert.ok(await details.evaluate(el => el.scrollHeight > el.clientHeight + 1), "Show less folds it again");
}

export async function run({ browser, origin }) {
  for (const options of [desktop, phone]) {
    await withPage(browser, origin, options, "/s/s-notes?demo&wire&feed", page => stream(page, options === phone));
  }
  await withPage(browser, origin, phone, "/s/s-notes?demo&wire&feed", longError);
  await withPage(browser, origin, { ...phone, reducedMotion: "reduce" }, undefined, async page => {
    await startLanding(page, origin);
    // The first chunk has no unfinished Markdown delimiter that changes face at turn end.
    await page.clock.runFor(200);
    const reply = page.locator('[data-row="c1"] .prose');
    const partial = await reply.textContent();
    assert.equal(partial.trim(), "New he");
    await action(page, "Stop current turn").click();
    await action(page, "Stop current turn").waitFor({ state: "detached" });
    assert.equal(await page.locator(".thread-list .step.running").count(), 0, "the interrupted edit no longer runs");
    await box(page).fill("Start a fresh turn");
    await action(page, "Send").click();
    // The previous stream's completion callback also must not finish this new turn.
    await page.clock.runFor(5000);
    assert.equal(await reply.textContent(), partial, "no text arrives after stopping the stream");
    assert.equal(await action(page, "Stop current turn").count(), 1, "next turn is still running");
  });
}
