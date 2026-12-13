import assert from "node:assert/strict";

export const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, colorScheme: "dark" };
export const desktop = { viewport: { width: 1440, height: 900 }, colorScheme: "light" };

export async function withPage(browser, origin, options, path, test) {
  const context = await browser.newContext({ locale: "en-US", serviceWorkers: "block", ...options });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    if (path) await page.goto(origin + path);
    await test(page);
    assert.deepEqual(errors, [], "uncaught errors in the turn");
  } finally {
    await context.close();
  }
}

export const box = page => page.getByRole("textbox", { name: "Message Claude" });
export const sent = page => page.locator(".row-user:not(.queued-row) .bubble");
export const action = (page, name) => page.getByRole("button", { name, exact: true });

export async function startLanding(page, origin) {
  await page.clock.install({ time: new Date("2030-01-01T00:00:00Z") });
  await page.clock.pauseAt(new Date("2030-01-01T00:01:00Z"));
  await page.goto(origin + "/s/s-landing?demo");
  await action(page, "Stop current turn").waitFor();
}
