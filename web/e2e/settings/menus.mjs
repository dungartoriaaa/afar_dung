import assert from "node:assert/strict";
import { onSurfaces, pickFolder } from "./pages.mjs";

// A running phone session has a settings sheet. The new-session page on either
// viewport and a running desktop session put their menus under the composer.
function settings(page, sheet = false) {
  const scope = sheet ? page.getByRole("dialog") : page.locator(".status-line");
  const row = name => sheet
    ? scope.getByRole("button", { name: new RegExp("^" + name + " ") })
    : scope.locator(name === "Permission mode" ? ".mode-button" : ".model-button");
  const choice = name => scope.getByRole(sheet ? "radio" : "menuitemradio", { name });
  async function open(name) {
    await row(name).click();
    if (!sheet && name === "Effort") await scope.getByRole("menuitem", { name: /^Effort/ }).click();
  }
  return { row, choice, open, scope };
}

async function selectModelAndEffort(controls) {
  await controls.open("Model");
  await controls.choice(/^Default \(recommended\).*Opus 5.5/i).waitFor();
  await controls.scope.getByText("More models", { exact: true }).waitFor();
  await controls.choice(/^Haiku 5\.5/).click();
  assert.match(await controls.row("Model").innerText(), /Haiku 5\.5/);
  await controls.open("Effort");
  await controls.choice(/^Medium$/).click();
  assert.match(await controls.row("Effort").innerText(), /Medium/);
}

async function startWithSettings(page, origin, phone) {
  await page.goto(origin + "/?demo");
  const draft = "Read the release notes.";
  const sheet = await pickFolder(page);
  await sheet.getByRole("radio", { name: /sketchbook/ }).click();
  if (phone) {
    // The folder name in the middle is a separate button. Tap the beginning of the draft field.
    await page.locator(".start-field").getByRole("button", { name: "New session in sketchbook" }).tap({ position: { x: 8, y: 20 } });
  }
  const field = page.locator(".start-field textarea:visible");
  await field.fill(draft);
  await page.locator(".start-send:visible").click();
  const trust = page.getByRole("alertdialog", { name: "Trust this folder?" });
  assert.match(await trust.innerText(), /~\/code\/sketchbook/);
  await trust.getByRole("button", { name: "Cancel" }).click();
  assert.equal(await field.inputValue(), draft, "Cancel puts the unsubmitted message back");
  const controls = settings(page);
  await controls.open("Permission mode");
  const recommended = controls.choice(/^Auto \(Recommended\)/);
  await recommended.waitFor();
  assert.ok(await recommended.isEnabled());
  assert.ok(await controls.choice(/^Bypass permissions/).isEnabled());
  await page.keyboard.press("Escape");

  await page.locator(".nt-account").click();
  const places = page.getByRole("dialog");
  const vscode = places.getByRole("listitem").filter({ hasText: "VS Code" });
  assert.ok(await vscode.isDisabled());
  assert.ok((await vscode.locator(".nt-reason").innerText()).trim().length > 0);
  await places.getByRole("listitem").filter({ hasText: "Terminal" }).first().click();
  assert.match(await page.locator(".nt-account").innerText(), /Terminal/);
  await controls.open("Permission mode");
  assert.equal(await recommended.count(), 0, "The terminal does not mark Auto as recommended");
  const bypass = controls.choice(/^Bypass permissions/);
  assert.ok(await bypass.isDisabled());
  assert.match(await bypass.innerText(), /Accept this mode once in Claude Code on the computer/);
  await controls.choice(/^Plan\b/).click();
  assert.match(await controls.row("Permission mode").innerText(), /Plan/);
  await selectModelAndEffort(controls);
  await page.locator(".start-send:visible").click();
  await trust.getByRole("button", { name: "Trust and open" }).click();
  await page.waitForURL(/\/s\/s-new-/);
  await page.locator(".thread-inner").getByText(draft, { exact: true }).first().waitFor();
  await page.locator(".thread-title .thread-dot.working, .thread-title .thread-dot.idle").waitFor({ state: "attached" });
  if (phone) await page.locator(".thread-title").click();
  const created = settings(page, phone);
  assert.match(await created.row("Model").innerText(), /Haiku 5\.5/, "The opened session uses the selected model");
  assert.match(await created.row("Effort").innerText(), /Medium/, "The opened session uses the selected effort");
  assert.match(await created.row("Permission mode").innerText(), /Plan/, "The opened session uses the selected mode");
}

