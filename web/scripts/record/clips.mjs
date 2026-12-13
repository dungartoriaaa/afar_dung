// Each of the README's clips as beats: where it starts, what the drawn computer
// shows first, then what happens at each second of the clip. record-demo.mjs runs them.
// The computer's lines come from the scene's own rows (mirrored from the phone app) or
// from the source that prints them, named at each.

import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { mkdirSync } from "node:fs";

import { stagePairing } from "./pairing.mjs";
import { renderSocial } from "./social.mjs";

const KB = 1024;
const MB = 1_000_000;
const UTC = (h, m, s = 0) => Date.UTC(2026, 11, 9, h, m, s);
const wait = ms => new Promise(done => setTimeout(done, ms));

/** The end card (clip A): the mark, the headline, the proofs, one small line. */
const endCard = ([title, proofs, small]) => `<h2>${title}</h2><div class="proofs">${proofs}</div><div class="small">${small}</div>`;

/** Afar's status line with one phone open (plugin/src/ui/status.ts, statusText). */
const STATUS = "afar · iPhone connected";

/** Writes the terminal's lines as a session already under way shows them. */
async function printLines(stage, lines) {
  await stage(ls => {
    for (const [cls, html, id] of ls) window.stage.term.line(cls, html, id);
  }, lines);
}

const wide = (name, budgets) => ({
  webp: { name: `${name}.webp`, width: 1200, height: 800, fps: 20, radius: 20, budget: budgets.webp },
  gif: budgets.gif && { name: `${name}.gif`, width: 900, budget: budgets.gif },
  mp4: { name: budgets.mp4Name ?? `${name}.mp4`, width: 1800, height: 1200, budget: budgets.mp4 },
  poster: budgets.poster && { name: budgets.poster, width: 1200, height: 800, budget: 300 * KB },
});
const tall = (name, budgets) => ({
  webp: { name: `${name}.webp`, width: 645, height: 1395, fps: 20, radius: 30, budget: budgets.webp },
  gif: budgets.gif && { name: `${name}.gif`, width: 430, budget: budgets.gif },
  mp4: { name: budgets.mp4Name ?? `${name}.mp4`, width: 860, height: 1860, budget: budgets.mp4 },
  poster: budgets.poster && { name: budgets.poster, width: 430, height: 930, budget: 300 * KB },
});

/** A: "Leave on time", wide (W) or tall (T). The same beats; the tall one has the server as a strip. */
function leaveOnTime(isTall) {
  // The phone's lower half, where the decision docks: around its bottom edge. On the tall stage the
  // phone fills the width, so 1.1 (the screen edge to edge) rather than 1.25, which would cut the choices.
  const zoomAt = isTall ? [1.1, 215, 928] : [1.4, 1162, 784];
  return {
    format: isTall ? "T" : "W",
    captions: "hero",
    length: 27.3,
    clockAt: UTC(18, 30),
    outputs: isTall
      ? { webp: tall("hero-tall", { webp: 2 * MB }).webp, mp4: tall("x", { mp4Name: "afar-leave-on-time-tall.mp4", mp4: 5 * MB }).mp4 }
      : wide("hero-wide", { webp: 2.2 * MB, gif: 5 * MB, mp4: 6 * MB, mp4Name: "afar-leave-on-time.mp4", poster: "hero.png" }),
    async setup({ stage, base, waitApp, captions, app }) {
      const end = endCard(captions.hero.end);
      await stage(o => window.stage.init(o), {
        layout: isTall ? "tall" : "wide", computer: "terminal", title: "ssh build-01 · tmux", status: STATUS, clock: "18:30",
        src: `${base}/?demo&scene=leave-on-time&clean`, end,
      });
      // Opened from the home screen, as on a phone in use: Back then finds the lists loaded.
      await waitApp(".hproject");
      await app().locator(".hrow", { hasText: "Move order totals to cents" }).first().click();
      await waitApp(".thread-list .step");
      await printLines(stage, [
        ["prompt", "Move order totals to integer cents and migrate the stored ones.", "u1"],
        ["step", "Read src/cart.ts", "st1"],
        ["said", "Totals are floats today, so a coupon can lose a cent. I'll keep integer cents, round once in <code>orderTotal</code>, then migrate the stored totals.", "c1"],
        ["step", `Edited src/cart.ts <span class="count">+6 −4</span>`, "st2"],
        ["step", `Wrote migrations/0042_cents.sql <span class="count">+3 −0</span>`, "st3"],
      ]);
      await stage(() => window.stage.term.work(true));
      await stage(() => window.stage.caption("Leave on time. Claude keeps going."));
    },
    async run({ at, caption, clock, stage, finger, cue, waitApp, typeApp, focus, zoom, endCard }) {
      await at(2.8);
      await clock("18:31", UTC(18, 31));
      await caption("home");
      await focus("phone");
      await at(3.6);
      await finger.tap('[aria-label="Back"]');
      await waitApp(".hlist .hrow");

      await at(5.9);
      await clock("19:05", UTC(19, 5));
      await caption("bus");
      await at(6.5);
      await finger.tap(".hrow", { text: "Move order totals to cents", x: 0.4 });
      await waitApp(".thread-list .step");
      await at(7.2);
      await cue("tests");
      await at(8.1);
      await cue("tests-done");

      await at(9.5);
      await clock("19:12", UTC(19, 12));
      await caption("yes");
      await cue("ask");
      await at(9.7);
      await focus("both");
      await at(10.2);
      await zoom(...zoomAt);
      await at(11.6);
      await focus("phone");

      await at(14.1);
      await caption("hold");
      await focus("both");
      await finger.tap(".dock .choice.hold", { x: 0.3, hold: 800, fill: 650 });
      await at(15.3);
      await cue("migrated");
      await at(15.6);
      await zoom(1);

      await at(17.1);
      await clock("21:40", UTC(21, 40));
      await caption("done");
      await focus("phone");
      await cue("done");
      await stage(() => window.stage.term.work(false));

      await at(20.9);
      await caption("next");
      await at(21.4);
      await finger.tap('[aria-label="Message Claude"]', { x: 0.4 });
      await wait(250);
      await typeApp("Open a draft PR");
      await at(22.8);
      await finger.tap('.send[aria-label="Send"]');
      await focus("both");
      await stage(() => window.stage.term.work(true));

      await at(24.3);
      await endCard();
    },
  };
}

