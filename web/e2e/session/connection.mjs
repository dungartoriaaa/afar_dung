import assert from "node:assert/strict";

export async function run({ browser, origin }) {
  for (const viewport of [{ width: 430, height: 932 }, { width: 1440, height: 900 }]) {
    const context = await browser.newContext({ viewport, colorScheme: viewport.width === 430 ? "dark" : "light" });
    try {
      const page = await context.newPage();
      await page.goto(origin + "/s/s-notes?demo&feed");
      const reply = page.getByText("Two PRs had no description, so I described them from the diff.", { exact: true });
      await reply.waitFor();
      const url = page.url();
      const link = state => page.evaluate(value => window.__afarFeed.connection(value), state);
      const menu = page.getByRole("button", { name: "Photos, files and commands" });
      await context.setOffline(true);
      await link("offline");
      const offline = page.locator(".conn.offline").first();
      await offline.waitFor();
      assert.match(await offline.innerText(), /Offline · showing saved copy/);
      assert.ok(await reply.isVisible(), "The open thread remains readable offline");
      await menu.click();
      const photo = page.getByRole("menuitem", { name: /Add photo/ });
      assert.ok(await photo.isDisabled());
      await page.keyboard.press("Escape");
      await context.setOffline(false);
      await link("reconnecting");
      await page.getByText("Reconnecting…", { exact: true }).first().waitFor();
      await link("live");
      await page.locator(".conn.reconnecting").first().waitFor({ state: "hidden" });
      await menu.click();
      assert.ok(await photo.isEnabled());
      assert.ok(await reply.isVisible());
      assert.equal(page.url(), url);
    } finally {
      await context.close();
    }
  }
}
