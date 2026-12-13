import assert from "node:assert/strict";

export async function run({ browser, origin }) {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1920, height: 1032 }]) {
    const context = await browser.newContext({ viewport, colorScheme: viewport.width === 390 ? "light" : "dark" });
    try {
      const page = await context.newPage();
      await page.goto(origin + "/s/s-landing?demo&feed");
      const thumbnail = page.getByRole("button", { name: "Image", exact: true }).first();
      await thumbnail.waitFor();
      await page.evaluate(() => window.__afarFeed.add("s-landing", {
        id: "gallery", kind: "user", from: "computer", at: Date.now(), text: "Second screenshot",
        images: [{ id: "demo-yearly", type: "image/png", size: 176000, width: 1280, height: 800 }],
      }));
      await thumbnail.scrollIntoViewIfNeeded();
      await thumbnail.locator("img").waitFor();
      await thumbnail.click();
      const gallery = page.getByRole("dialog", { name: "Images" });
      await gallery.getByText("1 / 2").waitFor();
      assert.ok(await gallery.getByRole("button", { name: "Previous image" }).isDisabled());
      const photo = gallery.locator('.viewer-slide[aria-hidden="false"] img');
      const first = await photo.getAttribute("src");
      await page.keyboard.press("ArrowRight");
      await gallery.getByText("2 / 2").waitFor();
      assert.notEqual(await photo.getAttribute("src"), first);
      assert.ok(await photo.evaluate(async image => {
        await image.decode();
        return image.naturalWidth;
      }));
      assert.ok(await gallery.getByRole("button", { name: "Next image" }).isDisabled());
      const download = gallery.getByRole("link", { name: "Download" });
      assert.equal(await download.getAttribute("href"), await photo.getAttribute("src"));
      assert.ok(await download.getAttribute("download"));
      await gallery.getByRole("button", { name: "Close photo" }).click();
      await gallery.waitFor({ state: "hidden" });

      await page.getByRole("button", { name: "Files", exact: true }).click();
      const files = page.getByRole("region", { name: "Files", exact: true });
      const search = files.getByRole("searchbox", { name: "Search by name" });
      await search.fill("unmatched-name");
      await files.getByText("No names match.").waitFor();
      await search.fill("sample-orders.csv");
      await files.getByRole("button", { name: /sample-orders\.csv/ }).click();
      const preview = page.getByRole("region", { name: "sample-orders.csv" });
      const rows = preview.getByRole("row");
      await rows.last().waitFor();
      assert.equal(await rows.count(), 4);
      assert.equal(await rows.nth(1).getByRole("cell").last().textContent(), "1.01");
      assert.equal(await preview.getByRole("link", { name: "Download" }).getAttribute("download"), "sample-orders.csv");
      await preview.getByRole("button", { name: "Back to files" }).click();
      const result = files.getByRole("button", { name: /sample-orders\.csv/ });
      assert.ok(await result.evaluate(el => el === document.activeElement), "Back restores the search result");
      await search.fill("");
      await page.setViewportSize({ width: viewport.width, height: 480 });
      const docs = files.getByRole("button", { name: "docs", exact: true });
      await docs.click();
      const file = files.getByRole("button", { name: /sample-orders\.csv/ });
      await file.waitFor();
      await file.focus();
      await file.scrollIntoViewIfNeeded();
      const scroll = files.locator(".files-scroll");
      const before = await scroll.evaluate(el => el.scrollTop);
      assert.ok(before > 0, "The file is below the initial viewport");
      await page.keyboard.press("Enter");
      await preview.getByRole("button", { name: "Back to files" }).press("Enter");
      assert.equal(await docs.getAttribute("aria-expanded"), "true");
      assert.ok(await file.evaluate(el => el === document.activeElement));
      assert.equal(await scroll.evaluate(el => el.scrollTop), before);
      await page.getByRole("button", { name: viewport.width === 390 ? "Close files" : "Close panel", exact: true }).click();
      await files.waitFor({ state: "hidden" });
    } finally {
      await context.close();
    }
  }
}
