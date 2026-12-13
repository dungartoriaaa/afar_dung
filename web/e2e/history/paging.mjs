import assert from "node:assert/strict";

import { cases, pageBack, phone, session, withPage } from "./fixtures.mjs";

async function toTop(page, target, mobileWebKit, allowRetry = false) {
  const list = page.locator(".thread-list");
  await list.hover();
  // Send input to the list until the marker reaches its actual top. Prepending pages
  // changes scrollTop, so a single wheel gesture cannot reach all 2,000 rows.
  const until = Date.now() + 60_000;
  for (;;) {
    await pageBack(page, mobileWebKit, 3500);
    await page.waitForTimeout(100);
    if (!allowRetry) assert.equal(await page.locator("button.thread-earlier").count(), 0, "older pages load without a button");
    if (await list.evaluate(el => el.scrollTop < 1) && await target.isVisible()) return;
    assert.ok(Date.now() < until, "reader reached the history marker: " + await list.locator(".thread-top").innerText());
  }
}

export async function run({ browser, origin, engine }) {
  const url = origin + "/s/" + session + "?demo&rows=2000&held";
  await cases([
    ["page back to first row", () => withPage(browser, { ...phone, colorScheme: "light" }, async page => {
      await page.goto(url);
      const first = page.locator(".thread-page > .thread-row").first();
      await first.waitFor();
      const before = await first.getAttribute("data-row");
      await toTop(page, page.getByText("Start of conversation", { exact: true }), engine === "webkit");
      assert.notEqual(await first.getAttribute("data-row"), before);
      assert.equal(await first.getAttribute("data-row"), "x0");
      assert.match(await first.innerText(), /^Step 1:/);
    })],
    ["retry a failed page", () => withPage(browser, { ...phone, colorScheme: "dark" }, async page => {
      await page.goto(url + "=fail");
      await page.locator(".thread-row").first().waitFor();
      const retry = page.getByRole("button", { name: /try again/i });
      await toTop(page, retry, engine === "webkit", true);
      await retry.click();
      await page.locator(".thread-earlier.is-loading", { hasText: /loading/i }).waitFor();
      await retry.waitFor();
      assert.equal(await retry.count(), 1);
    })],
  ]);
}
