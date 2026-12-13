import assert from "node:assert/strict";

// Older summaries have no activeAt. A newer updatedAt then moves this session and its folder.
export async function run({ browser, origin, engine }) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1032 }, colorScheme: engine === "webkit" ? "dark" : "light" });
  try {
    const page = await ctx.newPage();
    await page.goto(origin + "/s/s-photos?demo&feed&sessions=60");
    await page.locator(".side-row[href*='c-cache']").waitFor({ state: "attached" });
    const row = page.locator(".side-row[href*='/s/s-many-3?']");
    await row.scrollIntoViewIfNeeded();
    const box = await row.boundingBox();
    const point = { x: box.x + 40, y: box.y + box.height / 2 };
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    await page.evaluate(() => window.__afarFeed.session("s-many-3", { activity: "Checking the totals" }));
    const target = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest(".side-row")?.getAttribute("href"), point);
    assert.match(target ?? "", /\/s\/s-many-3\?/, "an update between press and release must keep the same click target");
    await page.mouse.up();
    await page.locator(".side-row[aria-current='page'][href*='/s/s-many-3?']").waitFor();
    await page.waitForFunction(() => document.querySelector(".side-project .side-row").getAttribute("href").includes("/s/s-many-3?"));
  } finally {
    await ctx.close();
  }
}
