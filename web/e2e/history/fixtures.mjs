import assert from "node:assert/strict";

export const session = "s-notes";
export const title = "Release notes 0.4";
export const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
export const desktop = { viewport: { width: 1440, height: 900 } };

export function listRow(page, mobile) {
  return page.locator(mobile ? ".hrow" : ".side-row", { hasText: title }).first();
}

export async function leave(page, mobile) {
  if (mobile) await page.getByRole("button", { name: "Back", exact: true }).first().click();
  else await page.locator(".side-row", { hasText: "Fix checkout rounding" }).click();
  await page.waitForFunction(() => document.querySelector(".thread-title b")?.textContent !== "Release notes 0.4");
}

export async function pageBack(page, mobileWebKit, delta) {
  // Playwright cannot send wheel events to mobile WebKit. Home is a native
  // keyboard action on its focusable thread and also reaches the paging sentinel.
  if (mobileWebKit) {
    await page.locator(".thread-list").focus();
    await page.keyboard.press("Home");
  } else {
    await page.mouse.wheel(0, -delta);
  }
}

export async function withPage(browser, options, test) {
  const context = await browser.newContext({ serviceWorkers: "block", locale: "en-US", ...options });
  // An unresponsive renderer cannot finish an in-page animation-frame probe.
  // Bound each scenario separately so the other histories still get exercised.
  const deadline = setTimeout(() => {
    void context.close({ reason: "History scenario exceeded 120 seconds" }).catch(() => {});
  }, 120_000);
  try {
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await test(page);
    assert.deepEqual(errors, [], "uncaught page errors");
  } finally {
    clearTimeout(deadline);
    await context.close();
  }
}

// Check every viewport even when an independent case fails.
export async function cases(entries) {
  const failures = [];
  for (const [name, test] of entries) {
    try {
      await test();
    } catch (error) {
      failures.push(`${name}: ${error.message}`);
    }
  }
  if (failures.length) assert.fail(failures.join("\n"));
}

// In-page observer. A task queued by rAF samples after layout/ResizeObserver. If another
// task mutated the DOM first, those changes haven't painted yet and aren't a visible frame.
export function watch(thought) {
  let dirty = false;
  const frames = [];
  const observer = new MutationObserver(() => { dirty = true; });
  observer.observe(document.body, { childList: true, characterData: true, subtree: true });
  const channel = new MessageChannel();
  let raf;
  const tick = () => {
    dirty = false;
    channel.port2.postMessage(null);
  };
  channel.port1.onmessage = () => {
    const list = document.querySelector(".thread-list");
    if (!dirty && list && document.querySelector(".thread-title b")?.textContent === "Release notes 0.4") {
      const viewport = list.getBoundingClientRect();
      const rows = [...list.querySelectorAll(".thread-page > .thread-row")];
      const visible = rows.filter(row => {
        const rect = row.getBoundingClientRect();
        return rect.height > 0 && rect.bottom > viewport.top + 1 && rect.top < viewport.bottom - 1;
      });
      const last = rows.at(-1);
      frames.push({
        end: list.scrollHeight - list.clientHeight - list.scrollTop,
        blank: !visible.length || getComputedStyle(list.firstElementChild).visibility === "hidden",
        last: last?.dataset.row,
        tailText: last?.textContent?.slice(0, 80),
        lastVisible: visible.at(-1)?.dataset.row,
        lastBottom: last && last.getBoundingClientRect().bottom - viewport.bottom,
        tops: Object.fromEntries(visible.slice(0, 6).map(row => [row.dataset.row, row.getBoundingClientRect().top - viewport.top])),
        pill: !!document.querySelector(".new-pill"),
        ...(thought && { thoughts: [...list.querySelectorAll(".think-text")].filter(el => el.textContent === thought).length }),
      });
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  window.__historyFrames = frames;
  window.__stopHistoryFrames = () => {
    cancelAnimationFrame(raf);
    channel.port1.close();
    channel.port2.close();
    observer.disconnect();
    return frames;
  };
}

export async function framesDuring(page, action, thought, label = "thread", observeMs = 0) {
  let phase = "install frame observer";
  try {
    await page.evaluate(watch, thought);
    const start = Date.now();
    phase = "apply the scenario";
    await action();
    // Measure two actual subsequent paints. Fixed-interval polling lets the
    // driver time out even if the page stops producing animation frames.
    phase = "wait for two final painted frames";
    const count = await page.evaluate(() => window.__historyFrames.length);
    await page.waitForFunction(before => {
      const frames = window.__historyFrames;
      return frames.length >= before + 2 && frames.filter(frame => !frame.blank).length >= 2;
    }, count, { polling: 50, timeout: 15_000 });
    // Keep recording for the full observation period. The state change has
    // already painted twice, so an idle page needn't produce two more frames
    // just because the driver's observation timer expired.
    if (observeMs) {
      phase = "observe the settled thread";
      await page.waitForTimeout(Math.max(0, observeMs - (Date.now() - start)));
    }
    phase = "collect painted frames";
    return await page.evaluate(() => window.__stopHistoryFrames());
  } catch (error) {
    // Preserve the failing operation if the watchdog has already closed the page.
    if (!page.isClosed()) await page.evaluate(() => window.__stopHistoryFrames?.()).catch(() => {});
    throw new Error(`${label}, ${phase}: ${error.message}`, { cause: error });
  }
}

export function shownFrames(frames) {
  const first = frames.findIndex(frame => !frame.blank);
  assert.ok(first >= 0, "the thread painted at least one visible row");
  const shown = frames.slice(first);
  assert.ok(shown.length >= 2, "sampled more than one painted frame");
  assert.equal(shown.filter(frame => frame.blank).length, 0, "blank frames after rows first appeared");
  return shown;
}

export function pinned(frames, tolerance, phase = "thread") {
  const worst = Math.max(...frames.map(frame => Math.abs(frame.end)));
  assert.ok(worst < tolerance, `${phase} stays pinned (worst distance ${worst}px)`);
}

export function anchored(frames, tolerance, phase) {
  const origin = frames[0].tops;
  for (const frame of frames.slice(1)) {
    const shared = Object.keys(origin).find(id => id in frame.tops);
    assert.ok(shared, `${phase}: the reader's rows disappeared: ${Object.keys(origin)} -> ${Object.keys(frame.tops)}`);
    const offset = Math.abs(frame.tops[shared] - origin[shared]);
    assert.ok(offset <= tolerance, `${phase}: row ${shared} moved ${offset}px from its initial position`);
  }
}