/** C: approve from anywhere. */
const approve = {
  format: "W",
  length: 12,
  clockAt: UTC(14, 5),
  outputs: wide("approve", { webp: 1.2 * MB, gif: 3 * MB, mp4: 4 * MB, poster: "approve.png" }),
  async setup({ stage, base, waitApp }) {
    await stage(o => window.stage.init(o), {
      layout: "wide", computer: "terminal", title: "DEV-LAPTOP · ~/code/shop-api", status: STATUS, clock: "14:05",
      src: `${base}/s/s-checkout?demo&scene=approve&clean`, end: "",
    });
    await waitApp(".dock .choice.hold");
    await printLines(stage, [
      ["prompt", "Totals are off by a cent when a coupon applies. Find out why and fix it.", "u1"],
      ["step", `Searched “roundCents” in src <span class="count">2 files</span>`, "st1"],
      ["step", "Read src/cart.ts", "st2"],
      ["said", "Found it. <code>applyCoupon</code> rounds each line before the discount, so three lines can each lose half a cent. I'll keep integer cents, round once in <code>orderTotal</code>, and migrate the stored totals.", "c1"],
      ["step", `Edited src/cart.ts <span class="count">+6 −4</span>`, "st3"],
      ["step", `Wrote migrations/0042_cents.sql <span class="count">+3 −0</span>`, "st4"],
    ]);
    // The same question the phone shows, with Claude Code's own three choices.
    await stage(() => window.stage.term.question({
      head: "Bash", command: "npm run migrate:dev -- --step 0042", ask: "Do you want to proceed?",
      choices: ["Yes", "Yes, and don't ask again for npm run migrate:* in this project", "No, and tell Claude what to do differently"],
      strip: "Run npm run migrate:dev -- --step 0042?",
    }));
    await stage(() => window.stage.caption("The same question on both screens."));
  },
  async run({ at, caption, stage, finger, cue, focus, zoom }) {
    await at(1.8);
    await caption("phone");
    await at(1.9);
    await zoom(1.4, 1162, 784);
    await at(2.7);
    await finger.tap(".dock .choice.hold", { x: 0.3, hold: 800, fill: 650 });
    await stage(() => window.stage.term.work(true));
    await at(3.5);
    await cue("migrated");
    await at(4.0);
    await zoom(1);

    await at(4.4);
    await caption("diff");
    await focus("phone");
    await cue("ask-test");
    await stage(() => window.stage.term.work(false));

    await at(7.2);
    await caption("keyboard");
    await focus("computer");
    await at(8.0);
    // "1 ⏎" at the keyboard: Claude Code's first choice, Yes.
    await stage(() => window.stage.keys("1 ⏎", 600, 700));
    await wait(250);
    await stage(() => window.stage.elsewhere("d-test"));
    await at(9.1);
    await cue("done");

    await at(9.6);
    await caption("never");
    await focus("both");
  },
};

