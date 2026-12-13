import assert from "node:assert/strict";

async function checkMenu(menu, label) {
  await menu.waitFor();
  const { left, right, top, bottom, width, height, clippedLabels } = await menu.evaluate(el => {
    const { left, right, top, bottom } = el.getBoundingClientRect();
    const clippedLabels = [...el.querySelectorAll(".choice-menu-text b")].flatMap(text => {
      const range = document.createRange();
      range.selectNodeContents(text);
      const row = text.closest("button").getBoundingClientRect();
      const clipped = [...range.getClientRects()].some(rect => rect.left < Math.max(left, row.left)
        || rect.right > Math.min(right, row.right));
      return clipped ? [text.textContent] : [];
    });
    return { left, right, top, bottom, width: innerWidth, height: innerHeight, clippedLabels };
  });
  assert.ok(left >= 0 && right <= width, `${label} spans ${left} to ${right} in a ${width}px viewport`);
  assert.ok(top >= 0 && bottom <= height, `${label} spans ${top} to ${bottom} in a ${height}px viewport`);
  assert.deepEqual(clippedLabels, [], `${label}: labels stay within their tappable rows`);
}

async function checkLocale(browser, origin, locale) {
  const context = await browser.newContext({
    viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, locale, reducedMotion: "reduce",
  });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    await page.goto(origin + "/?demo");
    await page.locator(".hpen:visible").first().tap();
    const status = page.locator(".newthread .status-line");
    const modelButton = status.locator(".model-button");
    const modeButton = status.locator(".mode-button");
    const model = status.getByRole("menu", { name: locale === "vi" ? "Mô hình" : "Model", exact: true });
    const mode = status.getByRole("menu", { name: locale === "vi" ? "Chế độ quyền" : "Permission mode", exact: true });
    const effort = locale === "vi" ? "Vừa" : "Medium";
    const plan = locale === "vi" ? "Lập kế hoạch" : "Plan";

    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await modeButton.tap();
    await checkMenu(mode, `${locale} initial permission menu`);
    await page.keyboard.press("Escape");

    await modelButton.tap();
    await checkMenu(model, `${locale} model menu`);
    await model.getByText("Haiku 5.5", { exact: true }).tap();
    assert.match(await modelButton.innerText(), /Haiku 5\.5/);
    await modelButton.tap();
    await model.getByText(locale === "vi" ? "Mức nỗ lực" : "Effort", { exact: true }).tap();
    await checkMenu(model, `${locale} expanded effort menu`);
    await model.getByText(effort, { exact: true }).tap();
    assert.ok((await modelButton.innerText()).includes(effort));

    await modeButton.tap();
    await checkMenu(mode, `${locale} permission menu after model and effort change`);
    await mode.getByText(plan, { exact: true }).tap();
    assert.equal(await modeButton.innerText(), plan);
    await modeButton.tap();
    assert.equal(await mode.getByRole("menuitemradio", { name: new RegExp(`^${plan}`) }).getAttribute("aria-checked"), "true");
  } finally {
    await context.close();
  }
}

export async function run({ browser, origin }) {
  const results = await Promise.allSettled([checkLocale(browser, origin, "en"), checkLocale(browser, origin, "vi")]);
  const failures = results.filter(result => result.status === "rejected").map(result => String(result.reason));
  assert.deepEqual(failures, []);
}
