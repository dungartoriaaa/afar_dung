import assert from "node:assert/strict";

export async function onSurfaces({ browser, engine }, test) {
  for (const phone of [false, true]) {
    const viewport = phone ? { width: 390, height: 844 } : { width: 1920, height: 1032 };
    const ctx = await browser.newContext({
      viewport, isMobile: phone, hasTouch: phone,
      colorScheme: phone === (engine === "webkit") ? "dark" : "light",
    });
    try {
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await test(page, phone);
      assert.deepEqual(errors, [], "No uncaught page errors");
    } catch (cause) {
      throw new Error(`${phone ? "phone" : "desktop"}: ${cause.message}`, { cause });
    } finally {
      await ctx.close();
    }
  }
}

export async function pickFolder(page) {
  await page.getByRole("button", { name: "Photos, files and folder" }).click();
  await page.getByRole("menuitem", { name: /Choose a folder/ }).click();
  return page.getByRole("dialog", { name: "Where to start" });
}