/** D: every session on the computer, phone only. */
const home = {
  format: "T",
  length: 15,
  clockAt: UTC(10, 24),
  outputs: tall("home", { webp: 1.2 * MB, gif: 2.5 * MB, mp4: 3 * MB, poster: "home.png" }),
  async setup({ stage, base, waitApp, app }) {
    await stage(o => window.stage.init(o), { layout: "tall-phone", computer: "none", clock: "10:24", src: `${base}/?demo&scene=home&clean`, end: "" });
    await waitApp(".hproject");
    // The newest project opens by itself; closed first, so the clip can unfold it.
    await app().locator(".hproject-toggle", { hasText: "shop" }).click();
    await app().evaluate(() => document.activeElement?.blur());
    await stage(() => window.stage.caption("Every session on your computer."));
  },
  async run({ at, caption, finger, waitApp, typeApp, rec, stage }) {
    await at(2.4);
    await caption("grouped");
    await at(3.0);
    await finger.tap(".hproject-toggle", { text: "shop", x: 0.3 });

    await at(4.8);
    await caption("pen");
    // The projects are under the recent sessions: a swipe up brings them into view.
    await finger.swipe({ x: 215, y: 720 }, { x: 215, y: 400 }, 420);
    await at(5.8);
    await finger.tap('[aria-label="New session in site"]');
    await waitApp(".newthread");
    await at(6.4);
    await typeApp("Self-host the web fonts");
    await at(8.0);
    await finger.tap(".start-send");

    await at(8.4);
    await caption("opens");
    await waitApp(".thread");
    await at(9.4);
    // The computer starts Claude Code in the folder: the wait is cut.
    await rec.cut(() => waitApp(".thread .live-line, .thread .step", { timeout: 20_000 }));
    await stage(() => window.stage.cue("first-row"));

    await at(10.8);
    await caption("find");
    await finger.tap('[aria-label="Back"]');
    await waitApp(".hlist");
    await at(11.6);
    await finger.tap('[aria-label="Search sessions"]');
    await wait(300);
    await typeApp("cache");
    await rec.cut(() => waitApp(".hrow", { hasText: "Cache the product images" }));
    await at(13.0);
    await finger.tap(".hrow", { text: "Cache the product images", x: 0.4 });
  },
};

/** E: Claude in the person's own Chrome profile. */
const chrome = {
  format: "W",
  length: 14,
  clockAt: UTC(16, 20),
  outputs: wide("chrome", { webp: 1.2 * MB, gif: 3 * MB, mp4: 4 * MB, poster: "chrome.png" }),
  async setup({ stage, base, waitApp }) {
    await stage(o => window.stage.init(o), {
      layout: "wide", computer: "browser", clock: "16:20", src: `${base}/s/s-pricing?demo&scene=chrome&clean`, end: "",
      browser: {
        tabs: ["Inbox", "Q4 plan", "Northwind"], url: "studio.example.net/home", profile: "Work",
        // The tab group title the extension sets for Claude's tabs: "Claude · <session title>".
        group: "Claude · Check the pricing page", blank: "Northwind Studio",
        // The heading the demo's drawn pricing page carries, which the click on "Yearly" changes.
        toggle: { left: "8%", top: "10%", width: "84%", height: "14%" },
      },
    });
    await waitApp('[data-row="profile-report"]');
    await stage(() => window.stage.caption("Your real Chrome, signed in. Only this computer."));
  },
  async run({ at, caption, stage, finger, cue, focus, zoom }) {
    await at(2.2);
    await caption("profile");
    await focus("phone");
    await at(3.3);
    await focus("computer");
    await at(4.0);
    await cue("opened");

    await at(4.6);
    await caption("steps");
    await focus("both");
    await at(5.0);
    await cue("shot-monthly");
    await at(5.25);
    await finger.tap(".steps-head", { x: 0.3 });
    await at(5.8);
    await cue("click");
    await at(6.6);
    await cue("shot-yearly");

    await at(7.4);
    await caption("devtools");
    await zoom(1.3, 40, 707);
    await at(7.9);
    await cue("console");
    await at(8.7);
    await cue("network");
    await at(9.6);
    await zoom(1);

    await at(10.0);
    await caption("sites");
    await focus("phone");
    await cue("site");
    await at(11.4);
    await finger.tap(".dock .q-opt", { text: "Not now", x: 0.3 });
    await at(11.9);
    await finger.tap(".dock .q-send");
  },
};

