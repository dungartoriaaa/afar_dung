import assert from "node:assert/strict";
import { action, box, desktop, phone, sent, withPage } from "./pages.mjs";

const thread = "/s/s-notes?demo";

async function imeEnter(input, flags) {
  await input.evaluate((el, flags) => el.dispatchEvent(new KeyboardEvent("keydown", {
    key: "Enter", bubbles: true, cancelable: true, ...flags,
  })), flags);
}

async function slash(page) {
  const input = box(page);
  const options = page.getByRole("listbox").getByRole("option");
  await input.fill("/");
  await options.first().waitFor();
  assert.deepEqual(await options.locator("b").allTextContents(), ["compact", "review", "context", "deploy-preview"]);
  await input.fill("/co");
  const list = page.getByRole("listbox");
  const active = async name => {
    const option = options.filter({ has: page.getByText(name, { exact: true }) });
    assert.equal(await option.getAttribute("aria-selected"), "true");
    assert.ok(await option.getAttribute("id"));
    assert.equal(await input.getAttribute("aria-activedescendant"), await option.getAttribute("id"));
    assert.equal(await input.getAttribute("aria-controls"), await list.getAttribute("id"));
    assert.ok(await input.evaluate(el => el === document.activeElement));
  };
  await active("compact");
  await input.press("ArrowDown");
  await active("context");
  await input.press("ArrowUp");
  await active("compact");
  await input.press("ArrowDown");
  await input.press("Enter");
  assert.equal(await input.inputValue(), "/context ");
  await input.fill("/co");
  await input.press("Tab");
  assert.equal(await input.inputValue(), "/compact ");
  await input.fill("/co");
  await input.press("Escape");
  assert.equal(await input.inputValue(), "/co");
  assert.equal(await options.count(), 0);
  assert.equal(await input.getAttribute("aria-activedescendant"), null);
  await input.fill("/comp");
  assert.deepEqual(await options.locator("b").allTextContents(), ["compact"]);
  await options.getByRole("button").click();
  assert.equal(await input.inputValue(), "/compact ");
  assert.equal(await options.count(), 0);
  await input.fill("path/to");
  assert.equal(await options.count(), 0);
  await input.fill("");
}

async function lastSent(page, text) {
  await page.waitForFunction(text => [...document.querySelectorAll(".row-user:not(.queued-row) .bubble")].at(-1)?.textContent === text, text);
  assert.equal(await sent(page).last().textContent(), text);
}

export async function run({ browser, origin }) {
  await withPage(browser, origin, phone, thread, async page => {
    const input = box(page);
    await sent(page).last().waitFor();
    assert.equal(await input.getAttribute("enterkeyhint"), "enter");
    await slash(page);
    await input.tap();
    await input.fill("line one");
    await input.press("Enter");
    await input.pressSequentially("line two");
    assert.equal(await input.inputValue(), "line one\nline two");
    assert.equal(await sent(page).filter({ hasText: "line one" }).count(), 0);
    await imeEnter(input, { isComposing: true });
    assert.equal(await input.inputValue(), "line one\nline two");
    await action(page, "Send").tap();
    await lastSent(page, "line one\nline two");

    await input.fill(Array.from({ length: 30 }, (_, i) => "row " + i).join("\n"));
    const size = await input.evaluate(el => ({
      height: el.getBoundingClientRect().height, scroll: el.scrollHeight, client: el.clientHeight, window: innerHeight,
    }));
    assert.ok(size.height <= size.window * 0.41 && size.height >= size.window * 0.3, JSON.stringify(size));
    assert.ok(size.scroll > size.client);
  });

  await withPage(browser, origin, desktop, thread, async page => {
    const input = box(page);
    assert.equal(await input.getAttribute("enterkeyhint"), "send");
    await slash(page);
    await input.fill("first");
    await input.press("Shift+Enter");
    await input.pressSequentially("second");
    assert.equal(await input.inputValue(), "first\nsecond");
    await imeEnter(input, { keyCode: 229 });
    assert.equal(await input.inputValue(), "first\nsecond");
    await input.press("Enter");
    await lastSent(page, "first\nsecond");

    await page.goto(origin + "/settings?demo");
    const toggle = page.getByRole("switch", { name: "Enter sends the message" });
    assert.equal(await toggle.getAttribute("aria-checked"), "true");
    await toggle.click();
    await page.goto(origin + thread);
    await input.fill("draft");
    await input.press("Enter");
    await input.pressSequentially("more");
    assert.equal(await input.inputValue(), "draft\nmore");
    await input.press("Control+Enter");
    await lastSent(page, "draft\nmore");
    assert.equal(await page.evaluate(() => localStorage.getItem("afar.enterSends")), "off");
  });
}
