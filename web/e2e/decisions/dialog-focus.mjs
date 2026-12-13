import assert from "node:assert/strict";
import { devices } from "playwright";
import { onSurfaces } from "../settings/pages.mjs";

async function coveredDecision(page, origin) {
  await page.goto(origin + "/s/s-notes?demo&feed");
  await page.waitForFunction(() => !!window.__afarFeed);
  await page.evaluate(() => window.__afarFeed.ask({
    kind: "command", sessionId: "s-notes", id: "covered", tool: "Bash", command: "pnpm test",
    choices: [{ id: "yes", label: "Yes" }, { id: "no", label: "No" }],
  }));
  await page.locator(".dock .choice").first().waitFor();
  const replies = () => page.evaluate(() => window.__afarFeed.answers);
  const plus = page.locator(".composer-plus");
  const switcher = page.locator(".cs-switch-button");
  await switcher.click();
  // Keyboard navigation can leave this nonmodal menu open while the composer opens its sheet.
  await plus.press("ArrowDown");
  const slash = page.getByRole("menuitem", { name: /Slash commands/i });
  await slash.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Commands", exact: true });
  const close = dialog.getByRole("button", { name: "Close", exact: true });
  await close.waitFor();
  const movedInside = await dialog.evaluate(el => el.contains(document.activeElement));
  await close.focus();
  await page.keyboard.press("1");
  await page.keyboard.press("Enter");
  assert.deepEqual(await replies(), [], "A covered command never receives an answer");
  assert.ok(movedInside, "Opening the sheet moves focus into it");
  await dialog.waitFor({ state: "detached" });
  assert.ok(await plus.evaluate(el => el === document.activeElement), "Closing restores the composer menu button");
  await plus.press("ArrowDown");
  await slash.focus();
  await page.keyboard.press("1");
  assert.ok(await slash.evaluate(el => el === document.activeElement), "The menu keeps the digit");
  await page.keyboard.press("Enter");
  await close.focus();
  assert.equal(await switcher.getAttribute("aria-expanded"), "true");
  await page.keyboard.press("Alt+Shift+2");
  assert.equal(await page.locator(".cs-switch-name").innerText(), "DEV-LAPTOP", "The covered computer menu cannot switch sessions");
  await page.keyboard.press("Control+b");
  assert.ok(await switcher.isVisible(), "The covered sidebar keeps its state");
  await plus.focus();
  assert.ok(await close.evaluate(el => el === document.activeElement), "The covered composer is inert");
  await page.keyboard.press("Shift+Tab");
  assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)), "Reverse Tab stays in the sheet");
  await page.keyboard.press("Tab");
  assert.ok(await close.evaluate(el => el === document.activeElement), "Forward Tab wraps to Close");
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  await page.getByRole("menuitemradio", { name: /build-server/ }).focus();
  await page.keyboard.press("Alt+Shift+2");
  await page.locator(".cs-switch-name").getByText("build-server", { exact: true }).waitFor();
}

async function scanner(page, origin) {
  await page.addInitScript(userAgent => {
    // Exercise the installation instructions offered in the phone browser.
    Object.defineProperty(navigator, "userAgent", { get: () => userAgent });
    if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("No camera", "NotFoundError"); };
  }, devices["iPhone 13"].userAgent);
  await page.goto(origin + "/settings?demo");
  const pair = page.getByRole("button", { name: "Pair another computer" });
  await pair.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await dialog.locator(".scan-problem").waitFor();
  // No camera is no dead end: the pairing link pastes right here.
  await dialog.getByRole("textbox", { name: "Paste the pairing link" }).waitFor();
  await dialog.getByRole("button", { name: "Pair with this link" }).waitFor();
  for (const key of ["Shift+Tab", "Tab", "Tab", "Tab"]) {
    await page.keyboard.press(key);
    assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)), "Focus stays inside the scanner");
  }
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  assert.ok(await pair.evaluate(el => el === document.activeElement), "Closing restores Pair another computer");

  const install = page.getByRole("button", { name: /^Add to Home Screen/ });
  await install.press("Enter");
  const instructions = page.getByRole("dialog", { name: "Add Afar to the Home Screen" });
  const done = instructions.getByRole("button", { name: "Got it" });
  await done.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await instructions.waitFor({ state: "detached" });
  assert.equal(await page.getByRole("dialog").count(), 0, "Tab and Enter cannot open Language behind Install");
  assert.ok(await install.evaluate(el => el === document.activeElement));
  await page.waitForFunction(() => !history.state?.sheet);
}

async function nestedSheets(page, origin) {
  await page.setViewportSize({ width: 1010, height: 800 });
  await page.goto(origin + "/s/s-landing?demo");
  await page.getByRole("button", { name: "Files", exact: true }).click();
  await page.locator(".files-pane").waitFor();
  const opener = page.locator(".thread-title");
  await opener.press("Enter");
  const session = page.getByRole("dialog");
  const sessionName = await session.getAttribute("aria-label");
  const closeSession = session.getByRole("button", { name: "Close", exact: true });
  await closeSession.focus();
  // The side pane becomes a second sheet when the window narrows.
  await page.setViewportSize({ width: 390, height: 844 });
  const files = page.getByRole("dialog", { name: "Files", exact: true });
  await files.waitFor();
  const layers = await page.locator(".sheet").evaluateAll(sheets => sheets.map(el => ({ name: el.getAttribute("aria-label"), inert: !!el.closest("[inert]") })));
  assert.deepEqual(layers, [{ name: sessionName, inert: true }, { name: "Files", inert: false }]);
  await page.keyboard.press("Shift+Tab");
  assert.ok(await files.evaluate(el => el.contains(document.activeElement)));
  await page.keyboard.press("Escape");
  await files.waitFor({ state: "detached" });
  assert.equal(await session.getAttribute("aria-label"), sessionName);
  assert.ok(await closeSession.evaluate(el => el === document.activeElement), "Escape restores the previous sheet");
  await page.keyboard.press("Escape");
  await session.waitFor({ state: "detached" });
  assert.ok(await opener.evaluate(el => el === document.activeElement), "Closing the last sheet restores the thread");
}

export async function run(options) {
  await onSurfaces(options, async (page, phone) => {
    if (!phone) return coveredDecision(page, options.origin);
    await scanner(page, options.origin);
    await nestedSheets(page, options.origin);
  });
}
