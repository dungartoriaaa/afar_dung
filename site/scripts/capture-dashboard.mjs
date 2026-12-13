// Takes the pictures of the Accounts page in Afar's dashboard (core/dashboard),
// headless, in both themes, with made-up accounts in place of the computer's.
// The dashboard speaks English only.
//
//   pnpm --filter @afar/site capture:dashboard
//
// Look at every image before committing it. The build never runs this script.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { toWebp } from "./webp.mjs";

const SITE = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DASHBOARD = resolve(SITE, "../core/dashboard");
const { chromium } = createRequire(resolve(SITE, "../web/package.json"))("playwright");

const ORIGIN = "http://dashboard.example";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
/** A computer's window, ending under a whole row of Move sessions; and a narrow one for phones, from the first card on. */
const VIEWS = {
  "dashboard-accounts": { viewport: { width: 1240, height: 797 }, scale: 1.5, from: "#accounts" },
  "dashboard-accounts-narrow": { viewport: { width: 400, height: 560 }, scale: 2, from: "[data-account=default]" },
};

const ago = minutes => Date.now() - minutes * 60_000;
const live = (sessionId, title, folder) => ({ sessionId, title, folder });
const account = fields => ({ isOrganization: false, isDefault: false, isCurrent: false, isWaiting: false, isPreferred: false, live: [], ...fields });

/** What the Afar mod would answer, with the demo names the phone app uses. */
const ANSWERS = {
  "accounts.board": {
    desktop: { email: "me@example.com", live: [live("s-pricing", "Check the pricing page", "~/code/site")] },
    accounts: [
      account({ id: "default", label: "Personal", folder: "~/.claude", email: "me@example.com", isDefault: true, isCurrent: true,
        live: [live("s-landing", "Landing page copy", "~/code/site")] }),
      account({ id: "work", label: "Work", folder: "~/.claude-profiles/work", email: "dev@northwind.example", organization: "Northwind Studio",
        isOrganization: true, isPreferred: true, live: [live("s-checkout", "Fix checkout rounding", "~/code/shop-api"), live("s-notes", "Release notes 0.4", "~/code/tools")] }),
    ],
  },
  "accounts.movable": {
    sessions: [
      { sessionId: "s-checkout", title: "Fix checkout rounding", folder: "~/code/shop-api", from: "work", isLive: true, canStop: true, usedAt: ago(1) },
      { sessionId: "s-pricing", title: "Check the pricing page", folder: "~/code/site", from: "desktop", isLive: true, canStop: false, usedAt: ago(2) },
      { sessionId: "s-landing", title: "Landing page copy", folder: "~/code/site", from: "default", isLive: true, canStop: true, usedAt: ago(4) },
      { sessionId: "s-notes", title: "Release notes 0.4", folder: "~/code/tools", from: "work", isLive: true, canStop: true, usedAt: ago(12) },
      { sessionId: "s-photos", title: "Rename the holiday photos", folder: "~/photos", from: "default", isLive: false, canStop: false, usedAt: ago(190) },
    ],
  },
  "accounts.moves": { rows: [], isRunning: false },
};

const browser = await chromium.launch({ headless: true });
const converter = await (await browser.newContext()).newPage();
try {
  for (const [name, { viewport, scale, from }] of Object.entries(VIEWS)) {
    for (const colorScheme of ["light", "dark"]) {
      const context = await browser.newContext({ viewport, deviceScaleFactor: scale, colorScheme, reducedMotion: "reduce" });
      const page = await context.newPage();
      await page.route(`${ORIGIN}/**`, route => {
        const { pathname } = new URL(route.request().url());
        if (pathname === "/session") return route.fulfill({ json: { session: "demo" } });
        if (pathname.startsWith("/api/")) return route.fulfill({ json: ANSWERS[pathname.slice(5)] ?? {} });
        const file = join(DASHBOARD, pathname === "/" ? "index.html" : pathname);
        return route.fulfill({ contentType: TYPES[extname(file)], body: readFileSync(file) });
      });
      await page.goto(`${ORIGIN}/#t=demo`);
      await page.locator("[data-account=work]").waitFor();
      await page.locator(".side a[href='#accounts']").click();
      await page.waitForTimeout(700);
      await page.locator(from).evaluate(node => scrollTo(0, node.getBoundingClientRect().top + scrollY - 10));
      await page.waitForTimeout(500);
      const webp = await toWebp(converter, await page.screenshot({ type: "png" }));
      writeFileSync(join(SITE, `media/screens/${name}-${colorScheme}.webp`), webp);
      console.log(`${name}-${colorScheme}.webp  ${Math.round(webp.length / 1024)} KB`);
      await context.close();
    }
  }
} finally {
  await browser.close();
}