async function runningMenus(page, origin, phone) {
  await page.goto(origin + "/s/s-landing?demo&feed");
  await page.locator(".thread-title .thread-dot.working").waitFor({ state: "attached" });
  if (phone) await page.locator(".thread-title").click();
  const controls = settings(page, phone);
  if (!phone) {
    const trigger = controls.row("Permission mode");
    const menu = controls.scope.getByRole("menu", { name: "Permission mode" });
    for (const key of ["Tab", "Shift+Tab", "Escape"]) {
      await trigger.click();
      await menu.getByRole("menuitemradio").first().press("End");
      await page.keyboard.press(key);
      assert.equal(await menu.count(), 0, key + " dismisses the permission menu");
      if (key === "Escape") assert.ok(await trigger.evaluate(el => el === document.activeElement));
      if (key === "Shift+Tab") assert.ok(await controls.row("Model").evaluate(el => el === document.activeElement));
    }
    await trigger.click();
    await controls.row("Model").focus();
    assert.equal(await menu.count(), 0, "Moving focus outside dismisses the menu");
    await trigger.click();
    await trigger.click();
    assert.equal(await menu.count(), 0, "Clicking the open trigger dismisses it");
  }
  await selectModelAndEffort(controls);
  await controls.open("Permission mode");
  await controls.choice(/^Auto \(Recommended\)/).waitFor();
  assert.ok(await controls.choice(/^Bypass permissions/).isEnabled());
  await controls.choice(/^Plan\b/).click();
  assert.match(await controls.row("Permission mode").innerText(), /Plan/);

  await controls.open("Permission mode");
  await controls.choice(/^Manual\b/).click();
  const confirm = controls.scope.getByRole("button", { name: /Switch to Manual/ });
  await confirm.waitFor({ timeout: 4000 });
  assert.match(await controls.row("Permission mode").innerText(), /Plan/);
  await controls.scope.getByText("Then confirm on the computer.").waitFor();
  if (phone) {
    await controls.choice(/^Manual\b/).click();
    await confirm.waitFor({ state: "hidden" });
    await controls.choice(/^Manual\b/).click();
  } else {
    await page.keyboard.press("Escape");
    await confirm.waitFor({ state: "hidden" });
    assert.ok(await controls.row("Permission mode").evaluate(el => el === document.activeElement), "Escape returns focus to the mode button");
    await controls.open("Permission mode");
    assert.equal(await controls.choice(/^Plan\b/).getAttribute("aria-checked"), "true");
    await controls.choice(/^Manual\b/).press("Enter");
    assert.ok(await confirm.evaluate(el => el === document.activeElement), "A keyboard selection reaches its separate confirmation");
  }
  if (!phone) {
    await confirm.hover();
    await page.mouse.down({ button: "right" });
    try {
      await page.waitForTimeout(800); // Keeping the context-menu button down is not a confirmation.
      assert.match(await controls.row("Permission mode").innerText(), /Plan/);
    } finally {
      await page.mouse.up({ button: "right" });
    }
  }
  await confirm.press("Space");
  assert.match(await controls.row("Permission mode").innerText(), /Plan/, "A short press leaves the mode unchanged");
  await confirm.focus();
  await page.keyboard.down("Space");
  await controls.row("Permission mode").focus();
  await page.keyboard.up("Space");
  await page.waitForTimeout(800); // A hold cancelled by lost focus must not fire after its 650ms interval.
  assert.match(await controls.row("Permission mode").innerText(), /Plan/, "Leaving the confirmation cancels the hold");

  if (!phone) {
    await confirm.waitFor({ state: "hidden" });
    await controls.open("Permission mode");
    await controls.choice(/^Manual\b/).click();
  }
  // A fresh settings offer can withdraw a mode while a person is holding.
  await confirm.focus();
  await confirm.evaluate(button => button.addEventListener("keydown", () => setTimeout(() => {
    window.__afarFeed.session("s-landing", { surface: "cli" });
  }, 0), { once: true }));
  await page.keyboard.down("Space");
  try {
    await confirm.waitFor({ state: "hidden" });
    assert.ok(await controls.choice(/^Manual\b/).isDisabled());
  } finally {
    await page.keyboard.up("Space");
  }
  await page.evaluate(() => window.__afarFeed.session("s-landing", { surface: "desktop" }));
  assert.match(await controls.row("Permission mode").innerText(), /Plan/);
  assert.equal(await confirm.count(), 0, "A renewed offer needs a fresh confirmation");
  await controls.choice(/^Manual\b/).click();
  if (!phone) await confirm.hover();
  await confirm.focus();
  await confirm.evaluate(button => {
    button.addEventListener("keydown", () => setTimeout(() => {
      const held = button.classList.contains("holding");
      const wasFocused = document.activeElement === button;
      window.__afarFeed.session("s-landing", { activity: "Reading the next file" });
      window.holdObservation = { held, wasFocused, retained: button.isConnected, focused: document.activeElement === button };
    }, 0), { once: true });
  });
  await page.keyboard.down("Space");
  try {
    await page.waitForFunction(() => window.holdObservation);
    assert.deepEqual(await page.evaluate(() => window.holdObservation),
      { held: true, wasFocused: true, retained: true, focused: true }, "Editing activity must preserve the focused hold");
    if (!phone) await page.mouse.move(2, 2);
    await controls.row("Permission mode").filter({ hasText: "Manual" }).waitFor();
    if (!phone) assert.ok(await controls.row("Permission mode").evaluate(el => el === document.activeElement), "confirming returns focus to the mode button");
  } finally {
    await page.keyboard.up("Space");
  }

  await page.goto(origin + "/s/s-checkout?demo");
  if (phone) await page.locator(".thread-title").click();
  await controls.open("Permission mode");
  const bypass = controls.choice(/^Bypass permissions/);
  assert.ok(await bypass.isDisabled());
  assert.match(await bypass.innerText(), /Only from the computer, in a session started with bypass allowed/);
  assert.equal(await controls.choice(/^Auto \(Recommended\)/).count(), 0);
  assert.ok(await controls.choice(/^Accept edits/).isDisabled());
  assert.match(await controls.choice(/^Accept edits/).innerText(), /Only the computer can switch to this mode/);
}

export async function run(options) {
  await onSurfaces(options, async (page, phone) => {
    await startWithSettings(page, options.origin, phone);
    await runningMenus(page, options.origin, phone);
  });
}
