import assert from "node:assert/strict";
import { restartableHost } from "./fixtures/fault-host.mjs";

export async function run({ browser, origin, engine, builtAssets }) {
  const host = await restartableHost(origin);
  try {
    for (const viewport of [{ width: 1920, height: 1032 }, { width: 390, height: 844 }]) {
      const context = await browser.newContext({ viewport, serviceWorkers: "allow" });
      try {
        // This demo device has no OS push subscription. Windows WebKit can stall
        // inside its native lookup when the real service worker becomes ready.
        if (engine === "webkit" && process.platform === "win32") await context.addInitScript(() => {
          if (window.PushManager) PushManager.prototype.getSubscription = async () => null;
        });
        const page = await context.newPage();
        const errors = [];
        page.on("pageerror", error => errors.push(error.message));
        host.fail(undefined);
        await page.goto(`${host.origin}/?demo`);
        await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15_000 });
        await page.locator(".screen").first().waitFor({ timeout: 15_000 }).catch(async error => {
          throw new Error(`${engine} initial shell: ${(await page.locator("body").innerText()).slice(0, 200)}; ${errors.join(", ")}`, { cause: error });
        });
        const kept = await page.evaluate(async () => {
          const shell = (await caches.keys()).find(key => key.startsWith("afar-shell-"));
          return (await (await caches.open(shell)).keys()).map(request => new URL(request.url).pathname);
        });
        assert.ok(kept.length >= 20, `${engine} ${viewport.width}: installed shell kept ${kept.length} entries`);
        assert.deepEqual(builtAssets.filter(path => !kept.includes(path)), [], "every built script and stylesheet is available offline after install");
        for (const mode of ["503", "200", "502", "down", "hang"]) {
          host.fail(mode);
          const started = performance.now();
          const path = mode === "hang" ? "/s/s-notes?demo" : "/?demo";
          await page.goto(host.origin + path, { waitUntil: "domcontentloaded", timeout: 15_000 });
          await page.locator("#root .screen").first().waitFor({ timeout: 10_000 });
          assert.doesNotMatch(await page.locator("body").innerText(), /relay starting|Bad Gateway|"ok"/, mode);
          if (mode === "hang") assert.ok(performance.now() - started < 7000, "cached shell appears within 7 s during a hanging navigation");
        }
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    }

    const context = await browser.newContext({ viewport: { width: 1920, height: 1032 }, serviceWorkers: "block" });
    try {
      const page = await context.newPage();
      host.fail("chunk");
      await page.goto(`${host.origin}/?demo`);
      await page.getByText(/Reconnecting/).first().waitFor({ timeout: 15_000 });
      host.fail(undefined);
      await page.locator(".desk").waitFor({ timeout: 15_000 });
    } finally {
      await context.close();
    }
  } finally {
    await host.close();
  }
}
