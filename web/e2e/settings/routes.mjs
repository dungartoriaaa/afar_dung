import assert from "node:assert/strict";
import { onSurfaces } from "./pages.mjs";

async function switchDuringStartup(page, origin) {
  for (const reply of [{ sessionId: "laptop-only" }, { reason: "not-trusted" }]) {
    await page.goto(origin + "/?demo&feed");
    await page.locator(".start-project").waitFor();
    await page.evaluate(() => {
      localStorage.setItem("afar.lastRoute", JSON.stringify({ "build-server": "s-notes" }));
      window.__afarFeed.nextStart(new Promise(resolve => { window.replyToLaptop = resolve; }));
    });
    await page.locator(".desk-start textarea").fill("Review the project");
    await page.locator(".start-send").click();
    await page.locator(".nt-sent .starting-line").waitFor();
    await page.locator(".cs-switch-button").click();
    await page.getByRole("menuitemradio", { name: /build-server/ }).click();
    await page.locator(".cs-switch-name").getByText("build-server", { exact: true }).waitFor();
    const routes = await page.evaluate(async result => {
      const before = location.pathname;
      window.replyToLaptop(result);
      await Promise.resolve();
      return [before, location.pathname];
    }, reply);
    assert.deepEqual(routes, ["/s/s-notes", "/s/s-notes"], "The server keeps its remembered thread after the laptop replies");
    await page.locator(".thread-title b").waitFor();
    assert.equal(await page.locator(".cs-switch-name").innerText(), "build-server");
    assert.equal(await page.locator(".newthread").count(), 0);
  }
}

export async function run(options) {
  const { origin } = options;
  await onSurfaces(options, async (page, phone) => {
    if (!phone) await switchDuringStartup(page, origin);
    // The app may replace the root with the remembered thread before WebKit emits load.
    // Start at the committed document; each case waits for its final route and visible content.
    const go = path => page.goto(origin + path + "?demo", { waitUntil: "commit" });
    const at = path => page.waitForURL(url => url.pathname === path, { timeout: 15000 });
    const title = page.locator(".thread-title b");
    const home = page.locator(phone ? ".screen.home .hrow" : ".side-row");
    if (phone) {
      await go("/s/s-notes");
      await title.waitFor();
      await at("/s/s-notes");
      // WebKit reports an unfinished lazy import as a preload error during departure.
      // Deliver that event in the same lifecycle window, independent of asset cache speed.
      await page.evaluate(() => addEventListener("beforeunload", () => {
        dispatchEvent(new Event("vite:preloadError", { cancelable: true }));
      }, { once: true }));
      await go("/");
      await home.first().waitFor();
      assert.equal(await page.evaluate(() => sessionStorage.getItem("afar.staleBuildReload")), null,
        "An import cancelled by departure does not reload the outgoing thread");
      await page.waitForTimeout(300); // Allow the desktop-only restore to run if it regresses on phones.
      assert.equal(new URL(page.url()).pathname, "/");
      await page.reload();
      await home.first().waitFor();
      await at("/");
    } else {
      await go("/");
      await page.locator(".side-row[href*='s-notes']").click();
      await at("/s/s-notes");
      await go("/");
      await at("/s/s-notes");
      await title.waitFor();
      assert.ok(await home.count() > 3, "The restored desktop thread retains its sidebar sessions");
      await page.reload();
      await title.waitFor();
      await at("/s/s-notes");
      await go("/s/s-pricing");
      await title.waitFor();
      await at("/s/s-pricing");
      await go("/");
      await at("/s/s-pricing");
      await page.locator(".side-new").click();
      await at("/");
      await page.reload();
      await page.locator(".desk-start").waitFor();
      await home.first().waitFor();
      await page.waitForTimeout(300);
      assert.equal(new URL(page.url()).pathname, "/");
    }
    await go("/s/c-cache");
    await title.waitFor();
    await page.locator(".thread-inner").getByText(/Product images now go through the CDN/).waitFor();
    // A closed session stays readable through the stale-session fallback window.
    await page.waitForTimeout(1500);
    assert.equal(new URL(page.url()).pathname, "/s/c-cache");

    await go("/s/s-gone-long-ago");
    await at("/");
    await home.first().waitFor();
    assert.ok((await page.locator("#root").innerText()).trim());
    if (phone) {
      await page.goBack({ waitUntil: "commit" });
      await at("/s/c-cache");
      await title.waitFor();
      // A restored document must still recover from a real stale chunk.
      await Promise.all([
        page.waitForEvent("domcontentloaded"),
        page.evaluate(() => { dispatchEvent(new Event("vite:preloadError", { cancelable: true })); }),
      ]);
      await title.waitFor();
      assert.ok(Number(await page.evaluate(() => sessionStorage.getItem("afar.staleBuildReload"))) > 0);
      return;
    }
    await go("/");
    await page.locator(".desk-start").waitFor();
    await home.first().waitFor();
    await page.waitForTimeout(400);
    assert.equal(new URL(page.url()).pathname, "/");

    // Stay on the unknown deep link while the demo computer spends two seconds reading its list.
    await page.goto(origin + "/s/s-gone-long-ago?demo&slow=2000");
    await page.waitForTimeout(1000);
    assert.equal(new URL(page.url()).pathname, "/s/s-gone-long-ago");
    await at("/");
    await home.first().waitFor();
    assert.ok((await page.locator("#root").innerText()).trim());
    const manifest = await page.evaluate(() => fetch("/manifest.webmanifest").then(reply => reply.json()));
    assert.equal(manifest.scope, "/");
    assert.equal(manifest.start_url, "/");
  });
}
