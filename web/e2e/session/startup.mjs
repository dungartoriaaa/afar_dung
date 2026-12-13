import assert from "node:assert/strict";

export async function run({ browser, origin }) {
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await desktop.newPage();
    await page.goto(origin);
    await page.getByRole("button", { name: "Pair with a link" }).click();
    await page.getByRole("textbox", { name: "Paste the pairing link" }).waitFor();
    assert.equal(await page.locator(".phone-help .qr").count(), 0, "A phone cannot open this loopback address");
  } finally {
    await desktop.close();
  }

  for (const silent of [0, 1, 99]) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    try {
      await context.addInitScript(count => {
        if (sessionStorage.getItem("e2e-storage-available")) return;
        const open = indexedDB.open.bind(indexedDB);
        indexedDB.open = (...args) => count-- > 0 ? {} : open(...args);
      }, silent);
      const page = await context.newPage();
      await page.goto(origin);
      const states = [];
      // Keep the original nine-second observation. Sampling permits one empty frame at a document reload.
      for (let i = 0; i <= 18; i++) {
        states.push(await page.evaluate(() => ({
          text: document.querySelector("#root")?.innerText.trim() ?? "",
          welcome: !!document.querySelector(".welcome"),
        })).catch(error => {
          if (!/execution context was destroyed|due to navigation/i.test(error.message)) throw error;
          return { text: "", welcome: false };
        }));
        if (i < 18) await page.waitForTimeout(500);
      }
      const last = states.at(-1);
      assert.ok(states.slice(5).filter(state => !state.text).length <= (silent === 99 ? 1 : 0),
        `Unanswered opens: ${silent}; sampled root: ${states.map(s => s.text.slice(0, 18) || "(blank)").join(" | ")}`);
      if (silent === 99) {
        assert.match(last.text, /Reconnecting|Try again/);
        assert.ok(states.every(state => !state.welcome), "Unreadable storage must never offer pairing");
        const retry = page.getByRole("button", { name: "Try again" });
        await retry.waitFor({ timeout: 18000 });
        await page.evaluate(() => sessionStorage.setItem("e2e-storage-available", "1"));
        await retry.click();
        await page.locator(".welcome").waitFor();
      } else {
        assert.ok(last.welcome);
        assert.match(last.text.replace(/\s+/g, " "), /afar English/);
        if (silent === 1) assert.ok(states.some(state => /Reconnecting/.test(state.text)));
      }
    } finally {
      await context.close();
    }
  }
}
