import assert from "node:assert/strict";
import { fixtureAgents, fixtureRows } from "./fixtures/busy-session.mjs";

const S = "s-notes";

/** Every painted frame for `ms`: the row under the view's top (its id and top), and whether `watch` is still open. */
const record = ([ms, watch, last]) => new Promise(resolve => {
  const samples = [];
  const start = performance.now();
  const after = new MessageChannel();
  let isDirty = false;
  const observer = new MutationObserver(() => (isDirty = true));
  observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true });
  const tick = () => { isDirty = false; after.port2.postMessage(0); };
  after.port1.onmessage = () => {
    const list = document.querySelector(".thread-list");
    if (list && !isDirty) {
      const top = list.getBoundingClientRect().top;
      // The innermost row box under the top edge, a row inside an opened run included.
      const rows = [...list.querySelectorAll(".thread-page > .thread-row")];
      const under = rows.find(r => { const b = r.getBoundingClientRect(); return b.height > 0 && b.bottom > top + 1; });
      const b = under?.getBoundingClientRect();
      samples.push({
        at: Math.round(performance.now() - start), row: under?.dataset.row, top: b ? Math.round((b.top - top) * 10) / 10 : null,
        watched: watch ? document.querySelector(`[data-row="${watch}"] [aria-expanded]`)?.getAttribute("aria-expanded") : undefined,
      });
    }
    // Timer callbacks can be late on a busy host. Cover the last update and
    // at least 20 painted frames rather than assuming all 24 arrived on time.
    const elapsed = performance.now() - start;
    const complete = elapsed >= ms && samples.length > 20 && window.__afarFeed.ids("s-notes").includes(last);
    if (!complete && elapsed < 30_000) requestAnimationFrame(tick);
    else {
      observer.disconnect();
      after.port1.close();
      after.port2.close();
      resolve(samples);
    }
  };
  requestAnimationFrame(tick);
});

/** The computer streams the turn on: a thought, a step that runs, the step done, again; `end` ends the turn at the close. */
const stream = ([n, gapMs, end, growId]) => {
  const feed = window.__afarFeed;
  const sid = "s-notes";
  let i = 0;
  const running = [];
  const next = () => {
    const at = Date.now();
    const done = running.shift();
    if (done) feed.patch(sid, done, { status: "done", detail: "exit 0" });
    if (i % 3 === 0) feed.add(sid, { kind: "thinking", id: `live-th${i}`, text: `I am comparing section ${i} with D:/projects/sample-workspace/long-project-directory/catalog-import/web/src/report/stock.ts.`, at });
    const id = `live-st${i}`;
    feed.add(sid, { kind: "step", id, tool: "Bash", title: `Ran cd D:/projects/sample-workspace/long-project-directory/catalog-import && node check-${i}.mjs`, status: "running", at });
    running.push(id);
    // A thought above the view gets longer (its words come in pieces): it must not push the reader's row.
    if (growId && i === 6) feed.patch(sid, growId, { text: "A thought that grew above the view. ".repeat(12) });
    if (i % 5 === 4) feed.add(sid, { kind: "claude", id: `live-c${i}`, markdown: `Bước ${i} xong: hai bảng có cùng số dòng, mình chuyển sang kiểm tra mã kho.`, at });
    i++;
    if (i < n) setTimeout(next, gapMs);
    else if (end) setTimeout(() => { for (const id of running) feed.patch(sid, id, { status: "done" }); feed.add(sid, { kind: "claude", id: "live-end", markdown: "The catalog report is ready.", at: Date.now() }); feed.session(sid, { state: "idle", activity: "Done" }); }, gapMs);
  };
  next();
};

function analyse(samples, label) {
  const first = samples.find(s => s.row);
  assert.ok(first, `${label}: a visible row was sampled`);
  let moves = 0, worst = 0, changed = 0;
  for (const s of samples) {
    if (!s.row) continue;
    if (s.row !== first.row) changed++;
    else if (Math.abs(s.top - first.top) > 1) { moves++; worst = Math.max(worst, Math.abs(s.top - first.top)); }
  }
  assert.ok(samples.length > 20 && samples.every(s => s.row) && changed === 0 && moves === 0,
    `${label}: row under the top stays (${samples.length} frames, ${first?.row} at ${first?.top}; moved ${moves}, worst ${worst} px, other row ${changed})`);
}

