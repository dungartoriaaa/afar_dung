// From the scratch Playwright installation used by record-demo.mjs, run this file with node --test after building web.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { preview } from "vite";

const { chromium } = createRequire(resolve("package.json"))("playwright");
let server, browser, origin;
before(async () => {
  server = await preview({ root: fileURLToPath(new URL("../", import.meta.url)), preview: { host: "127.0.0.1", port: 0 } });
  origin = "http://127.0.0.1:" + server.httpServer.address().port;
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  await server?.close();
});

async function home(t) {
  const page = await browser.newPage({ viewport: { width: 320, height: 740 }, serviceWorkers: "block" });
  t.after(() => page.close());
  await page.goto(origin + "/?demo");
  await page.locator(".start-project").waitFor();
  return page;
}

test("keyboard focus stays on Home until the new session action is activated", async t => {
  const page = await home(t);
  await page.locator(".start-plus").focus();
  await page.keyboard.press("Tab");
  assert.equal(new URL(page.url()).pathname, "/");
  await page.keyboard.press("Enter");
  await page.waitForURL(url => url.pathname === "/new");
  assert.equal(await page.locator(".start-field textarea").evaluate(el => el === document.activeElement), true);
});

test("the home editor keeps a photo while it is being decoded", async t => {
  const page = await home(t);
  await page.evaluate(() => {
    HTMLImageElement.prototype.decode = () => new Promise(() => {});
  });
  await page.locator('input[type=file][accept*="image"]').setInputFiles({
    name: "photo.png", mimeType: "image/png", buffer: Buffer.from("fixture"),
  });
  await page.locator(".start-field textarea").focus();
  assert.equal(new URL(page.url()).pathname, "/");
});

test("a permission menu focuses the current mode when earlier choices are disabled", async t => {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, serviceWorkers: "block" });
  t.after(() => page.close());
  await page.goto(origin + "/s/s-checkout?demo&feed");
  await page.waitForFunction(() => !!window.__afarFeed);
  await page.evaluate(() => window.__afarFeed.session("s-checkout", { surface: "cli", permissionMode: "acceptEdits" }));
  await page.getByRole("button", { name: "Accept edits" }).click();
  const selected = page.getByRole("menuitemradio", { checked: true });
  assert.equal(await selected.evaluate(el => el === document.activeElement), true);
});

test("the wide thread footer confirms wider modes from both a click and a number key", async t => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 980 }, serviceWorkers: "block" });
  t.after(() => page.close());
  await page.goto(origin + "/s/s-landing?demo");
  const footer = page.locator(".status-line .mode-button");
  await footer.click();
  await page.getByRole("menuitemradio", { name: /^Auto / }).click();
  const hold = page.locator(".choice-menu .mode-confirm .hold");
  assert.equal(await hold.count(), 1);
  await hold.click();
  assert.equal((await footer.textContent()).trim(), "Accept edits");
  // Leaving the session before releasing a hold must discard the unfinished confirmation.
  await page.clock.install();
  await hold.focus();
  await page.keyboard.down("Space");
  await page.locator('a[href^="/s/s-checkout?"]').first().press("Enter");
  await page.keyboard.up("Space");
  await page.waitForURL(url => url.pathname === "/s/s-checkout");
  await page.clock.fastForward(1000);
  await page.locator('a[href^="/s/s-landing?"]').first().press("Enter");
  await page.waitForURL(url => url.pathname === "/s/s-landing");
  assert.equal((await footer.textContent()).trim(), "Accept edits");
  await footer.click();
  await page.keyboard.press("Escape");
  await footer.click();
  await page.keyboard.press("1");
  assert.equal(await hold.count(), 1);
  await hold.focus();
  await page.keyboard.down("Space");
  await hold.waitFor({ state: "detached" });
  await page.keyboard.up("Space");
  assert.equal((await footer.textContent()).trim(), "Auto");
  await footer.click();
  await page.getByRole("menuitemradio", { name: /^Plan / }).click();
  assert.equal((await footer.textContent()).trim(), "Plan");
});

test("a wider desktop home pick reaches its draft and the following draft returns to the default", async t => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 980 }, serviceWorkers: "block" });
  t.after(() => page.close());
  await page.goto(origin + "/?demo");
  const mode = page.locator(".desk-start .mode-button");
  await mode.click();
  await page.getByRole("menuitemradio", { name: /^Auto / }).click();
  await page.locator(".desk-start textarea").fill("Check this draft");
  await page.locator(".desk-start textarea").press("Enter");
  const first = page.locator(".newthread .mode-button");
  assert.equal((await first.textContent()).trim(), "Auto");
  await page.goto(origin + "/?demo");
  await mode.click();
  assert.match(await page.getByRole("menuitemradio", { checked: true }).textContent(), /^Manual/);
});

test("an open plan sheet drops expired meters without waiting for a new computer reading", async t => {
  const page = await home(t);
  await page.clock.install();
  await page.locator("button.hbar-title").click();
  assert.equal(await page.getByRole("meter").count(), 2);
  await page.clock.fastForward(96 * 60_000);
  assert.equal(await page.getByRole("meter").count(), 1);
  await page.clock.fastForward(4 * 24 * 60 * 60_000);
  assert.equal(await page.getByRole("group", { name: "Usage limits" }).count(), 0);
  assert.equal(await page.getByRole("meter").count(), 0);
});
