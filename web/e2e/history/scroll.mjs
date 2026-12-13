import assert from "node:assert/strict";

import { cases, desktop, framesDuring, leave, listRow, phone, pinned, session, shownFrames, withPage } from "./fixtures.mjs";

async function scrollMiddle(page) {
  await page.locator(".thread-list").evaluate(list => { list.scrollTop = list.scrollHeight / 2; });
  await page.locator(".new-pill").waitFor();
  // Virtual pages above the current one fill after the first paint.
  await page.waitForTimeout(400);
}

async function append(page, prefix, count) {
  return page.evaluate(([prefix, count]) => {
    for (let i = 1; i <= count; i++) {
      window.__afarFeed.add("s-notes", { kind: "claude", id: prefix + i, markdown: prefix + i, at: Date.now() });
    }
  }, [prefix, count]);
}

function churn([anchor, kind]) {
  const feed = window.__afarFeed;
  const id = "s-notes";
  const list = document.querySelector(".thread-list");
  const ends = [];
  const offsets = [];
  const measure = () => {
    ends.push(list.scrollHeight - list.scrollTop - list.clientHeight);
    if (anchor) {
      const row = document.querySelector('[data-row="' + anchor + '"]');
      offsets.push(row ? row.getBoundingClientRect().top - list.getBoundingClientRect().top : null);
    }
  };
  const steps = [];
  if (kind === "stream") {
    const rowId = anchor ? "stream-above-reader" : "stream-at-end";
    let reply = "";
    steps.push(() => feed.add(id, { kind: "claude", id: rowId, markdown: "", at: Date.now() }));
    for (let i = 0; i < 30; i++) steps.push(() => {
      reply += "Word " + i + " of a reply that keeps growing line by line. " + (i % 6 === 5 ? "\n\n" : "");
      feed.patch(id, rowId, { markdown: reply });
    });
  } else if (kind === "above") {
    const index = Math.floor(feed.ids(id).length / 3);
    steps.push(() => feed.add(id, { kind: "claude", id: "extra-1", markdown: "Inserted above.\n\nSecond paragraph.", at: Date.now() }, index));
    steps.push(() => feed.add(id, { kind: "claude", id: "extra-2", markdown: "Another row above the reader.", at: Date.now() }, index));
    steps.push(() => feed.patch(id, "extra-1", { markdown: "Longer paragraph. ".repeat(80) }));
    steps.push(() => feed.patch(id, "extra-2", { markdown: "Short." }));
  } else {
    steps.push(() => feed.queue(id, "Update the changelog date."));
    steps.push(() => feed.queue(id, "Tag the release."));
  }
  return new Promise(resolve => {
    const tick = () => {
      measure();
      const step = steps.shift();
      if (!step) return resolve({ ends, offsets });
      step();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

async function newestVisible(page, marker) {
  const last = page.getByText(marker, { exact: true });
  assert.ok(await last.evaluate(el => {
    const box = el.getBoundingClientRect();
    const list = el.closest(".thread-list").getBoundingClientRect();
    return box.bottom <= list.bottom + 1 && box.bottom > list.top;
  }), "latest arrival is in the viewport");
  assert.equal(await page.locator(".new-pill").count(), 0);
}

async function scroll(page, origin, mobile) {
  await page.goto(origin + "/s/" + session + "?demo&feed&rows=600");
  await page.locator(".thread-page > *").first().waitFor();
  pinned(shownFrames(await framesDuring(page, () => page.waitForTimeout(1000))), 4);
  const stream = await page.evaluate(churn, [null, "stream"]);
  assert.ok(Math.max(...stream.ends) < 4, "the newest row stays pinned throughout streaming");

  await scrollMiddle(page);
  await leave(page, mobile);
  await append(page, "While away ", 3);
  const reopen = () => framesDuring(page, async () => {
    await listRow(page, mobile).click();
    await page.waitForTimeout(1000);
  });
  pinned(shownFrames(await reopen()), 4);
  await newestVisible(page, "While away 3");
  await scrollMiddle(page);
  const pill = page.locator(".new-pill");
  assert.equal((await pill.innerText()).trim(), "Jump to latest");
  await append(page, "While reading ", 3);
  await page.getByRole("button", { name: "3 new" }).waitFor();
  const anchor = await page.locator(".thread-list").evaluate(list => {
    const box = list.getBoundingClientRect();
    return [...list.querySelectorAll(".thread-row")].find(row => {
      const rect = row.getBoundingClientRect();
      return row.querySelector(".bubble") && rect.top >= box.top && rect.bottom <= box.bottom;
    })?.dataset.row;
  });
  assert.ok(anchor, "a fully visible message identifies the reader's position");
  for (const kind of ["stream", "above", "queue"]) {
    const result = await page.evaluate(churn, [anchor, kind]);
    assert.ok(result.offsets.every(offset => offset !== null), "reader keeps the anchor row");
    const spread = Math.max(...result.offsets) - Math.min(...result.offsets);
    assert.ok(spread <= 4, kind + " moved row " + anchor + " by " + spread + "px");
  }
  await pill.click();
  await pill.waitFor({ state: "hidden" });
  assert.ok(await page.locator(".thread-list").evaluate(list => list.scrollHeight - list.scrollTop - list.clientHeight < 4));
  await leave(page, mobile);
  await append(page, "While at end ", 2);
  pinned(shownFrames(await reopen()), 4);
  await newestVisible(page, "While at end 2");
  if (!mobile) {
    const list = page.locator(".thread-list");
    await list.focus();
    await page.keyboard.press("PageUp");
    await pill.waitFor();
    assert.ok(await list.evaluate(el => el === document.activeElement), "Page Up moves the thread and keeps keyboard focus");
  }
}

async function cold(page, origin, mobile) {
  await page.goto(origin + "/?demo&feed&rows=3000&slow=2500&cached");
  const row = listRow(page, mobile);
  await row.waitFor();
  const frames = shownFrames(await framesDuring(page, async () => {
    const start = Date.now();
    await row.click();
    // The Changes card keeps its row ID as the omitted files arrive. Its count
    // and label change between the cached tail and the computer's full tail.
    await page.waitForFunction(() => new Set(window.__historyFrames.filter(f => !f.blank).map(f => f.tailText)).size >= 2);
    await page.waitForTimeout(Math.max(1500, 6000 - (Date.now() - start)));
  }));
  pinned(frames, 4, "cached thread and arriving first page");
  assert.ok(frames.every(f => f.last === f.lastVisible && f.lastBottom <= 1), "the newest row stays visible through the slow first page");
  assert.equal(await page.locator(".new-pill").count(), 0);
  await page.locator(".thread-list").evaluate(list => { list.scrollTop = list.scrollHeight * 0.3; });
  await page.getByRole("button", { name: "Jump to latest" }).waitFor();
  await leave(page, mobile);
  const reopened = shownFrames(await framesDuring(page, async () => {
    await row.click();
    await page.waitForTimeout(1200);
  }));
  pinned(reopened, 4, "reopening after reading history");
}

export async function run({ browser, origin }) {
  const entries = [];
  for (const mobile of [true, false]) {
    const options = mobile ? phone : desktop;
    const label = mobile ? "phone" : "desktop";
    entries.push([label, () => withPage(browser, { ...options, colorScheme: "light" }, p => scroll(p, origin, mobile))]);
    const viewport = mobile ? phone.viewport : { width: 1920, height: 1032 };
    entries.push([label + " cold", () => withPage(browser, { ...options, viewport, colorScheme: "dark" }, p => cold(p, origin, mobile))]);
  }
  await cases(entries);
}