export async function run({ browser, origin, engine }) {
  for (const scenario of ["reading", "opened", "above-grows", "turn-ends"]) {
    const label = `${engine} ${scenario}`;
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, serviceWorkers: "block", ...(engine === "chromium" && { isMobile: true }) });
    try {
      const errors = [];
      const page = await context.newPage();
      page.on("pageerror", e => errors.push(`${label} page error: ${e.message}`));
      await page.goto(`${origin}/?demo&feed`);
      await page.waitForFunction(() => window.__afarFeed);
      const now = Date.now();
      await page.evaluate(([rows, agents, sid]) => {
        const feed = window.__afarFeed;
        for (const row of rows) feed.add(sid, row);
        for (const a of agents) feed.agent(sid, a.view, { ...a.entry, stepId: rows.find(r => r.agentId === a.view.id)?.id });
        feed.session(sid, { state: "working", activity: "Running npx vite build" });
      }, [fixtureRows(now), fixtureAgents(now), S]);
      await page.evaluate(s => { history.pushState(null, "", `/s/${s}?demo&feed`); dispatchEvent(new PopStateEvent("popstate")); }, S);
      await page.waitForSelector(".thread-row");
      await page.waitForTimeout(800);
      // Up into the running turn, as a reader reading Claude's thoughts.
      // The running turn's third thought just under the top, its first two above, as a reader reading them.
      await page.evaluate(() => {
        const l = document.querySelector(".thread-list");
        const row = [...l.querySelectorAll(".thread-page > .thread-row")].find(r => r.textContent.includes("I can use the old label"));
        l.scrollTop += row.getBoundingClientRect().top - l.getBoundingClientRect().top - 20;
      });
      await page.waitForTimeout(400);
      let watch;
      if (scenario === "opened") {
        // A thought in view, opened by a tap; then the view is set with it under the top.
        const id = await page.evaluate(() => {
          const list = document.querySelector(".thread-list");
          const top = list.getBoundingClientRect().top;
          const row = [...list.querySelectorAll(".thread-page > .thread-row")].find(r => r.querySelector(".think-head") && r.getBoundingClientRect().top > top + 40);
          return row?.dataset.row;
        });
        watch = id;
        await page.locator(`[data-row="${id}"] .think-head`).tap();
        await page.waitForTimeout(300);
        assert.ok(await page.locator(`[data-row="${id}"] .think-head`).getAttribute("aria-expanded") === "true", `${label}: the thought opens on a tap`);
      }
      // The nearest thought above the view, drawn on its own row (the thread's row id is the thought's).
      const growId = scenario !== "above-grows" ? undefined : await page.evaluate(() => {
        const list = document.querySelector(".thread-list");
        const top = list.getBoundingClientRect().top;
        const above = [...list.querySelectorAll(".thread-page > .thread-row")].filter(r => r.querySelector(":scope > .think") && r.getBoundingClientRect().bottom < top);
        return above.at(-1)?.dataset.row;
      });
      if (scenario === "above-grows") assert.ok(!!growId, `${label}: a thought above the view to grow (${growId})`);
      const last = scenario === "turn-ends" ? "live-end" : "live-st23";
      const samples = page.evaluate(record, [4500, watch, last]);
      await page.evaluate(stream, [24, 150, scenario === "turn-ends", growId]);
      const got = await samples;
      assert.ok(await page.evaluate(id => window.__afarFeed.ids("s-notes").includes(id), last), `${label}: all 24 updates arrived`);
      analyse(got, label);
      if (watch) assert.ok(got.every(s => s.watched === "true"), `${label}: the opened thought stays open (${[...new Set(got.map(s => s.watched))].join(",")})`);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
}
