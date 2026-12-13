import assert from "node:assert/strict";
import { action, box, desktop, phone, sent, startLanding, withPage } from "./pages.mjs";

const queueRow = page => page.locator(".queued-row");
const send = async (page, text, label = "Queue a message") => {
  await box(page).fill(text);
  await action(page, label).click();
};

async function draftWhileEditing(page) {
  const input = box(page);
  await input.waitFor();
  await page.evaluate(() => window.__afarFeed.session("s-notes", { state: "working", hasFiles: true }));
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGOQivgvFfGfAUIBACTWBcWbCXMJAAAAAElFTkSuQmCC", "base64");
  const photo = page.locator('.composer input[accept="image/*"]');
  const thumbnail = page.locator(".photo-tray img");
  await photo.setInputFiles({ name: "queued.png", mimeType: "image/png", buffer: png });
  await thumbnail.waitFor();
  const queuedPhoto = await thumbnail.getAttribute("src");
  await send(page, "First queued message");
  await send(page, "Another queued message");
  await input.fill("Keep these notes for later");
  await photo.setInputFiles({ name: "notes.png", mimeType: "image/png", buffer: png });
  await thumbnail.waitFor();
  const draftPhoto = await thumbnail.getAttribute("src");
  await page.locator('.composer input[type="file"]:not([accept])').setInputFiles({
    name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("draft attachment"),
  });
  const file = page.getByRole("button", { name: "Remove notes.txt" });
  await file.waitFor();
  const first = queueRow(page).filter({ hasText: "First queued message" });
  await first.getByRole("button", { name: "Edit", exact: true }).click();
  assert.equal(await input.inputValue(), "First queued message");
  assert.deepEqual(await thumbnail.evaluateAll(images => images.map(image => image.src)), [queuedPhoto], "the edit has only its own photo");
  assert.equal(await file.count(), 0, "the later file stays with its draft");
  const otherEdit = queueRow(page).getByRole("button", { name: "Edit", exact: true });
  assert.equal(await otherEdit.isDisabled(), true);
  await input.fill("Revised queued message");
  const switchDraft = action(page, "Switch draft");
  await switchDraft.click();
  assert.equal(await input.inputValue(), "Keep these notes for later");
  assert.equal(await thumbnail.getAttribute("src"), draftPhoto);
  await file.waitFor();
  await switchDraft.click();
  assert.equal(await input.inputValue(), "Revised queued message");
  await action(page, "Queue a message").click();
  const revised = queueRow(page).filter({ hasText: "Revised queued message" });
  await revised.waitFor();
  assert.equal(await revised.locator("img").getAttribute("src"), queuedPhoto);
  assert.equal(await input.inputValue(), "Keep these notes for later");
  assert.equal(await thumbnail.getAttribute("src"), draftPhoto);
  await file.waitFor();
  assert.equal(await switchDraft.count(), 0);
  await action(page, "Queue a message").click();
  const notes = queueRow(page).filter({ hasText: "Keep these notes for later" });
  await notes.waitFor();
  assert.equal(await notes.getByRole("button", { name: "Edit", exact: true }).count(), 0, "uploaded files can still go with their original message");
  await notes.getByRole("button", { name: "Send now", exact: true }).click();
  const delivered = page.locator(".row-user:not(.queued-row)").filter({ hasText: "Keep these notes for later" });
  await delivered.getByText("notes.txt", { exact: true }).waitFor();
  assert.equal(await delivered.locator(".bubble-photos img").getAttribute("src"), draftPhoto);
}

