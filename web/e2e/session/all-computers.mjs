import assert from "node:assert/strict";
import { desktop, withPage } from "../turn/pages.mjs";

export async function run({ browser, origin }) {
  await withPage(browser, origin, desktop, "/?demo", async page => {
    await page.locator(".cs-switch-button").click();
    await page.getByRole("menuitemradio", { name: /All computers/ }).click();
    const list = page.getByRole("region", { name: "All computers" });
    const rows = list.getByRole("button");
    await rows.first().waitFor();
    const titles = await rows.locator("b").allTextContents();
    const search = page.locator(".side-search input");
    await search.fill(titles[0]);
    assert.deepEqual(await rows.locator("b").allTextContents(), titles.filter(t => t === titles[0]));
    await search.fill("nonmatching query");
    assert.equal(await rows.count(), 0);
    await list.getByText("No session matches “nonmatching query”.").waitFor();
    await search.fill("");
    assert.deepEqual(await rows.locator("b").allTextContents(), titles);
  });
}
