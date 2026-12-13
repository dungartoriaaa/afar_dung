import assert from "node:assert/strict";
import { restartableHost } from "./fixtures/fault-host.mjs";

const viewport = { width: 1920, height: 1032 };

async function hoverSample(page) {
  const rows = page.locator(".side-row");
  await page.evaluate(() => {
    window.__rows = [...document.querySelectorAll(".side-row")];
    window.__durations = [];
    if (PerformanceObserver.supportedEntryTypes.includes("longtask")) {
      window.__observer = new PerformanceObserver(list => window.__durations.push(...list.getEntries().map(e => e.duration)));
      window.__observer.observe({ type: "longtask" });
    }
  });
  for (let i = 0; i < 30; i++) await rows.nth(i).hover();
  const sample = await page.evaluate(() => {
    if (window.__observer) {
      window.__durations.push(...window.__observer.takeRecords().map(e => e.duration));
      window.__observer.disconnect();
    }
    return { replaced: window.__rows.filter(el => !el.isConnected).length, worst: window.__observer ? Math.max(0, ...window.__durations) : null };
  });
  assert.equal(sample.replaced, 0, "hover and 100 ms updates preserve every sidebar row");
  return sample.worst;
}

export async function run({ browser, origin, engine }) {
  const ctx = await browser.newContext({ viewport, locale: "en" });
  try {
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(origin + "/?demo&feed");
    await page.getByRole("button", { name: "Show older sessions" }).click();
    await page.waitForFunction(() => document.querySelectorAll(".side-row").length >= 30);
    await page.evaluate(() => {
      window.__ids = ["s-checkout", "s-pricing", "s-landing", "s-notes", "s-photos"];
      let i = 0;
      window.__churn = setInterval(() => window.__afarFeed.session(window.__ids[i++ % 5], { activity: `Step ${i}` }), 100);
    });
    // A scheduler stall in one pass is tolerable; repeated stalls during the same 30-row interaction fail.
    const worst = [];
    for (let pass = 0; pass < 3; pass++) {
      const duration = await hoverSample(page);
      if (duration !== null) worst.push(duration);
    }
    await page.evaluate(() => clearInterval(window.__churn));
    // The Long Tasks API is Chromium-only. WebKit still verifies all 90 hovers and DOM identities.
    if (engine === "chromium") assert.equal(worst.length, 3);
    if (worst.length) assert.ok(worst.sort((a, b) => a - b)[1] <= 50, `50 ms hover budget, three worst durations: ${worst.join(", ")}`);
    // Clicks while the updates go on: each opens its session.
    await page.evaluate(() => { let n = 0; window.__churn = setInterval(() => window.__afarFeed.session(window.__ids[n++ % 5], { activity: `Step ${n}` }), 100); });
    await page.evaluate(() => document.querySelector(".side-list").scrollTo(0, 0));
    const targets = ["s-notes", "c-cache", "s-pricing", "c-dark", "s-photos", "c-orders"];
    for (const id of targets) {
      const row = page.locator(`.side-row[href*='${id}']`);
      await row.scrollIntoViewIfNeeded();
      await row.click();
      await page.waitForFunction(id => location.pathname === `/s/${id}` && document.querySelector(".thread-title b"), id, { timeout: 3000 })
        .catch(error => { throw new Error(`clicking ${id} left the page at ${new URL(page.url()).pathname}`, { cause: error }); });
    }
    await page.evaluate(() => clearInterval(window.__churn));

    // 2. Unread: a session that changed shows the dot; opened and left, the dot is gone.
    await page.click(".side-row[href*='s-notes']");
    // Pointer or keyboard focus on a row intentionally trades its status dot for the actions button.
    await page.mouse.move(viewport.width - 10, 10);
    await page.evaluate(() => window.__afarFeed.session("s-photos", { state: "idle", activity: "Done", lastReply: "Renamed 40 photos." }));
    await page.locator(".side-row[href*='s-photos'] .side-unread").waitFor();
    const dotBefore = await page.locator(".side-row[href*='s-photos'] .side-unread").count();
    await page.click(".side-row[href*='s-photos']");
    await page.waitForTimeout(400);
    await page.click(".side-row[href*='s-notes']");
    await page.waitForTimeout(400);
    const dotAfter = await page.locator(".side-row[href*='s-photos'] .side-unread").count();
    assert.ok(dotBefore === 1 && dotAfter === 0, `unread: the dot shows after a change (${dotBefore}) and clears once opened and left (${dotAfter})`);

    // 3. Pickers: under the session's composer, and on the new-session screen.
    const threadPickers = await page.locator(".thread .status-line button[aria-haspopup=menu]").count();
    await page.locator(".thread .status-line button[aria-haspopup=menu]").first().click();
    await page.getByRole("menuitemradio", { name: /Sonnet 5.5/ }).click();
    await page.waitForTimeout(300);
    const model = await page.locator(".thread .status-line button[aria-haspopup=menu]").first().textContent();
    assert.ok(threadPickers >= 2 && /Sonnet/.test(model ?? ""), `pickers: the session's composer offers ${threadPickers} pickers, and picking a model shows it (${model?.trim()})`);
    await page.click(".side-new");
    await page.waitForSelector(".desk-start");
    await page.waitForFunction(() => document.querySelectorAll(".desk-start .status-line button[aria-haspopup=menu]:not([disabled])").length >= 2, null, { timeout: 4000 }).catch(() => {});
    const startPickers = await page.locator(".desk-start .status-line button[aria-haspopup=menu]").allTextContents();
    // Effort sits in the model menu now, as in Claude Desktop: two buttons, the model one naming the effort.
    assert.ok(startPickers.length === 2 && /High/.test(startPickers[0] ?? ""), `pickers: the new-session screen offers model with effort, and mode (${startPickers.map(s => s.trim()).join(", ")})`);

    // 4. The account menu: computers, usage, Add a device with its instructions, as a dialog.
    await page.click(".side-account");
    const menu = page.locator(".account-menu");
    const menuText = await menu.textContent();
    assert.ok(/DEV-LAPTOP/.test(menuText ?? "") && /Add a device/.test(menuText ?? "") && /Usage/.test(menuText ?? ""), "account menu: computers, usage and Add a device");
    await page.getByRole("menuitem", { name: "Add a device" }).click();
    const dialog = page.getByRole("dialog", { name: "Add a device" });
    const dialogText = await dialog.textContent();
    assert.ok(/\/afar pair link/.test(dialogText ?? "") && /afar-server\.sh pair-link/.test(dialogText ?? ""), "add a device: says /afar, /afar pair link and afar-server.sh pair-link");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    assert.ok(await dialog.count() === 0, "add a device: Escape closes it");
    await page.click(".side-account");
    await page.waitForTimeout(200);
    await page.keyboard.press("Escape");

    // 5. Drop two files of different types on the thread, then send them.
    await page.click(".side-row[href*='s-notes']");
    await page.waitForSelector(".thread .composer textarea");
    const dropped = await page.evaluateHandle(() => {
      const dt = new DataTransfer();
      const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="), c => c.charCodeAt(0));
      dt.items.add(new File([png], "dot.png", { type: "image/png" }));
      dt.items.add(new File(["name,qty\nwidget,3\n"], "stock.csv", { type: "text/csv" }));
      return dt;
    });
    const thread = page.locator(".screen.thread");
    await thread.dispatchEvent("dragover", { dataTransfer: dropped });
    const overlay = await page.locator(".drop-hint").count();
    await thread.dispatchEvent("drop", { dataTransfer: dropped });
    await page.waitForSelector(".photo-thumb:not(.skel)", { timeout: 4000 }).catch(() => {});
    const chips = { photos: await page.locator(".photo-tray .photo-thumb:not(.skel)").count(), files: await page.locator(".file-tray li").count() };
    assert.ok(overlay === 1 && chips.photos === 1 && chips.files === 1, `drop: the overlay shows, and a picture and a CSV join the composer as chips (${JSON.stringify(chips)})`);
    await page.locator(".thread .composer textarea").fill("Here are the files");
    await page.keyboard.press("Enter");
    await page.locator(".row-user").filter({ hasText: "Here are the files" }).waitFor({ timeout: 5000 });
    const sent = await page.locator(".row-user").last().evaluate(el => ({ text: el.textContent, photos: el.querySelectorAll(".bubble-photos img, .bubble-photos li").length, files: el.querySelectorAll(".file-chip").length }));
    assert.ok(/Here are the files/.test(sent.text ?? "") && sent.photos >= 1 && sent.files >= 1, `drop: both are sent with the message (${JSON.stringify({ photos: sent.photos, files: sent.files })})`);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }

  // Sample the same slow load three times. Every sampled view needs rows or a loading
  // skeleton; the median time to rows keeps a single scheduler stall out of the budget.
  const network = await restartableHost(origin, 120);
  const arrivals = [];
  try {
    for (let pass = 0; pass < 3; pass++) {
      const ctx = await browser.newContext({ viewport });
      try {
        const page = await ctx.newPage();
        if (engine === "chromium") {
          const cdp = await ctx.newCDPSession(page);
          await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
        }
        const query = "?demo&rows=3000&slow=3000";
        await page.addInitScript(() => {
          const trace = { blank: 0, loading: "", rowsAt: null, frames: 0 };
          window.__historyPaints = trace;
          const tick = now => {
            const list = document.querySelector(".thread-list");
            if (list) {
              trace.frames++;
              trace.loading ||= list.querySelector(".thread-loading")?.textContent ?? "";
              if (list.querySelector(".thread-page > *")) trace.rowsAt ??= now;
              else if (!list.querySelector(".thread-skel")) trace.blank++;
            }
            if (trace.rowsAt === null || now - trace.rowsAt < 1500) requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        });
        let startedAt = 0;
        if (engine === "chromium") {
          // Original cold navigation, including asset transfer and 4x CPU throttling.
          await page.goto(network.origin + "/s/s-notes" + query, { waitUntil: "commit" });
        } else {
          // WebKit has no CPU throttling API. Measure a reader opening the same delayed thread from the sidebar.
          await page.goto(network.origin + "/" + query);
          const session = page.locator(".side-row[href*='s-notes']");
          await session.waitFor();
          startedAt = await page.evaluate(() => performance.now());
          await session.click();
        }
        await page.waitForFunction(() => {
          const firstRows = window.__historyPaints?.rowsAt;
          return firstRows != null && performance.now() - firstRows >= 1500;
        }, null, { timeout: 20_000 });
        const trace = await page.evaluate(() => window.__historyPaints);
        assert.ok(trace.frames > 0 && !trace.blank, `the slow first page never paints blank: ${JSON.stringify(trace)}`);
        assert.ok(trace.loading, `the skeleton explains the wait: ${JSON.stringify(trace)}`);
        arrivals.push(Math.round(trace.rowsAt - startedAt));
      } finally {
        await ctx.close();
      }
    }
  } finally {
    await network.close();
  }
  assert.ok(arrivals.sort((a, b) => a - b)[1] < 5500, `slow first page times (ms): ${arrivals.join(", ")}`);
}