async function delayedEdit(page) {
  const input = box(page);
  await input.waitFor();
  await page.evaluate(() => {
    window.__afarFeed.session("s-notes", { state: "working" });
    window.__afarWire.apply({ v: 1, type: "session.update", session: { sessionId: "s-notes", title: "Release notes", status: "working" } });
  });
  const receipt = (id, reason) => page.evaluate(({ id, reason }) => {
    window.__afarWire.apply({ v: 1, type: "prompt.queued", sessionId: "s-notes", promptId: id, position: 0, reason });
  }, { id, reason });
  const enqueue = async text => {
    await send(page, text);
    const row = queueRow(page).filter({ hasText: text });
    const id = await row.getAttribute("data-prompt-id");
    await receipt(id, "held");
    return { id, edit: row.getByRole("button", { name: "Edit", exact: true }) };
  };
  const first = await enqueue("Taken by the computer");
  const second = await enqueue("Take this back");
  await input.fill("Unsent");
  await first.edit.click();
  assert.equal(await second.edit.isDisabled(), true);
  await input.fill("Still typing");
  await receipt(first.id, "step");
  assert.equal(await input.inputValue(), "Still typing");
  await second.edit.click();
  await input.fill("Finished while waiting");
  await receipt(second.id, "cancelled");
  assert.equal(await input.inputValue(), "Take this back");
  await action(page, "Queue a message").click();
  assert.equal(await input.inputValue(), "Finished while waiting");

  const third = await enqueue("Previous session only");
  await third.edit.click();
  await page.locator(".side-row", { hasText: "Fix checkout rounding" }).click();
  await page.waitForURL(url => url.pathname === "/s/s-checkout");
  await input.fill("New session draft");
  await receipt(third.id, "cancelled");
  assert.equal(await input.inputValue(), "New session draft");
  assert.equal(await action(page, "Switch draft").count(), 0);
}

async function geometry(page) {
  return page.evaluate(() => {
    const list = document.querySelector(".thread-list");
    const queue = document.querySelector(".queued-list");
    const composer = document.querySelector(".composer-wrap").getBoundingClientRect();
    return {
      top: list.scrollTop, max: list.scrollHeight - list.clientHeight, inside: list.contains(queue),
      queueTop: queue?.getBoundingClientRect().top, composerTop: composer.top, composerHeight: composer.height,
      overflow: document.documentElement.scrollWidth - innerWidth,
    };
  });
}

async function scrollAndEdit(page) {
  await box(page).waitFor();
  await page.evaluate(() => window.__afarFeed.session("s-notes", { state: "working" }));
  const before = await geometry(page);
  const long = "Một tin nhắn rất dài gửi lúc Claude đang chạy để thử xem tin đang chờ có chiếm hết khung chat hay không. ".repeat(4);
  for (let i = 1; i <= 4; i++) await send(page, i + ". " + long);
  const rows = queueRow(page);
  assert.equal(await rows.count(), 4);
  assert.equal(await rows.getByRole("button", { name: "Send now", exact: true }).count(), 4);
  const list = page.locator(".thread-list");
  await list.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await page.waitForFunction(() => {
    const el = document.querySelector(".thread-list");
    return el.scrollHeight - el.clientHeight - el.scrollTop < 2;
  });
  const bottom = await geometry(page);
  assert.ok(bottom.inside && bottom.max > 400);
  assert.ok(Math.abs(before.composerHeight - bottom.composerHeight) < 2);
  assert.ok(bottom.overflow <= 0);
  await list.evaluate(el => el.scrollBy(0, -350));
  await page.waitForFunction(top => document.querySelector(".thread-list").scrollTop < top - 250, bottom.top);
  const scrolled = await geometry(page);
  const distance = bottom.top - scrolled.top;
  assert.ok(Math.abs(scrolled.queueTop - bottom.queueTop - distance) < 2, "queued bubbles move with the thread");
  assert.ok(Math.abs(scrolled.composerTop - bottom.composerTop) < 2, "composer stays in place");

  const edited = rows.filter({ hasText: "2. Một tin nhắn" });
  await edited.getByRole("button", { name: "Edit", exact: true }).click();
  assert.equal(await box(page).inputValue(), "2. " + long.trim());
  assert.equal(await edited.count(), 0);
  await send(page, "Use the revised message");
  const revised = rows.filter({ hasText: "Use the revised message" });
  await revised.getByRole("button", { name: "Remove", exact: true }).click();
  assert.equal(await revised.count(), 0);
  await action(page, "Undo").click();
  assert.equal(await revised.count(), 1);
  await revised.getByRole("button", { name: "Send now", exact: true }).click();
  assert.equal(await revised.count(), 0);
  assert.equal(await sent(page).filter({ hasText: "Use the revised message" }).count(), 1);
  assert.equal(await rows.count(), 3);
  await action(page, "Stop current turn").click();
  await action(page, "Stop current turn").waitFor({ state: "detached" });
  await send(page, "A fresh turn after Stop", "Send");
  assert.equal(await sent(page).filter({ hasText: "A fresh turn after Stop" }).count(), 1);
  assert.equal(await rows.count(), 3, "new prompt after Stop starts immediately");
}