/** The phone app's public address with its demo, which the terminal's QR shows (never a pairing ticket). */
const PUBLIC_DEMO = "https://afar-app.afarhq.workers.dev/?demo";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const PS = `<span class="ps">dev@DEV-LAPTOP:~/code/shop$</span> `;

/** F: set up in one minute. The phone pairs for real (record/pairing.mjs); then its home is the demo's. */
const setup = {
  format: "W",
  length: 14,
  outputs: wide("setup", { webp: 1.2 * MB, gif: 3 * MB, mp4: 4 * MB, poster: "setup.png" }),
  async prepare({ root, base, chromium, dir }) {
    const pairing = await stagePairing({ root, appOrigin: base, computer: "DEV-LAPTOP", chromium, dir });
    const { renderSVG } = await import(pathToFileURL(join(root, "plugin/src/vendor/deps.js")).href);
    return {
      pairing,
      qr: renderSVG(PUBLIC_DEMO, { ecc: "L", border: 2, pixelSize: 6 }),
      userAgent: IPHONE,
      permissions: ["camera"],
      launchArgs: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${pairing.camera}`],
      async handle(route, url) {
        if (await pairing.handle(route, url)) return true;
        // Paired, the app reloads into its home: the demo computer's, as the clip's last beat.
        if (pairing.state.isPaired && url.origin === base && url.pathname === "/" && !url.search && route.request().isNavigationRequest()) {
          // A page that moves on by itself, so the next load goes through the stage's own route.
          await route.fulfill({ contentType: "text/html", body: '<script>location.replace("/?demo&scene=setup&clean")</script>' });
          return true;
        }
        return false;
      },
    };
  },
  async setup({ stage, base, waitApp }) {
    await stage(o => window.stage.init(o), { layout: "wide", computer: "terminal", title: "DEV-LAPTOP · ~/code/shop", clock: "11:02", src: `${base}/`, end: "" });
    await waitApp(".welcome");
    // The README's two install lines, pasted at the prompt.
    await printLines(stage, [
      ["shell pasted", `${PS}claude plugin marketplace add nk-batman21/afar`, "i1"],
      ["shell pasted", `${PS}claude plugin install afar@afar`, "i2"],
    ]);
    await stage(() => window.stage.caption("Two lines to install."));
  },
  async run({ at, caption, stage, finger, waitApp, typeTerm, rec, prep }) {
    const { pairing } = prep;
    // Afar's pane (plugin/src/ui/pair-pane.tsx), step by step.
    const countdown = () => {
      const left = Math.max(0, Math.ceil((pairing.expiresAt - Date.now()) / 1000));
      return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
    };
    const pane = (html, isSmall) => stage(([h, small]) => window.stage.term.pane(h, small), [html, isSmall]);

    await at(1.6);
    await stage(() => document.querySelectorAll(".tl.pasted").forEach(l => l.classList.remove("pasted")));
    await printLines(stage, [["shell", PS, "i3"]]);
    // The restart is cut: Claude Code opens again in the same folder.
    await at(2.8);
    await stage(() => window.stage.term.clear());
    await printLines(stage, [["shell", `${PS}claude`, "i4"]]);

    await at(4.0);
    await caption("scan");
    await typeTerm("p1", "prompt", "", "/afar");
    await pane(`<div class="qr">${prep.qr}</div><div class="ptext"><div class="strong">Scan with your phone</div>` +
      `<div class="dim">Or open afar-app.afarhq.workers.dev on the phone and tap Scan code.</div>` +
      `<div class="dim">DEV-LAPTOP · ${pairing.fingerprint} · expires in ${countdown()}</div>` +
      `<div class="buttons"><span class="button">New code</span><span class="button plain">Cancel</span></div></div>`);

    await at(6.4);
    await caption("digits");
    await finger.tap(".welcome-main ~ .pair-actions .cta, .pair-actions .cta");
    await waitApp(".pair-code .digit:not(.skel)", { timeout: 20_000 });

    await at(9.0);
    await caption("paired");
    const label = pairing.label();
    await pane(`<div class="strong">Type the code shown on ${label}</div><div class="dim">Type /afar code followed by the digits.</div>` +
      `<div class="dim">Expires in ${countdown()}</div><div class="buttons"><span class="button plain">Deny</span></div>`, true);
    await typeTerm("p2", "prompt", "", `/afar code ${pairing.code()}`);
    await stage(() => window.stage.keys("⏎", 600, 700));
    await pairing.confirm();
    await pane(`<div class="strong" style="color:var(--accent-text)">${label} added.</div>` +
      `<div class="dim">You can close this. Your phone now lists this computer's sessions.</div>`, true);
    // statusText with one phone, open now (plugin/src/ui/status.ts).
    await stage(t => window.stage.term.status(t), `afar · ${label.split(" · ")[0]} connected`);
    await waitApp(".pair-done");
    await at(10.9);
    await finger.tap(".pair-actions .ghost");
    // The app reloads into the computer's home: the wait is cut.
    await rec.cut(() => waitApp(".hproject"));

    await at(11.6);
    await caption("proofs");
  },
};

/** H1 (optional in the storyboard): screenshots under their step, full screen, swiped and pinched. */
const images = {
  format: "T",
  length: 10,
  clockAt: UTC(16, 20),
  outputs: tall("images", { webp: 1.2 * MB, gif: 2.5 * MB, mp4: 3 * MB, poster: "images.png" }),
  async setup({ stage, base, waitApp }) {
    await stage(o => window.stage.init(o), { layout: "tall-phone", computer: "none", clock: "16:20", src: `${base}/s/s-pricing?demo&clean`, end: "" });
    await waitApp(".step-images img");
    // Start on the first screenshot, so the swipe goes from Monthly to Yearly.
    await stage(() => document.querySelector("iframe").contentDocument.querySelector(".step-images").scrollIntoView({ block: "center" }));
    await stage(() => window.stage.caption("Photos in, images out."));
  },
  async run({ at, finger, waitApp, rec }) {
    await at(1.2);
    await finger.tap(".step-images button");
    await rec.cut(() => waitApp(".viewer-slide img"));
    await at(3.0);
    await finger.swipe({ x: 340, y: 540 }, { x: 90, y: 530 }, 320);
    await at(4.8);
    await finger.pinch({ x: 215, y: 440 }, 80, 170, 600);
    await at(6.8);
    await finger.doubleTap({ x: 215, y: 510 });
    await at(8.2);
    await finger.tap('[aria-label="Close photo"]');
  },
};

/** H2 (optional in the storyboard): the session sheet, the model, and the permission modes the computer offers. */
const settings = {
  format: "T",
  length: 10,
  clockAt: UTC(16, 20),
  outputs: tall("settings", { webp: 1.2 * MB, gif: 2.5 * MB, mp4: 3 * MB, poster: "settings.png" }),
  async setup({ stage, base, waitApp }) {
    await stage(o => window.stage.init(o), { layout: "tall-phone", computer: "none", clock: "16:20", src: `${base}/s/s-notes?demo&clean`, end: "" });
    await waitApp(".thread-list .fold, .thread-list .step");
    await stage(() => window.stage.caption("Tune the session."));
  },
  async run({ at, finger, waitApp }) {
    await at(1.0);
    await finger.tap(".thread-title");
    await waitApp(".sheet-row");
    await at(2.2);
    await finger.tap(".sheet-row", { text: "Model", x: 0.3 });
    await at(3.2);
    await finger.tap(".sheet-choice", { text: "Sonnet 5.5", x: 0.3 });
    await at(4.6);
    await finger.tap(".sheet-row", { text: "Permission mode", x: 0.3 });
  },
};

/** The social images: clip A's decision moment, the same question on the phone and the server, at 2x. */
const stills = {
  format: "W",
  scale: 2,
  clockAt: UTC(18, 30),
  async stills({ newStage, base, out, captions, tmp }) {
    const { context, page } = await newStage();
    await page.goto(`${base}/__stage/`);
    const stage = (fn, ...rest) => page.evaluate(fn, ...rest);
    const app = () => page.frames().find(f => f !== page.mainFrame());
    const waitApp = (selector, options = {}) => app().locator(selector).first().waitFor({ timeout: 20_000, ...options });
    await leaveOnTime(false).setup({ stage, base, waitApp, captions, app });
    for (const cue of ["tests", "tests-done"]) {
      await stage(n => window.stage.cue(n), cue);
      await wait(900);
    }
    await wait(2_000);
    await context.clock.setSystemTime(UTC(19, 12));
    await stage(() => window.stage.clock("19:12"));
    await stage(() => window.stage.cue("ask"));
    await waitApp(".dock .choice.hold");
    await wait(800);
    mkdirSync(join(out, "social"), { recursive: true });
    await renderSocial({ page, base, out: join(out, "social"), tmp });
    await context.close();
  },
};

export const CLIPS = {
  "hero-wide": leaveOnTime(false),
  "hero-tall": leaveOnTime(true),
  approve,
  home,
  chrome,
  setup,
  images,
  settings,
  stills,
};
