import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, webkit } from "playwright";

export async function run({ browser, origin, engine }) {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1920, height: 1032 }]) {
    const context = await browser.newContext({ viewport, colorScheme: viewport.width === 390 ? "light" : "dark" });
    try {
      // Safari's private storage refusal is reproducible even on engines that mask private browsing.
      await context.addInitScript(() => {
        navigator.storage.getDirectory = () => Promise.reject(new DOMException("Unknown transient reason", "UnknownError"));
      });
      const page = await context.newPage();
      await page.goto(origin);
      const note = page.locator(".private-note");
      await note.waitFor();
      assert.match(await note.innerText(), /\/afar pair link/);
      const settings = await context.newPage();
      await settings.goto(origin + "/settings?demo");
      await settings.getByText("This pairing is forgotten when the private tab closes.").waitFor();
    } finally {
      await context.close();
    }
  }

  const profile = await mkdtemp(join(tmpdir(), "afar-e2e-profile-"));
  try {
    const context = await ({ chromium, webkit })[engine].launchPersistentContext(profile, {
      headless: true, viewport: { width: 390, height: 844 }, serviceWorkers: "block",
    });
    try {
      await context.route(url => /^https?:$/.test(url.protocol) && url.origin !== origin, route => route.abort());
      await context.routeWebSocket(/.*/, socket => socket.close());
      const page = await context.newPage();
      await page.goto(origin);
      await page.locator(".welcome").waitFor();
      await page.evaluate(async () => {
        await navigator.storage.getDirectory?.();
        await navigator.storage.estimate?.();
      });
      // Preserve the original observation window for this negative assertion.
      await page.waitForTimeout(1000);
      assert.equal(await page.locator(".private-note").count(), 0, "A normal profile keeps its pairing");
    } finally {
      await context.close();
    }
  } finally {
    await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  }
}