// The scripted computer starts its next step and echoes the prompt it consumed. The live
// client's queue and thread reconcile that message without a click on Send now.
async function nextStep(page) {
  await box(page).waitFor();
  await page.evaluate(() => {
    window.__afarFeed.session("s-notes", { state: "working" });
    window.__afarWire.apply({ v: 1, type: "session.update", session: { sessionId: "s-notes", title: "Release notes", status: "working" } });
  });
  const text = "Check the next step too";
  await send(page, text);
  const row = queueRow(page).getByText(text, { exact: true });
  await row.waitFor();
  assert.equal(await sent(page).count(), 0);
  await page.evaluate(text => {
    const apply = m => window.__afarWire.apply({ v: 1, sessionId: "s-notes", ...m });
    apply({ type: "step.update", stepId: "step-one", tool: "Read", text: "Read notes", status: "done" });
    apply({ type: "turn.start", turnId: "next-input", text, from: "phone" });
    apply({ type: "turn.delta", rowId: "next-reply", text: "Checking the next step." });
  }, text);
  await row.waitFor({ state: "detached" });
  assert.deepEqual(await sent(page).allTextContents(), [text]);
  await page.getByText("Checking the next step.", { exact: true }).waitFor();
}

export async function run({ browser, origin }) {
  for (const options of [phone, desktop]) {
    await withPage(browser, origin, options, "/s/s-notes?demo&feed", draftWhileEditing);
    await withPage(browser, origin, options, "/s/s-notes?demo&feed&rows=60", scrollAndEdit);
    await withPage(browser, origin, options, "/s/s-notes?demo&feed&wire", nextStep);
  }
  await withPage(browser, origin, desktop, "/s/s-notes?demo&feed&wire", delayedEdit);
  await withPage(browser, origin, phone, "/s/s-cents?demo&scene=leave-on-time", async page => {
    const prompt = "Include the receipt in the check";
    await send(page, prompt);
    await queueRow(page).getByText(prompt, { exact: true }).waitFor();
    // The cue only starts the next tool. It has no reference to the prompt the person typed.
    await page.evaluate(() => window.__afarDemo.step("tests"));
    await queueRow(page).waitFor({ state: "detached" });
    assert.equal(await sent(page).filter({ hasText: prompt }).count(), 1);
    await page.locator(".thread-list .step.running", { hasText: "npm test" }).waitFor();
    assert.equal(await action(page, "Stop current turn").count(), 1, "the same turn continues after taking the message");
  });
  await withPage(browser, origin, desktop, undefined, async page => {
    await startLanding(page, origin);
    const prompts = ["Check the page title", "Check the subtitle too"];
    for (const text of prompts) await send(page, text);
    assert.deepEqual(await queueRow(page).locator(".bubble").allTextContents(), prompts);
    await page.clock.runFor(5000);
    await action(page, "Stop current turn").waitFor({ state: "detached" });
    assert.equal(await queueRow(page).count(), 0, "when the scripted edit finishes, waiting prompts enter without Send now");
    assert.deepEqual((await sent(page).allTextContents()).slice(-2), prompts);
  });
}
