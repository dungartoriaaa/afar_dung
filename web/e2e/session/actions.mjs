import assert from "node:assert/strict";

export async function run({ browser, origin }) {
  for (const desktop of [false, true]) {
    const context = await browser.newContext({
      viewport: desktop ? { width: 1440, height: 900 } : { width: 375, height: 812 },
      colorScheme: desktop ? "light" : "dark",
    });
    try {
      const page = await context.newPage();
      await page.goto(origin + "/?demo&archive&feed");
      if (!desktop) await page.getByRole("button", { name: "Search sessions" }).click();
      const search = page.getByRole("searchbox");
      const row = title => page.locator(desktop ? ".side-row" : ".hrow:not(.need)").filter({ hasText: title });
      const menuRole = desktop ? "menuitem" : "button";
      const actions = async title => {
        await search.fill(title);
        const target = row(title);
        await target.waitFor();
        if (desktop) {
          await target.hover();
          await page.getByRole("button", { name: "More for " + title, exact: true }).click();
        } else {
          await target.press("Shift+F10");
        }
      };
      const deleteFromMenu = async title => {
        await page.getByRole(menuRole, { name: "Delete", exact: true }).click();
        const confirmation = page.getByRole("alertdialog", { name: "Delete this session?" });
        assert.match(await confirmation.innerText(), /This cannot be undone/);
        assert.ok((await confirmation.innerText()).includes(title));
        return confirmation;
      };
      const erase = async title => {
        await actions(title);
        return deleteFromMenu(title);
      };

      const original = "Release notes 0.4";
      const renamed = "Revised release notes";
      await actions(original);
      await page.getByRole(menuRole, { name: "Rename", exact: true }).click();
      const field = page.getByRole("textbox", { name: "New name for " + original });
      await field.fill(renamed);
      // A live session update refreshes the sidebar while a person is typing.
      if (desktop) {
        await page.evaluate(() => window.__afarFeed.session("s-landing", { activity: "Editing another file" }));
        assert.equal(await field.inputValue(), renamed, "Refreshing the sidebar must preserve the rename draft");
      }
      await field.press("Enter");
      await search.fill(renamed);
      await row(renamed).waitFor();
      await search.fill(original);
      await row(original).waitFor({ state: "hidden" });

      const cancel = await erase(renamed);
      const entryCount = await page.evaluate(() => history.length);
      if (!desktop) {
        // Hold the browser's real Back traversal until the person has reopened the row.
        await page.evaluate(() => {
          const back = history.back.bind(history);
          history.back = () => {
            history.back = back;
            window.finishSheetBack = () => new Promise(resolve => {
              addEventListener("popstate", () => resolve(), { once: true });
              back();
            });
          };
        });
      }
      await cancel.getByRole("button", { name: "Cancel" }).click();
      assert.ok(await row(renamed).isVisible());
      if (desktop) {
        await actions(renamed);
      } else {
        await page.waitForFunction(() => typeof window.finishSheetBack === "function");
        await row(renamed).click({ delay: 650 });
        const sheet = page.getByRole("dialog", { name: "Session actions" });
        await sheet.waitFor();
        await page.evaluate(() => window.finishSheetBack());
        assert.ok(await sheet.isVisible(), "An earlier Cancel must not dismiss a newly opened sheet");
        assert.equal(await page.evaluate(() => history.length), entryCount, "The reopened sheet replaces the old entry");
        const handle = sheet.locator(".sheet-handle");
        const bounds = await handle.boundingBox();
        const x = bounds.x + bounds.width / 2;
        const y = bounds.y + bounds.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x, y + 14, { steps: 4 });
        assert.ok(await sheet.evaluate(el => !!el.style.translate), "the sheet follows its grabber");
        await page.mouse.up();
        assert.ok(await sheet.isVisible(), "a short drag settles without closing the sheet");
        const home = page.url();
        await page.evaluate(() => history.back());
        await sheet.waitFor({ state: "hidden" });
        assert.equal(page.url(), home);
        assert.ok(!(await page.evaluate(() => history.state?.sheet)), "One Back returns to the home list");
        await actions(renamed);
      }
      const confirmed = await deleteFromMenu(renamed);
      await confirmed.getByRole("button", { name: "Delete" }).click();
      await confirmed.waitFor({ state: "hidden" });
      await row(renamed).waitFor({ state: "hidden" });

      const archived = "Dark mode for the docs";
      const dialog = await erase(archived);
      await dialog.getByRole("button", { name: "Delete" }).click();
      await dialog.getByText(/Confirm on DEV-LAPTOP/).waitFor();
      assert.ok(await dialog.getByRole("button", { name: "Deleting…" }).isDisabled());
      await dialog.getByText("Claude Desktop could not delete it, so it archived it instead.").waitFor();
      await dialog.getByRole("button", { name: "Close" }).click();
      await row(archived).waitFor({ state: "hidden" });

      // Restoring in the Archived sheet says so at its top: nothing covers the next Restore button.
      if (desktop) await search.fill("");
      else await page.getByRole("button", { name: "Close search" }).click();
      await page.getByRole("button", { name: "Archived", exact: true }).click();
      const sheet = page.getByRole("dialog", { name: "Archived" });
      const restoreFirst = sheet.getByRole("button", { name: "Restore Spike: offline cache for the docs" });
      await restoreFirst.click();
      await sheet.locator(".sa-archived-done").waitFor();
      assert.equal(await page.locator(".sa-notice").count(), 0, "no line at the foot of the screen over the sheet");
      const next = sheet.getByRole("button", { name: "Restore Try the new checkout flow" });
      const hit = await next.evaluate(el => {
        const box = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
      });
      assert.ok(hit, "the next Restore button takes a tap at its centre");
    } finally {
      await context.close();
    }
  }
}
