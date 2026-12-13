// Takes the site's screenshots from the real Afar app in demo mode (`/?demo`),
// headless, in every site language and both themes, and writes them as WebP to
// site/media/screens/<name>-<lang>-<light|dark>.webp.
//
// To take them again after a change in the app's look:
//   pnpm --filter @afar/protocol build && pnpm --filter @afar/web build
//   pnpm --filter @afar/site capture                 every screen
//   pnpm --filter @afar/site capture home approve    only these
// Look at every image before committing it. The build never runs this script.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SITE = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const WEB = resolve(SITE, "../web");
const OUT = join(SITE, "media/screens");
// Playwright and the app's test server belong to the phone app; the site itself has no browser dependency.
const { chromium } = createRequire(join(WEB, "package.json"))("playwright");
const { serve } = await import(new URL("../../web/e2e/serve.mjs", import.meta.url));

const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.4, isMobile: true, hasTouch: true };
const DESKTOP = { viewport: { width: 1440, height: 900 } };
const QUALITY = 0.82;
/** One evening, so "Waiting since" and "12 min ago" read the same in every shot. */
const CLOCK = new Date("2026-12-08T18:30:00Z");
const LOCALES = { en: "en-US", vi: "vi-VN", "zh-CN": "zh-CN", ja: "ja-JP", ko: "ko-KR", es: "es-ES", "pt-BR": "pt-BR", de: "de-DE", fr: "fr-FR" };

const settle = (page, ms = 900) => page.waitForTimeout(ms);
const noSkeletons = page => page.waitForFunction(() => !document.querySelector(".skel"));

/** Each screen: the device, and how to reach it. */
const SCREENS = {
  // Every session on the computer: Needs you, Recent, Projects.
  home: { device: PHONE, async open(page) {
    await page.goto("/?demo");
    await noSkeletons(page);
  } },
  // A command waiting for a decision, with Claude Code's own three choices.
  approve: { device: PHONE, async open(page) {
    await page.goto("/s/s-checkout?demo");
    await page.locator(".dock .choice.hold").waitFor();
  } },
  // The same session after Yes: the command ran and the reply streams in.
  thread: { device: PHONE, async open(page) {
    await page.goto("/s/s-checkout?demo");
    await page.locator(".dock .choice.hold").waitFor();
    await settle(page);
    await page.locator(".dock .choice").first().click();
    await settle(page, 1600);
  } },
  // Claude in the person's Chrome: the profile, the page, the screenshots and the click.
  chrome: { device: PHONE, async open(page) {
    await page.goto("/s/s-pricing?demo&scene=chrome");
    await page.locator(".row-user").first().waitFor();
    for (const step of ["opened", "shot-monthly", "click", "shot-yearly"]) await page.evaluate(name => window.__afarDemo.step(name), step);
    await page.locator(".steps-head").last().click();
    await page.locator(".step-images img").first().waitFor();
  } },
  // The second computer of the demo, a server.
  server: { device: PHONE, async open(page) {
    await page.goto("/?demo");
    await noSkeletons(page);
    await page.getByText("build-server").first().click();
    await settle(page, 600);
    await noSkeletons(page);
  } },
  // A session on a wide screen: sidebar, conversation, environment panel.
  desktop: { device: DESKTOP, async open(page) {
    await page.goto("/s/s-checkout?demo");
    await page.locator(".dock .choice.hold").waitFor();
  } },
};

/** PNG bytes to WebP bytes, encoded by the browser itself so no image library is needed. */
async function toWebp(converter, png) {
  const url = await converter.evaluate(async ([b64, quality]) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext("2d").drawImage(img, 0, 0);
    return canvas.toDataURL("image/webp", quality);
  }, [png.toString("base64"), QUALITY]);
  return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
}

const args = process.argv.slice(2);
const distAt = args.indexOf("--dist");
const dist = distAt >= 0 ? resolve(args.splice(distAt, 2)[1]) : join(WEB, "dist");
const names = args.length ? args : Object.keys(SCREENS);
const unknown = names.filter(name => !SCREENS[name]);
if (unknown.length) throw new Error(`Unknown screens: ${unknown.join(", ")}`);

mkdirSync(OUT, { recursive: true });
const app = await serve(dist);
const browser = await chromium.launch({ headless: true });
const converter = await (await browser.newContext()).newPage();
try {
  for (const name of names) {
    for (const [lang, locale] of Object.entries(LOCALES)) {
      for (const scheme of ["light", "dark"]) {
        const { device, open } = SCREENS[name];
        const context = await browser.newContext({ ...device, baseURL: app.origin, colorScheme: scheme, reducedMotion: "reduce", locale, timezoneId: "UTC" });
        const page = await context.newPage();
        // The clock starts at CLOCK and then runs, so the app's timers still fire.
        await page.clock.install({ time: CLOCK });
        await page.clock.resume();
        await open(page);
        await settle(page);
        const webp = await toWebp(converter, await page.screenshot({ type: "png" }));
        writeFileSync(join(OUT, `${name}-${lang}-${scheme}.webp`), webp);
        console.log(`${name}-${lang}-${scheme}.webp  ${Math.round(webp.length / 1024)} KB`);
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
  await app.close();
}
