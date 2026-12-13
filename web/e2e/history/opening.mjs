import assert from "node:assert/strict";

import { anchored, cases, desktop, framesDuring, listRow, pageBack, phone, pinned, session, shownFrames, withPage } from "./fixtures.mjs";
import { installComputer, transcript, turns } from "./wire.mjs";

async function deliver(page, last, perTask = 5) {
  try {
    await page.evaluate(([depth, batch]) => window.__historyComputer.deliver(depth, batch), [last, perTask]);
  } catch (error) {
    throw new Error(`Deliver ${last} wire messages (${perTask} per task): ${error.message}`, { cause: error });
  }
}

async function firstPaints(page) {
  await page.waitForFunction(() => window.__historyFrames.filter(frame => !frame.blank).length >= 2,
    null, { polling: 50, timeout: 15_000 });
}

async function archivePage(page, mobileWebKit) {
  const asks = () => page.evaluate(() => window.__afarWire.asks.slice());
  assert.deepEqual(await asks(), [], "a pinned thread has not requested older history");
  // This prompt is in the 150-row page but outside the first 50.
  const olderPrompt = page.getByText("Kiểm tra báo cáo số 140", { exact: true });
  assert.equal(await olderPrompt.count(), 0);
  const list = page.locator(".thread-list");
  await list.hover();
  for (let i = 0; i < 60 && !(await asks()).length; i++) {
    await pageBack(page, mobileWebKit, 2500);
    await page.waitForTimeout(30);
  }
  assert.deepEqual(await asks(), [{ sessionId: session, last: 150 }], "paging up asks the computer for the next depth");
  // Keep the reply pending until wheel movement has stopped. Start recording before
  // delivering it, so the assertion spans the actual swap, even on a slow machine.
  await page.evaluate(() => { window.__readerPosition = undefined; });
  await page.waitForFunction(() => {
    const top = document.querySelector(".thread-list").scrollTop;
    const now = performance.now();
    const previous = window.__readerPosition;
    if (!previous || previous.top !== top) window.__readerPosition = { top, at: now };
    return now - window.__readerPosition.at >= 350;
  }, null, { timeout: 15_000 });
  const frames = shownFrames(await framesDuring(page, async () => {
    await firstPaints(page);
    await deliver(page, 150);
  }, undefined, "older history reply", 3500));
  anchored(frames, 1, "older page arriving after scrolling stopped");
  for (let i = 0; i < 60 && !(await olderPrompt.count()); i++) {
    await pageBack(page, mobileWebKit, 2500);
    await page.waitForTimeout(30);
  }
  assert.equal(await olderPrompt.count(), 1, "the requested page contributed a previously unavailable turn");
}

function stream(index) {
  const { send } = window.__historyComputer;
  return (async () => {
    for (let i = 0; i < 70; i++) {
      const id = `stream-${index}-${Math.floor(i / 25)}`;
      if (i % 25 === 24) send({ type: "step.update", stepId: id + "-step", status: "done", tool: "Read", text: "Read totals" });
      else send({ type: "turn.delta", rowId: id, text: i % 7 === 6 ? "\n\n```ts\nconst count = rows.length;\n```\n\n" : ` một đoạn của câu trả lời ${i},` });
      await new Promise(resolve => setTimeout(resolve, 40));
    }
  })();
}

async function streaming(page) {
  await page.evaluate(() => {
    window.__historyComputer.state("working");
    window.__historyComputer.send({ type: "turn.start", turnId: "live", text: "Kiểm tra lượt tiếp theo", from: "phone" });
  });
  const following = shownFrames(await framesDuring(page, async () => {
    await firstPaints(page);
    await page.evaluate(stream, 1);
  }, undefined, "streaming at the end"));
  await page.locator(".thread-list").evaluate(list => {
    list.dispatchEvent(new WheelEvent("wheel"));
    list.scrollTop -= 1500;
  });
  await page.locator(".new-pill").waitFor();
  await page.waitForTimeout(600);
  const reading = shownFrames(await framesDuring(page, () => page.evaluate(stream, 2), undefined, "streaming while reading"));
  await cases([
    ["streaming at end", () => pinned(following, 2.01, "streaming at the end")],
    ["streaming while reading", () => {
      anchored(reading, 1, "streaming while reading history");
      assert.ok(reading.at(-1).pill, "a reader above the tail can jump to the streaming reply");
    }],
  ]);
}

async function open(page, origin, mobile, live, cached, engine) {
  await page.goto(origin + "/?demo&wire&feed");
  const row = listRow(page, mobile);
  await row.waitFor();
  await page.evaluate(installComputer, { rows: transcript, sessionId: session, live });
  if (cached) await deliver(page, 50, 1000);
  const frames = shownFrames(await framesDuring(page, async () => {
    await row.click();
    await page.locator(".thread-list").waitFor();
    await page.waitForTimeout(250);
    await deliver(page, 50);
    await page.locator(`[data-row="r${turns - 1}"]`).waitFor();
  }, undefined, "opening history", 6000));
  await cases([
    ["opening", () => {
      const newest = frames.at(-1).last;
      assert.ok(newest && frames.every(frame => frame.lastVisible === newest), "the newest row ends every visible frame");
      anchored(frames, 1, "opening the thread");
    }],
    [live ? "live" : "earlier", () => live ? streaming(page) : archivePage(page, mobile && engine === "webkit")],
  ]);
}

export async function run({ browser, origin, engine }) {
  const entries = [];
  for (const mobile of [true, false]) {
    for (const live of [false, true]) {
      for (const cached of [false, true]) {
        const name = [mobile ? "phone" : "desktop", live ? "live" : "closed", cached ? "cached" : "uncached"].join(" ");
        const options = { ...(mobile ? phone : desktop), colorScheme: cached ? "dark" : "light" };
        entries.push([name, () => {
          console.log(`  ${engine} history: ${name}`);
          return withPage(browser, options, p => open(p, origin, mobile, live, cached, engine));
        }]);
      }
    }
  }
  await cases(entries);
}
