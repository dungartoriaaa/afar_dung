// Run with node --test and the scratch Playwright installation used by remote-ui.test.mjs.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { preview } from "vite";

const { chromium, webkit } = createRequire(resolve("package.json"))("playwright");
const portrait = { width: 390, height: 844 };

let server, origin;
before(async () => {
  server = await preview({ root: fileURLToPath(new URL("../", import.meta.url)), preview: { host: "127.0.0.1", port: 0 } });
  origin = "http://127.0.0.1:" + server.httpServer.address().port;
});
after(async () => server?.close());

async function expanded(browser, t, path) {
  const page = await browser.newPage({ viewport: portrait, isMobile: true, hasTouch: true, reducedMotion: "reduce", serviceWorkers: "block" });
  t.after(() => page.close());
  if (path === "/new") {
    await page.goto(origin + "/?demo");
    await page.locator(".start-open").press("Enter", { timeout: 5000 });
  } else {
    await page.goto(origin + path);
  }
  const grip = page.locator(".composer-grip");
  await grip.press("Enter", { timeout: 5000 });
  assert.equal(await grip.getAttribute("aria-expanded"), "true");
  return page;
}

async function layout(page) {
  // Let the resize listener and its scheduled fit run during a rendering update.
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  return page.locator(".composer-grip").evaluate(grip => {
    const wrap = grip.closest(".composer-wrap, .start-dock");
    const screen = grip.closest(".screen");
    const bar = screen.querySelector(":scope > header");
    const view = window.visualViewport;
    return {
      fieldHeight: wrap.querySelector("textarea").getBoundingClientRect().height,
      composerTop: wrap.getBoundingClientRect().top,
      composerBottom: wrap.getBoundingClientRect().bottom,
      headerTop: bar.getBoundingClientRect().top,
      headerBottom: bar.getBoundingClientRect().bottom,
      viewTop: view.offsetTop,
      viewBottom: view.offsetTop + view.height,
    };
  });
}

function assertFits(current) {
  assert.ok(current.headerTop >= current.viewTop - 1, `header starts above the viewport: ${JSON.stringify(current)}`);
  assert.ok(current.composerTop >= current.headerBottom, `composer overlaps the header: ${JSON.stringify(current)}`);
  assert.ok(current.composerBottom <= current.viewBottom + 1, `composer ends below the viewport: ${JSON.stringify(current)}`);
}

async function visualViewport(page, height, top, event = "resize") {
  await page.evaluate(({ height, top, event }) => {
    // A keyboard can shrink and pan the visual viewport without changing the layout viewport.
    const view = window.visualViewport;
    Object.defineProperties(view, {
      height: { configurable: true, value: height },
      offsetTop: { configurable: true, value: top },
    });
    view.dispatchEvent(new Event(event));
  }, { height, top, event });
}

for (const engine of [chromium, webkit]) {
  test(engine.name(), async t => {
    const browser = await engine.launch();
    t.after(() => browser.close());
    for (const [surface, path] of [["thread", "/s/s-landing?demo"], ["new session", "/new"]]) {
      await t.test(`${surface} shrinks on rotation and grows again`, async t => {
        const page = await expanded(browser, t, path);
        const before = await layout(page);
        await page.setViewportSize({ width: 844, height: 390 });
        const rotated = await layout(page);
        assert.ok(rotated.fieldHeight < before.fieldHeight, `field did not shrink: ${JSON.stringify(rotated)}`);
        assertFits(rotated);
        await page.setViewportSize(portrait);
        const restored = await layout(page);
        assert.ok(restored.fieldHeight > rotated.fieldHeight, `field did not grow: ${JSON.stringify(restored)}`);
        assertFits(restored);
      });

      await t.test(`${surface} keeps the header and composer visible above the keyboard`, async t => {
        const page = await expanded(browser, t, path);
        const before = await layout(page);
        await visualViewport(page, 390, 0);
        const keyboard = await layout(page);
        assert.ok(keyboard.fieldHeight < before.fieldHeight, `field did not shrink: ${JSON.stringify(keyboard)}`);
        assertFits(keyboard);
        await visualViewport(page, 390, 48, "scroll");
        assertFits(await layout(page));
        await visualViewport(page, portrait.height, 0);
        const restored = await layout(page);
        assert.ok(restored.fieldHeight > keyboard.fieldHeight, `field did not grow: ${JSON.stringify(restored)}`);
        assertFits(restored);
      });
    }
  });
}
