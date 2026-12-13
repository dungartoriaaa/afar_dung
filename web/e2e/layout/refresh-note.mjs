import assert from "node:assert/strict";

// A refresh the computer leaves unanswered says so in one calm line across the list. A screen opened while the line
// still shows places it by its own list: the line once kept the box of a screen that had never measured one, and
// showed as a sliver at the corner, a word a line.
export async function run({ browser, engine, origin }) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, serviceWorkers: "block",
    ...(engine === "chromium" && { isMobile: true }),
  });
  try {
    const page = await context.newPage();
    await page.clock.install();
    await page.goto(origin + "/s/s-notes?demo&feed");
    await page.waitForFunction(() => !!window.__afarFeed);
    await page.locator('[data-row="wide-answer"], .thread .bubble').first().waitFor();
    await page.evaluate(() => {
      window.__afarFeed.holdRefresh();
      window.__afarFeed.session("s-notes", { state: "working" });
    });
    // A working thread silent for a while: the app asks what changed by itself, and the computer does not answer.
    for (let i = 0; i < 8; i++) await page.clock.fastForward(5_000);
    const note = page.locator(".pull-note span");
    await note.waitFor();
    await page.evaluate(() => {
      history.pushState(null, "", "/?demo&feed");
      dispatchEvent(new PopStateEvent("popstate"));
    });
    await page.locator(".home").waitFor();
    await note.waitFor();
    const [line, list] = await Promise.all([note.boundingBox(), page.locator(".home").boundingBox()]);
    assert.ok(line.width > 200, `${engine}: the line is ${line.width} px wide`);
    assert.ok(line.height < 48, `${engine}: the line is ${line.height} px tall`);
    assert.ok(line.x > list.x && line.x + line.width < list.x + list.width, `${engine}: the line sits inside the list`);
    await page.evaluate(() => window.__afarFeed.answerRefresh());
  } finally {
    await context.close();
  }
}
