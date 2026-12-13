import assert from "node:assert/strict";
import { phone, withPage } from "../turn/pages.mjs";

export async function run({ browser, origin }) {
  for (const [query, profile] of [["&scene=chrome", "Work"], ["", "Personal"]]) {
    await withPage(browser, origin, phone, "/s/s-pricing?demo" + query, async page => {
      if (query) {
        await page.locator(".row-user").first().waitFor();
        assert.equal(await page.getByRole("radio", { name: "Work", exact: true }).count(), 0);
        await page.locator('[data-row="profile-report"]').getByText("I'm using the Work Chrome profile, the only one connected.").waitFor();
        await page.evaluate(() => {
          window.__afarDemo.step("opened");
          window.__afarDemo.step("shot-monthly");
        });
        await page.locator(".steps-head").click();
        await page.locator(".step-images img").waitFor();
        await page.evaluate(() => window.__afarDemo.step("site"));
      }
      const question = page.getByRole("radiogroup", { name: `Claude wants to open pay.example.net in ${profile}. Allow example.net?` });
      await question.waitFor();
      assert.deepEqual(await question.getByRole("radio").locator("b").allTextContents(),
        ["Allow for this session", "Always allow example.net", "Not now", "Other"]);
      if (query) {
        await question.getByRole("radio", { name: "Not now" }).click();
        await page.getByRole("button", { name: "Send answer" }).click();
        await page.getByText("I won't open example.net. The pricing page itself is right.").waitFor();
      }
    });
  }
}
