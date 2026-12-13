import assert from "node:assert/strict";

import { cases, desktop, framesDuring, pinned, session, shownFrames, withPage } from "./fixtures.mjs";
import { installComputer, transcript } from "./wire.mjs";

const thought = "Check the totals before answering.";
const prompt = "Compare the next two totals.";

async function fold(page, origin, idleFirst) {
  await page.goto(origin + "/s/" + session + "?demo&wire&feed");
  await page.waitForFunction(() => window.__afarWire && window.__afarFeed);
  await page.evaluate(installComputer, { rows: transcript, sessionId: session, live: true });
  await page.evaluate(async thought => {
    const computer = window.__historyComputer;
    await computer.deliver(50);
    computer.state("working");
    computer.send({ type: "turn.start", turnId: "current", from: "computer", text: "Review the totals." });
    computer.send({ type: "turn.delta", rowId: "current-thought", kind: "thinking", text: thought });
    for (let i = 0; i < 3; i++) computer.send({ type: "step.update", stepId: "check-" + i, status: "done", tool: "Read", text: "Check batch " + i });
    // With the assistant's answer in view the finished turn's work is above the viewport
    // and eligible to fold; work the reader is actually looking at should stay expanded.
    computer.send({ type: "turn.delta", rowId: "current-answer", text: Array.from({ length: 40 }, (_, i) => "The reported total matches batch " + i + ".").join("\n\n") });
  }, thought);
  const answer = page.locator('[data-row="current-answer"]');
  await answer.waitFor();
  const thoughtRow = page.getByText(thought, { exact: true });
  assert.equal(await thoughtRow.count(), 1, "a live thought appears once");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => {
    const list = document.querySelector(".thread-list");
    return Math.abs(list.scrollHeight - list.scrollTop - list.clientHeight) < 4 && !document.querySelector(".new-pill");
  });
  const before = await page.locator(".thread-list").evaluate(el => el.scrollHeight - el.scrollTop - el.clientHeight);
  assert.ok(Math.abs(before) < 4, "the reader follows the current reply");
  assert.deepEqual(await page.evaluate(() => window.__afarWire.asks), [], "no initial request for older rows");

  const frames = shownFrames(await framesDuring(page, async () => {
    await page.waitForFunction(() => window.__historyFrames.filter(f => !f.blank && f.thoughts === 1).length >= 2);
    if (idleFirst) {
      await page.evaluate(() => window.__historyComputer.state("idle"));
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    }
    await page.evaluate(text => {
      const computer = window.__historyComputer;
      computer.state("working");
      computer.send({ type: "turn.start", turnId: "next", from: "computer", text });
    }, prompt);
    await page.getByText(prompt, { exact: true }).waitFor();
    await page.waitForTimeout(450);
  }, thought));
  // Snapshot these before opening the fold changes the reader's scroll position.
  const observed = {
    requests: await page.evaluate(() => window.__afarWire.asks),
    jumpButton: await page.locator(".new-pill").count(),
    promptInView: await page.getByText(prompt, { exact: true }).evaluate(el => {
      const row = el.getBoundingClientRect();
      const viewport = el.closest(".thread-list").getBoundingClientRect();
      return row.top >= viewport.top - 1 && row.bottom <= viewport.bottom + 1;
    }),
    maxThoughts: Math.max(...frames.map(f => f.thoughts)),
    worstDistance: Math.max(...frames.map(f => Math.abs(f.end))),
  };
  const button = page.locator(".thread-row").filter({ has: page.locator(".fold-head") }).last().locator(".fold-head");
  assert.equal(await button.getAttribute("aria-expanded"), "false");
  assert.equal(await thoughtRow.count(), 0, "finished work is inside the fold");
  await button.click();
  assert.equal(await button.getAttribute("aria-expanded"), "true");
  assert.equal(await thoughtRow.count(), 1, "expanding the finished turn shows the thought exactly once");
  assert.equal(await page.locator(".fold-body .think-text").filter({ hasText: thought }).count(), 1);
  assert.deepEqual(observed.requests, [], "an arriving prompt must not ask for older pages");
  assert.ok(observed.maxThoughts <= 1, "duplicate thinking text painted during the fold");
  assert.ok(observed.promptInView && !observed.jumpButton, "new prompt is visible while the reader remains pinned: " + JSON.stringify(observed));
  pinned(frames, 4);
}

export async function run({ browser, origin }) {
  await cases([
    ["prompt follows a running turn", () => withPage(browser, { ...desktop, colorScheme: "light" }, p => fold(p, origin, false))],
    ["idle then new prompt", () => withPage(browser, { viewport: { width: 1920, height: 1032 }, colorScheme: "dark" }, p => fold(p, origin, true))],
  ]);
}
