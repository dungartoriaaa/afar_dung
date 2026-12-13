import assert from "node:assert/strict";
import { phone, withPage } from "../turn/pages.mjs";

export async function run({ browser, origin }) {
  await withPage(browser, origin, phone, "/s/s-notes?demo", async page => {
    await page.locator(".thread-title").click();
    const sheet = page.getByRole("dialog");
    const model = sheet.getByRole("button", { name: /^Model / });
    const before = await model.innerText();
    await model.click();
    const group = sheet.getByRole("radiogroup", { name: "Model" });
    const checked = group.getByRole("radio", { checked: true });
    const stops = group.locator('[role="radio"][tabindex="0"]');
    await checked.focus();
    const initial = await checked.innerText();
    assert.equal(await stops.count(), 1);
    await page.keyboard.press("ArrowDown");
    assert.notEqual(await checked.innerText(), initial);
    assert.ok(await checked.evaluate(el => el === document.activeElement && el.tabIndex === 0));
    await page.keyboard.press("ArrowLeft");
    assert.equal(await checked.innerText(), initial);
    await page.keyboard.press("ArrowRight");
    assert.equal(await model.innerText(), before);
    const next = await checked.locator(".choice-text").evaluate(el => el.firstChild.textContent.trim());
    await page.keyboard.press("Enter");
    await group.waitFor({ state: "detached" });
    assert.ok((await model.innerText()).includes(next));
    await model.click();
    assert.ok((await checked.innerText()).includes(next));
  });
}
