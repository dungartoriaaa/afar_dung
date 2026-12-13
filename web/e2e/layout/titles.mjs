import assert from "node:assert/strict";

// A long session title on a 320 px phone: the header gives it the room the back button leaves,
// and the details sheet wraps it instead of running past its edge.
const title = "Release-notes-for-the-next-version-of-the-shop-checkout-and-the-docs-site";

export async function run({ browser, engine, origin }) {
  const context = await browser.newContext({
    viewport: { width: 320, height: 640 }, locale: "en", serviceWorkers: "block", reducedMotion: "reduce",
    deviceScaleFactor: 2, hasTouch: true, isMobile: engine === "chromium",
  });
  try {
    const page = await context.newPage();
    await page.goto(`${origin}/s/s-notes?demo&feed`);
    await page.waitForFunction(() => !!window.__afarFeed);
    await page.evaluate(title => window.__afarFeed.session("s-notes", { title, hasFiles: true }), title);
    const header = page.locator(".thread-bar.has-files");
    await header.waitFor();
    const heading = page.locator(".thread-title b");
    await heading.filter({ hasText: title }).waitFor();
    const room = await page.locator(".thread-title").evaluate(el => {
      const bar = el.closest(".thread-bar").getBoundingClientRect();
      const back = el.closest(".thread-bar").firstElementChild.getBoundingClientRect();
      return { left: el.getBoundingClientRect().left - back.right, right: bar.right - el.getBoundingClientRect().right };
    });
    assert.ok(room.left <= 9, `${engine}: the title starts right after the back button (${room.left} px)`);

    await page.locator(".thread-title").click();
    const sheet = page.getByRole("dialog");
    const name = sheet.locator(".sheet-title b");
    await name.waitFor();
    const fits = await name.evaluate(el => {
      const box = el.getBoundingClientRect();
      const sheetBox = el.closest("[role=dialog]").getBoundingClientRect();
      return box.right <= sheetBox.right + 1 && el.scrollWidth <= el.clientWidth + 1;
    });
    assert.ok(fits, `${engine}: the long title wraps inside the details sheet`);
  } finally {
    await context.close();
  }
}
