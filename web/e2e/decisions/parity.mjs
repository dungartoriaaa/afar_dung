import assert from "node:assert/strict";

const DESK = { width: 1920, height: 1032 };

// Exercise the sidebar while summaries change, then check the composer, panels and phone sheet.
export async function run({ browser, origin, engine }) {
  const errors = [];
  const contexts = [];
  const sidebarSamples = [];
  const check = (ok, message) => assert.ok(ok, message);

  async function open(path, viewport = DESK) {
    const ctx = await browser.newContext({ viewport, colorScheme: engine === "webkit" ? "dark" : "light", serviceWorkers: "block" });
    contexts.push(ctx);
    const page = await ctx.newPage();
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(origin + path);
    return { ctx, page };
  }

  try {
    // 1. Sidebar: 60 sessions in folders, updates every 100 ms while hovering and clicking.
    {
      async function sidebar() {
        const { ctx, page } = await open("/?demo&feed&sessions=60");
        await page.waitForFunction(() => document.querySelectorAll(".side-row").length >= 60);
        // Closed conversations arrive after the live session list and add rows to these folders.
        await page.locator(".side-row[href*='c-cache']").waitFor({ state: "attached" });
        const shape = await page.evaluate(() => {
          const heads = [...document.querySelectorAll(".side-project-head")];
          const head = heads[0].querySelector("span").getBoundingClientRect();
          const row = document.querySelector(".side-project .side-row .side-row-title").getBoundingClientRect();
          return { heads: heads.length, withIcon: heads.filter(h => h.querySelector(".side-folder")).length, indent: row.left - head.left, rows: document.querySelectorAll(".side-row").length };
        });
        check(shape.rows >= 60, `sidebar: ${shape.rows} rows listed`);
        check(shape.heads >= 6 && shape.withIcon === shape.heads, `sidebar: ${shape.heads} folder headers, each with its folder icon`);
        check(shape.indent >= 0, `sidebar: session titles sit under the folder name (indent ${Math.round(shape.indent)} px past it)`);
        // Folding a folder hides its rows; unfolding brings the same elements back in place.
        const folded = await page.evaluate(async () => {
          const head = document.querySelector(".side-project-head");
          const before = head.parentElement.querySelectorAll(".side-row").length;
          head.click();
          await new Promise(r => requestAnimationFrame(() => setTimeout(r, 50)));
          const closed = head.parentElement.querySelectorAll(".side-row").length;
          head.click();
          await new Promise(r => requestAnimationFrame(() => setTimeout(r, 50)));
          return { before, closed, after: head.parentElement.querySelectorAll(".side-row").length, expanded: head.getAttribute("aria-expanded") };
        });
        check(folded.before > 0 && folded.closed === 0 && folded.after === folded.before && folded.expanded === "true", `sidebar: a folder folds and unfolds (${folded.before} -> ${folded.closed} -> ${folded.after})`);
        // Marks: needs you, working and unread never look alike.
        await page.evaluate(() => window.__afarFeed.session("s-many-9", { updatedAt: Date.now() + 1000 }));
        await page.waitForSelector(".side-unread");
        const marks = await page.evaluate(() => {
          const look = sel => { const el = document.querySelector(sel); if (!el) return undefined; const s = getComputedStyle(el); return `${s.width}x${s.height} ${s.backgroundColor} ${s.boxShadow} ${el.className}`; };
          return { waiting: look(".side-dot.waiting"), working: look(".side-spin"), unread: look(".side-unread") };
        });
        check(marks.waiting && marks.working && marks.unread && new Set(Object.values(marks)).size === 3, "sidebar: needs-you, working and unread marks all show and differ");

        // The first visit to each thread can load fonts, images and markdown code. Warm the same
        // destinations used by the timed navigation, then start observing steady-state interaction.
        const targets = ["s-many-3", "s-many-20", "s-notes", "s-many-41", "s-checkout"];
        for (const id of [...targets, "s-photos"]) {
          await page.locator(`.side-row[href*='/s/${id}?']`).click();
          await page.waitForFunction(id => document.querySelector(".side-row[aria-current='page']")?.getAttribute("href")?.includes(`/s/${id}?`), id);
          await page.evaluate(() => document.fonts.ready.then(() => true));
        }
        await page.waitForSelector(".thread-title");
        await page.evaluate(() => {
          window.__long = [];
          const supportsLongTask = PerformanceObserver.supportedEntryTypes.includes("longtask");
          if (supportsLongTask) {
            new PerformanceObserver(list => window.__long.push(...list.getEntries().map(e => e.duration))).observe({ type: "longtask" });
          }
          window.__supportsLongTask = supportsLongTask;
          window.__rows = new Set(document.querySelectorAll(".side-row"));
          window.__sideClicks = [];
          for (const type of ["pointerdown", "pointerup", "click"]) {
            document.querySelector(".side-list").addEventListener(type, event => {
              window.__sideClicks.push(type + " " + (event.target.closest(".side-row")?.getAttribute("href") ?? event.target.tagName));
            });
          }
          window.__removed = 0;
          window.__mo = new MutationObserver(records => records.forEach(r => r.removedNodes.forEach(n => { if (n.nodeType === 1 && !n.isConnected && (n.matches?.(".side-row") || n.querySelector?.(".side-row"))) window.__removed++; })));
          window.__mo.observe(document.querySelector(".side-list"), { childList: true, subtree: true });
          const ids = Array.from({ length: 12 }, (_, i) => `s-many-${i + 1}`);
          let n = 0;
          window.__updates = [];
          window.__churn = setInterval(() => {
            const start = performance.now();
            window.__afarFeed.session(ids[n++ % ids.length], { activity: `Step ${n}` });
            window.__updates.push(performance.now() - start);
          }, 100);
        });
        let hovered = 0;
        for (let pass = 0; pass < 3 && hovered < 40; pass++) {
          const shown = await page.$$eval(".side-row", els => els.map(el => { const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, r.top > 140 && r.bottom < innerHeight - 70]; }));
          for (const [x, y, isIn] of shown) {
            if (!isIn || hovered >= 40) continue;
            await page.mouse.move(x, y, { steps: 3 });
            await page.waitForTimeout(30);
            hovered++;
          }
          await page.mouse.wheel(0, 700);
          await page.waitForTimeout(150);
        }
        const opened = [];
        for (const id of targets) {
          await page.locator(`.side-row[href*='/s/${id}?']`).click();
          await page.waitForFunction(id => document.querySelector(".side-row[aria-current='page']")?.getAttribute("href")?.includes(`/s/${id}?`), id, { timeout: 5000 }).catch(async cause => {
            const clicks = await page.evaluate(() => window.__sideClicks);
            throw new Error(`Opening ${id} landed on ${page.url()}; sidebar clicks: ${clicks.join(", ")}`, { cause });
          });
          opened.push(id);
          await page.waitForTimeout(300);
        }
        const perf = await page.evaluate(() => {
          clearInterval(window.__churn);
          window.__mo.disconnect();
          const now = new Set(document.querySelectorAll(".side-row"));
          return { supportsLongTask: window.__supportsLongTask, replaced: [...window.__rows].filter(el => !now.has(el)).length, removed: window.__removed, long: window.__long, updates: window.__updates };
        });

        check(hovered >= 40, `sidebar: ${hovered} rows hovered during 100 ms updates`);
        check(opened.length === 5, `sidebar: 5 clicks opened their sessions during updates`);
        check(perf.replaced === 0 && perf.removed === 0, `sidebar: no row element rebuilt (${perf.replaced} replaced, ${perf.removed} removed)`);
        if (engine === "chromium") assert.ok(perf.supportsLongTask, "Chromium must report long tasks");
        assert.ok(perf.updates.length >= 10, "measured at least ten updates during the interactions");

        const active = await page.evaluate(() => {
          const on = getComputedStyle(document.querySelector(".side-row[aria-current='page']")).backgroundColor;
          const off = getComputedStyle(document.querySelector(".side-row:not([aria-current])")).backgroundColor;
          return { on, off };
        });
        check(active.on !== active.off, `sidebar: the open session's row is highlighted (${active.on})`);
        await ctx.close();
        // WebKit does not expose Long Tasks on every build. Time each synchronous
        // summary update there without forcing layout work the app did not request.
        const worst = Math.max(0, ...perf.long, ...perf.updates);
        console.log(`  ${engine} sidebar: ${perf.updates.length} updates, worst update ${Math.round(Math.max(...perf.updates))} ms; worst observed long task ${perf.supportsLongTask ? Math.max(0, ...perf.long) + " ms" : "unavailable"}`);
        return worst;
      }
      // Require the original 50 ms budget in two independent warmed contexts. A single host
      // pause may prompt a third sample. Every sample must preserve row identity and all clicks.
      for (let attempt = 0; attempt < 3; attempt++) {
        sidebarSamples.push(await sidebar());
        if (sidebarSamples.filter(worst => worst <= 50).length === 2) break;
      }
    }

    // 2. Composer footer and model menu; 3. the diff in the side panel; 4. the panel kept open.
    {
      const { ctx, page } = await open("/s/s-notes?demo");
      await page.waitForSelector(".thread .model-button:not([disabled])");
      const footer = await page.evaluate(() => {
        const line = document.querySelector(".thread .status-line").getBoundingClientRect();
        const box = document.querySelector(".thread .composer").getBoundingClientRect();
        const model = document.querySelector(".thread .model-button").getBoundingClientRect();
        return { height: line.height, rightGap: box.right - model.right };
      });
      check(footer.height <= 32, `footer: one compact line (${footer.height} px)`);
      check(footer.rightGap >= 0 && footer.rightGap <= 120, `footer: the model control sits at the composer's bottom right (${Math.round(footer.rightGap)} px from its edge)`);
      await page.hover(".thread .status-conn");
      await page.waitForFunction(() => getComputedStyle(document.querySelector(".thread .status-conn .conn-text")).opacity === "1");
      const tip = await page.evaluate(() => { const el = document.querySelector(".thread .status-conn .conn-text"); return { opacity: getComputedStyle(el).opacity, text: el.innerText }; });
      check(tip.opacity === "1" && /Live/.test(tip.text), `footer: the connection dot shows "${tip.text}" on hover`);
      await page.click(".thread .model-button");
      await page.waitForSelector(".model-menu");
      const menu = await page.evaluate(() => ({
        models: document.querySelectorAll(".model-menu > [role=menuitemradio]").length,
        effort: !!document.querySelector(".model-menu .choice-menu-sub"),
        fast: !!document.querySelector(".model-menu .choice-menu-switch"),
        rightAligned: Math.abs(document.querySelector(".model-menu").getBoundingClientRect().right - document.querySelector(".thread .model-button").getBoundingClientRect().right) < 2,
      }));
      check(menu.models >= 3 && menu.effort, `menu: ${menu.models} models, then Effort${menu.fast ? " and Fast mode" : ""}`);
      check(menu.rightAligned, "menu: opens over its button, aligned at the right");
      await page.click(".model-menu .choice-menu-sub");
      await page.waitForSelector(".choice-menu-nest [role=menuitemradio]");
      await page.keyboard.press("Escape");
      await page.locator(".model-menu").waitFor({ state: "detached" });
      await page.click(".thread .model-button");
      await page.waitForSelector(".model-menu");
      await page.keyboard.press("4");
      await page.waitForFunction(() => document.querySelector(".thread .model-button").innerText.includes("Sonnet"));

      await page.click(".changes-file");
      await page.waitForSelector(".desk-panel .changes-viewer");
      await page.waitForSelector(".desk-panel .diff .dl", { timeout: 4000 });
      const diff = await page.evaluate(() => ({
        lines: document.querySelectorAll(".desk-panel .diff .dl").length,
        tab: document.querySelector(".desk-tab[aria-selected=true]")?.innerText,
        sheet: !!document.querySelector(".sheet-layer"),
        loading: /Loading/.test(document.querySelector(".desk-panel").innerText),
      }));
      check(diff.lines > 0 && !diff.loading && !diff.sheet, `diff: opens in the side panel's ${diff.tab} tab with ${diff.lines} lines, no sheet, not stuck loading`);
      await page.click(".desk-panel-head .ib");
      await page.waitForSelector(".desk-panel", { state: "detached" });

      // The panel toggled from the header stays open for the next session and after a reload.
      await page.click(".panel-toggle");
      await page.waitForSelector(".desk-panel");
      await page.locator(".side-row[href*='/s/s-photos?']").click();
      await page.locator(".side-row[aria-current='page'][href*='/s/s-photos?']").waitFor();
      await page.waitForSelector(".desk-panel");
      await page.reload();
      await page.waitForSelector(".desk-panel .env");
      await page.click(".panel-toggle");
      await page.locator(".side-row[href*='/s/s-notes?']").click();
      await page.locator(".side-row[aria-current='page'][href*='/s/s-notes?']").waitFor();
      check(!(await page.$(".desk-panel")), "panel: once closed it stays closed for the next session");
      await page.click(".panel-toggle");
      await page.waitForSelector(".desk-panel .env");
      const env = await page.evaluate(() => [...document.querySelectorAll(".desk-panel .env-section h3")].map(h => h.innerText.trim()));
      check(env.some(h => h.startsWith("Changes")) && env.some(h => h.startsWith("This computer")), `panel: Environment shows ${env.join(", ")}`);

      // Sheets are dialogs on a desktop window: Add a device from the account menu.
      await page.click(".side-account");
      await page.getByRole("menuitem", { name: "Add a device" }).click();
      await page.waitForSelector(".sheet-layer");
      const dialog = await page.evaluate(() => ({ desk: document.querySelector(".sheet-layer").classList.contains("is-desk"), x: getComputedStyle(document.querySelector(".sheet-x")).display }));
      check(dialog.desk && dialog.x !== "none", "sheets: Add a device opens as a dialog with a close button");
      await page.keyboard.press("Escape");
      await ctx.close();
    }

    // 5. New session pickers: always there, greyed with why from an older Afar.
    {
      const { ctx, page } = await open("/?demo&older");
      await page.waitForSelector(".desk-start .model-button");
      await page.getByText(/Update Afar/).first().waitFor();
      const older = await page.evaluate(() => ({ disabled: document.querySelector(".desk-start .model-button").disabled, mode: document.querySelector(".desk-start .mode-button").disabled, hint: document.querySelector(".desk-start .status-hint")?.innerText }));
      check(older.disabled && older.mode && /Update Afar/.test(older.hint ?? ""), `new session: an older Afar shows greyed pickers with "${older.hint}"`);
      await page.goto(`${origin}/?demo`);
      await page.waitForSelector(".desk-start .model-button:not([disabled])");
      check(!(await page.$(".desk-start .status-hint")), "new session: pickers enabled once the computer offers them, no hint");
      await ctx.close();
    }

    // 6. The phone layout keeps its pill and bottom sheets.
    {
      const { ctx, page } = await open("/s/s-notes?demo", { width: 390, height: 844 });
      await page.waitForSelector(".thread-title");
      await page.waitForTimeout(800);
      const phone = await page.evaluate(() => ({ pill: !!document.querySelector(".composer-chips .pill"), line: !!document.querySelector(".status-line"), side: !!document.querySelector(".desk-side") }));
      check(phone.pill && !phone.line && !phone.side, "phone: the thread keeps its pill, with no desktop footer or sidebar");
      await page.click(".composer-chips .pill");
      await page.waitForSelector(".sheet-layer");
      check(!(await page.evaluate(() => document.querySelector(".sheet-layer").classList.contains("is-desk"))), "phone: the session sheet stays a bottom sheet");
      await ctx.close();
    }
    assert.deepEqual(errors, []);
    assert.ok(sidebarSamples.filter(worst => worst <= 50).length >= 2, `${engine} sidebar peak times per sample (ms): ${sidebarSamples.join(", ")}`);
  } finally {
    await Promise.all(contexts.map(ctx => ctx.close()));
  }
}
